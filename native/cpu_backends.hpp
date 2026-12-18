#pragma once
// CPU inference backends (Apple Accelerate BLAS/AMX and Pure C++ -O3 NEON/SIMD)
// implementing the exact same MLP and Conv1dTerrain graphs as AnePolicySession.
#include "ane_policy_session.hpp"
#include <Accelerate/Accelerate.h>
#include <algorithm>
#include <arm_neon.h>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

namespace gd {

enum class BackendKind {
    Ane,
    Accelerate,
    Simd,
};

inline const char* backend_name(BackendKind k) {
    switch (k) {
        case BackendKind::Ane: return "ane-native";
        case BackendKind::Accelerate: return "Accelerate";
        case BackendKind::Simd: return "C++ NEON-SIMD";
    }
    return "unknown";
}

class CpuPolicyRunner {
public:
    CpuPolicyRunner(const PolicyWeights& w, BackendKind kind)
        : w_(w), kind_(kind) {
        if (kind_ == BackendKind::Ane) {
            throw std::invalid_argument("CpuPolicyRunner is only for Accelerate or Simd");
        }
        size_t B = w_.spec.batch;
        size_t fc1_in = w_.fc1_in_dim();
        if (w_.spec.kind == NetworkKind::Conv1dTerrain) {
            c_out_.resize(B * w_.spec.conv_windows * w_.spec.conv_out_ch);
            fused_.resize(B * fc1_in);
            patches_f32_.resize(B * w_.spec.conv_windows * w_.spec.conv_in_ch);
            bike_f32_.resize(B * w_.spec.bike_dim);
        } else {
            obs_f32_.resize(B * w_.spec.in_dim);
        }
        h1_.resize(B * w_.spec.h1);
        if (w_.spec.h2 > 0) h2_.resize(B * w_.spec.h2);
        out_f32_.resize(B * w_.spec.out_dim);
    }

    void eval_mlp_f16(const uint16_t* obs_f16, uint16_t* out_f16, size_t B) {
        const size_t D = w_.spec.in_dim;
        for (size_t i = 0; i < B * D; ++i) {
            _Float16 h;
            std::memcpy(&h, &obs_f16[i], 2);
            obs_f32_[i] = static_cast<float>(h);
        }
        run_mlp_tail(obs_f32_.data(), D, B, false);
        for (size_t i = 0; i < B * w_.spec.out_dim; ++i) {
            _Float16 h = static_cast<_Float16>(out_f32_[i]);
            std::memcpy(&out_f16[i], &h, 2);
        }
    }

    void eval_conv_f16(const uint16_t* patches_f16, const uint16_t* bike_f16, uint16_t* out_f16, size_t B) {
        const size_t W = w_.spec.conv_windows;
        const size_t Cin = w_.spec.conv_in_ch;
        const size_t C1 = w_.spec.conv_out_ch;
        const size_t P = w_.spec.pool_stride;
        const size_t Wp = W / P;
        const size_t flat_dim = Wp * C1;
        const size_t fused_dim = flat_dim + w_.spec.bike_dim;

        for (size_t i = 0; i < B * W * Cin; ++i) {
            _Float16 h;
            std::memcpy(&h, &patches_f16[i], 2);
            patches_f32_[i] = static_cast<float>(h);
        }
        for (size_t i = 0; i < B * w_.spec.bike_dim; ++i) {
            _Float16 h;
            std::memcpy(&h, &bike_f16[i], 2);
            bike_f32_[i] = static_cast<float>(h);
        }

        // Conv1D patches: [B * W, Cin] @ [Cin, C1] -> [B * W, C1] + b_conv + leaky_relu(0.1)
        gemm(B * W, C1, Cin, patches_f32_.data(), w_.w_conv.data(), c_out_.data());
        add_bias_leaky_relu(c_out_.data(), w_.b_conv.data(), B * W, C1, 0.1f);

        // MaxPool [B, W, C1] -> [B, Wp, C1] + concat bike -> fused [B, fused_dim]
        for (size_t b = 0; b < B; ++b) {
            float* dst = fused_.data() + b * fused_dim;
            const float* src = c_out_.data() + b * W * C1;
            for (size_t wp = 0; wp < Wp; ++wp) {
                float* p_dst = dst + wp * C1;
                const float* p0 = src + (wp * P) * C1;
                std::memcpy(p_dst, p0, C1 * sizeof(float));
                for (size_t k = 1; k < P; ++k) {
                    const float* pk = src + (wp * P + k) * C1;
                    for (size_t c = 0; c < C1; ++c) p_dst[c] = std::max(p_dst[c], pk[c]);
                }
            }
            std::memcpy(dst + flat_dim, bike_f32_.data() + b * w_.spec.bike_dim, w_.spec.bike_dim * sizeof(float));
        }

        run_mlp_tail(fused_.data(), fused_dim, B, true);
        for (size_t i = 0; i < B * w_.spec.out_dim; ++i) {
            _Float16 h = static_cast<_Float16>(out_f32_[i]);
            std::memcpy(&out_f16[i], &h, 2);
        }
    }

private:
    const PolicyWeights& w_;
    BackendKind kind_;
    std::vector<float> obs_f32_, patches_f32_, bike_f32_, c_out_, fused_, h1_, h2_, out_f32_;

    void run_mlp_tail(const float* in_ptr, size_t in_dim, size_t B, bool leaky) {
        const float alpha = leaky ? 0.1f : 0.0f;
        gemm(B, w_.spec.h1, in_dim, in_ptr, w_.w1.data(), h1_.data());
        add_bias_leaky_relu(h1_.data(), w_.b1.data(), B, w_.spec.h1, alpha);
        const float* last = h1_.data();
        size_t last_d = w_.spec.h1;
        if (w_.spec.h2 > 0) {
            gemm(B, w_.spec.h2, w_.spec.h1, h1_.data(), w_.w2.data(), h2_.data());
            add_bias_leaky_relu(h2_.data(), w_.b2.data(), B, w_.spec.h2, alpha);
            last = h2_.data();
            last_d = w_.spec.h2;
        }
        gemm(B, w_.spec.out_dim, last_d, last, w_.wo.data(), out_f32_.data());
        for (size_t b = 0; b < B; ++b) {
            float* row = out_f32_.data() + b * w_.spec.out_dim;
            for (size_t j = 0; j < w_.spec.out_dim; ++j) row[j] += w_.bo[j];
        }
    }

    void gemm(size_t M, size_t N, size_t K, const float* A, const float* B, float* C) {
        if (kind_ == BackendKind::Accelerate) {
            cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasNoTrans,
                        static_cast<int>(M), static_cast<int>(N), static_cast<int>(K),
                        1.0f, A, static_cast<int>(K), B, static_cast<int>(N), 0.0f, C, static_cast<int>(N));
            return;
        }
        // Pure C++ -O3 NEON SIMD loop (row-major M x K * K x N -> M x N, 4-wide FMA accumulation)
        for (size_t m = 0; m < M; ++m) {
            const float* a_row = A + m * K;
            float* c_row = C + m * N;
            size_t n = 0;
            for (; n + 4 <= N; n += 4) vst1q_f32(c_row + n, vdupq_n_f32(0.0f));
            for (; n < N; ++n) c_row[n] = 0.0f;

            for (size_t k = 0; k < K; ++k) {
                float32x4_t av = vdupq_n_f32(a_row[k]);
                const float* b_row = B + k * N;
                size_t j = 0;
                for (; j + 4 <= N; j += 4) {
                    float32x4_t cv = vld1q_f32(c_row + j);
                    float32x4_t bv = vld1q_f32(b_row + j);
                    vst1q_f32(c_row + j, vfmaq_f32(cv, av, bv));
                }
                float a_s = a_row[k];
                for (; j < N; ++j) c_row[j] += a_s * b_row[j];
            }
        }
    }

    static void add_bias_leaky_relu(float* x, const float* b, size_t rows, size_t cols, float alpha) {
        for (size_t r = 0; r < rows; ++r) {
            float* row = x + r * cols;
            for (size_t c = 0; c < cols; ++c) {
                float v = row[c] + b[c];
                row[c] = v >= 0.0f ? v : (alpha * v);
            }
        }
    }
};

} // namespace gd
