#pragma once
// Causal Transformer forward/backward engine, pluggable linear/attention backend
// (Accelerate fp32 reference vs persistent dynamic-weight ANE MIL kernels),
// fp32 AdamW optimizer with dynamic loss scaling, sampling, and finite-diff self-test.
#include "gd_track_vocab.hpp"
#include <Accelerate/Accelerate.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <limits>
#include <numeric>
#include <random>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace gd {
namespace track_ai {

constexpr float RMS_EPS = 1e-5f;

// ------------------------------------------------------------------ pluggable compute backend

// Computes the heavy GEMMs (and optionally causal attention forward) for one micro-batch of
// B sequences x S tokens (T = B * S). All pointers are host fp32 buffers; the ANE backend converts
// to/from fp16 IOSurface tensors and applies dynamic inv_scale inside dW reductions to avoid
// fp16 overflow.
class LinearBackend {
public:
    virtual ~LinearBackend() = default;
    virtual const char* name() const = 0;
    virtual bool handles_attn_fwd() const { return false; }

    // Forward linear/FFN
    // qkv = x [T,D] @ w_qkv [D,3D] -> [T,3D]
    virtual void qkv_fwd(const float* x, const float* w_qkv, float* qkv) = 0;
    // out = x [T,D] @ w_o [D,D] -> [T,D]
    virtual void o_fwd(const float* x, const float* w_o, float* out) = 0;
    // h_pre = x [T,D] @ w1 [D,F]; h_act = silu(h_pre); out = h_act [T,F] @ w2 [F,D]
    virtual void ffn_fwd(const float* x, const float* w1, const float* w2, float* h_pre, float* h_act, float* out) = 0;
    // Optional ANE causal attention forward:
    //   qkv [T,3D] -> probs [B*H,S,S], ctx [T,D]
    virtual void attn_fwd(const float* /*qkv*/, float* /*probs*/, float* /*ctx*/) {
        throw std::logic_error("attn_fwd not implemented on this backend");
    }

    // Backward dX
    // d_h_act [T,F] = d_out [T,D] @ w2^T [D,F]
    virtual void ffn_dx_w2(const float* d_out, const float* w2, float* d_h_act) = 0;
    // d_x [T,D] = d_h_pre [T,F] @ w1^T [F,D]
    virtual void ffn_dx_w1(const float* d_h_pre, const float* w1, float* d_x) = 0;
    // d_ctx [T,D] = d_out [T,D] @ w_o^T [D,D]
    virtual void o_dx(const float* d_out, const float* w_o, float* d_ctx) = 0;
    // d_x [T,D] = d_qkv [T,3D] @ w_qkv^T [3D,D]
    virtual void qkv_dx(const float* d_qkv, const float* w_qkv, float* d_x) = 0;

    // Backward dW (ACCUMULATE: g += inv_scale * A^T @ B)
    // g_wo [D,D] += inv_scale * (ctx [T,D])^T @ d_out [T,D]
    virtual void dw_dd_accum(const float* a, const float* b, float* g, float inv_scale) = 0;
    // g_wqkv [D,3D] += inv_scale * (x_n1 [T,D])^T @ d_qkv [T,3D]
    virtual void dw_d3d_accum(const float* a, const float* b, float* g, float inv_scale) = 0;
    // g_w1 [D,F] += inv_scale * (x_n2 [T,D])^T @ d_h_pre [T,F]
    virtual void dw_df_accum(const float* a, const float* b, float* g, float inv_scale) = 0;
    // g_w2 [F,D] += inv_scale * (h_act [T,F])^T @ d_out [T,D]
    virtual void dw_fd_accum(const float* h_act, const float* d_out, float* g_w2, float inv_scale) = 0;
};

// ------------------------------------------------------------------ Accelerate fp32 helpers

inline void sgemm_rm(bool ta, bool tb, int M, int N, int K, float alpha, const float* A, const float* B, float beta, float* C) {
    cblas_sgemm(
        CblasRowMajor,
        ta ? CblasTrans : CblasNoTrans,
        tb ? CblasTrans : CblasNoTrans,
        M, N, K, alpha,
        A, ta ? M : K,
        B, tb ? K : N,
        beta, C, N
    );
}

inline float silu_scalar(float x) {
    const float s = 1.0f / (1.0f + std::exp(-std::clamp(x, -40.0f, 40.0f)));
    return x * s;
}

inline float silu_grad_scalar(float x) {
    const float c = std::clamp(x, -40.0f, 40.0f);
    const float s = 1.0f / (1.0f + std::exp(-c));
    return s * (1.0f + c * (1.0f - s));
}

inline void rmsnorm_fwd(const float* x, const float* g, int T, int D, float* y, float* inv_rms) {
    for (int t = 0; t < T; ++t) {
        const float* xr = x + size_t(t) * D;
        float* yr = y + size_t(t) * D;
        float ss = 0.0f;
        for (int d = 0; d < D; ++d) ss += xr[d] * xr[d];
        const float inv = 1.0f / std::sqrt(ss / float(D) + RMS_EPS);
        inv_rms[t] = inv;
        for (int d = 0; d < D; ++d) yr[d] = xr[d] * inv * g[d];
    }
}

// Accumulates d_g += sum_t (dy * x * inv_rms) * g_scale, and writes d_x (replacing dx).
inline void rmsnorm_bwd(
    const float* x,
    const float* g,
    const float* inv_rms,
    const float* dy,
    int T,
    int D,
    float* dx,
    float* d_g_accum,
    float g_scale
) {
    for (int t = 0; t < T; ++t) {
        const float* xr = x + size_t(t) * D;
        const float* dyr = dy + size_t(t) * D;
        float* dxr = dx + size_t(t) * D;
        const float inv = inv_rms[t];
        const float inv2 = inv * inv;
        float dot = 0.0f;
        for (int d = 0; d < D; ++d) {
            const float xhat = xr[d] * inv;
            dot += (dyr[d] * g[d]) * xhat;
            if (d_g_accum) d_g_accum[d] += (dyr[d] * xhat) * g_scale;
        }
        const float c = dot / float(D);
        for (int d = 0; d < D; ++d) {
            const float xhat = xr[d] * inv;
            dxr[d] = (dyr[d] * g[d] - xhat * c) * inv;
        }
        (void)inv2;
    }
}

// Causal multi-head attention forward (fp32 reference).
inline void cpu_attn_fwd(const float* qkv, int B, int S, int H, int D, float* probs, float* ctx) {
    const int hd = D / H;
    const float scale = 1.0f / std::sqrt(float(hd));
    std::vector<float> scores(size_t(S), 0.0f);
    for (int b = 0; b < B; ++b) {
        const int base = b * S;
        for (int h = 0; h < H; ++h) {
            const int hoff = h * hd;
            float* P = probs + size_t(b * H + h) * size_t(S) * size_t(S);
            for (int i = 0; i < S; ++i) {
                const float* q = qkv + size_t(base + i) * 3 * D + hoff;
                float mx = -std::numeric_limits<float>::infinity();
                for (int j = 0; j <= i; ++j) {
                    const float* k = qkv + size_t(base + j) * 3 * D + D + hoff;
                    float dot = 0.0f;
                    for (int d = 0; d < hd; ++d) dot += q[d] * k[d];
                    const float s = dot * scale;
                    scores[j] = s;
                    if (s > mx) mx = s;
                }
                float denom = 0.0f;
                for (int j = 0; j <= i; ++j) {
                    const float e = std::exp(scores[j] - mx);
                    P[size_t(i) * S + j] = e;
                    denom += e;
                }
                const float inv_d = 1.0f / std::max(denom, 1e-20f);
                for (int j = 0; j <= i; ++j) P[size_t(i) * S + j] *= inv_d;
                for (int j = i + 1; j < S; ++j) P[size_t(i) * S + j] = 0.0f;

                float* out = ctx + size_t(base + i) * D + hoff;
                for (int d = 0; d < hd; ++d) out[d] = 0.0f;
                for (int j = 0; j <= i; ++j) {
                    const float p = P[size_t(i) * S + j];
                    const float* v = qkv + size_t(base + j) * 3 * D + 2 * D + hoff;
                    for (int d = 0; d < hd; ++d) out[d] += p * v[d];
                }
            }
        }
    }
}

// Causal multi-head attention backward (always fp32 for rock-solid softmax stability).
inline void cpu_attn_bwd(const float* qkv, const float* probs, const float* d_ctx, int B, int S, int H, int D, float* d_qkv) {
    const int hd = D / H;
    const float scale = 1.0f / std::sqrt(float(hd));
    std::fill(d_qkv, d_qkv + size_t(B) * S * 3 * D, 0.0f);
    std::vector<float> dP(size_t(S), 0.0f);
    std::vector<float> dS(size_t(S), 0.0f);
    for (int b = 0; b < B; ++b) {
        const int base = b * S;
        for (int h = 0; h < H; ++h) {
            const int hoff = h * hd;
            const float* P = probs + size_t(b * H + h) * size_t(S) * size_t(S);
            for (int i = 0; i < S; ++i) {
                const float* dc = d_ctx + size_t(base + i) * D + hoff;
                const float* q = qkv + size_t(base + i) * 3 * D + hoff;
                float* dq = d_qkv + size_t(base + i) * 3 * D + hoff;
                float p_dp_sum = 0.0f;
                for (int j = 0; j <= i; ++j) {
                    const float* v = qkv + size_t(base + j) * 3 * D + 2 * D + hoff;
                    float* dv = d_qkv + size_t(base + j) * 3 * D + 2 * D + hoff;
                    const float pij = P[size_t(i) * S + j];
                    float dp = 0.0f;
                    for (int d = 0; d < hd; ++d) {
                        dp += dc[d] * v[d];
                        dv[d] += pij * dc[d];
                    }
                    dP[j] = dp;
                    p_dp_sum += pij * dp;
                }
                for (int j = 0; j <= i; ++j) {
                    dS[j] = P[size_t(i) * S + j] * (dP[j] - p_dp_sum) * scale;
                }
                for (int j = 0; j <= i; ++j) {
                    const float ds = dS[j];
                    const float* k = qkv + size_t(base + j) * 3 * D + D + hoff;
                    float* dk = d_qkv + size_t(base + j) * 3 * D + D + hoff;
                    for (int d = 0; d < hd; ++d) {
                        dq[d] += ds * k[d];
                        dk[d] += ds * q[d];
                    }
                }
            }
        }
    }
}

class CpuLinearBackend final : public LinearBackend {
public:
    CpuLinearBackend(int B, const TrackArch& a) : B_(B), S_(a.ctx_len), T_(B * a.ctx_len), D_(a.d_model), F_(a.d_ff), H_(a.n_heads) {}

    const char* name() const override { return "cpu-accelerate"; }
    bool handles_attn_fwd() const override { return true; }

    void qkv_fwd(const float* x, const float* w_qkv, float* qkv) override {
        sgemm_rm(false, false, T_, 3 * D_, D_, 1.0f, x, w_qkv, 0.0f, qkv);
    }
    void o_fwd(const float* x, const float* w_o, float* out) override {
        sgemm_rm(false, false, T_, D_, D_, 1.0f, x, w_o, 0.0f, out);
    }
    void ffn_fwd(const float* x, const float* w1, const float* w2, float* h_pre, float* h_act, float* out) override {
        sgemm_rm(false, false, T_, F_, D_, 1.0f, x, w1, 0.0f, h_pre);
        const size_t n = size_t(T_) * F_;
        for (size_t i = 0; i < n; ++i) h_act[i] = silu_scalar(h_pre[i]);
        sgemm_rm(false, false, T_, D_, F_, 1.0f, h_act, w2, 0.0f, out);
    }
    void attn_fwd(const float* qkv, float* probs, float* ctx) override {
        cpu_attn_fwd(qkv, B_, S_, H_, D_, probs, ctx);
    }
    void ffn_dx_w2(const float* d_out, const float* w2, float* d_h_act) override {
        sgemm_rm(false, true, T_, F_, D_, 1.0f, d_out, w2, 0.0f, d_h_act);
    }
    void ffn_dx_w1(const float* d_h_pre, const float* w1, float* d_x) override {
        sgemm_rm(false, true, T_, D_, F_, 1.0f, d_h_pre, w1, 0.0f, d_x);
    }
    void o_dx(const float* d_out, const float* w_o, float* d_ctx) override {
        sgemm_rm(false, true, T_, D_, D_, 1.0f, d_out, w_o, 0.0f, d_ctx);
    }
    void qkv_dx(const float* d_qkv, const float* w_qkv, float* d_x) override {
        sgemm_rm(false, true, T_, D_, 3 * D_, 1.0f, d_qkv, w_qkv, 0.0f, d_x);
    }
    void dw_dd_accum(const float* a, const float* b, float* g, float inv_scale) override {
        sgemm_rm(true, false, D_, D_, T_, inv_scale, a, b, 1.0f, g);
    }
    void dw_d3d_accum(const float* a, const float* b, float* g, float inv_scale) override {
        sgemm_rm(true, false, D_, 3 * D_, T_, inv_scale, a, b, 1.0f, g);
    }
    void dw_df_accum(const float* a, const float* b, float* g, float inv_scale) override {
        sgemm_rm(true, false, D_, F_, T_, inv_scale, a, b, 1.0f, g);
    }
    void dw_fd_accum(const float* h_act, const float* d_out, float* g_w2, float inv_scale) override {
        sgemm_rm(true, false, F_, D_, T_, inv_scale, h_act, d_out, 1.0f, g_w2);
    }

private:
    int B_, S_, T_, D_, F_, H_;
};

// ------------------------------------------------------------------ batch & activation buffers

struct TrackBatch {
    int B = 0;
    int S = 0;
    std::vector<int> in_dx;      // [B*S] in [0..DX_BOS]
    std::vector<int> in_dy;      // [B*S] in [0..DY_BOS]
    std::vector<float> in_cont;  // [B*S*CONT_DIM]
    std::vector<int> tgt_dx;     // [B*S] in [0..DX_BINS-1]
    std::vector<int> tgt_dy;     // [B*S] in [0..DY_BINS-1]
    std::vector<float> mask;     // [B*S] 1.0 valid, 0.0 pad

    void resize(int b, int s) {
        B = b;
        S = s;
        const size_t T = size_t(B) * S;
        in_dx.assign(T, DX_BOS);
        in_dy.assign(T, DY_BOS);
        in_cont.assign(T * CONT_DIM, 0.0f);
        tgt_dx.assign(T, 0);
        tgt_dy.assign(T, DY_BINS / 2);
        mask.assign(T, 0.0f);
    }

    int valid_count() const {
        int n = 0;
        for (float m : mask) if (m > 0.5f) ++n;
        return n;
    }
};

struct LayerCache {
    std::vector<float> x_in, x_n1, inv1, qkv, probs, ctx, attn_out, x_mid, x_n2, inv2, h_pre, h_act, ffn_out;
};

struct ForwardCache {
    int B = 0, S = 0, T = 0;
    std::vector<float> fused_in; // [T, in_dim]
    std::vector<LayerCache> layers;
    std::vector<float> x_pre_lnf, h_final, inv_f;
    std::vector<float> dx_logits; // [T, DX_BINS]
    std::vector<float> dy_pre, dy_act, dy_logits; // [T, dy_hidden], [T, dy_hidden], [T, DY_BINS]

    // Scratch buffers for backward
    std::vector<float> d_x, d_next, d_ffn, d_h_act, d_h_pre, d_x_n2, d_attn_out, d_ctx, d_qkv, d_x_n1;
    std::vector<float> d_h_final, d_fused_in, d_dy_act, d_dy_pre, d_dy_dx_emb;

    void ensure(int b, int s, const TrackArch& a) {
        B = b;
        S = s;
        T = b * s;
        const size_t D = size_t(a.d_model), F = size_t(a.d_ff), H = size_t(a.n_heads);
        const size_t DH = size_t(a.dy_hidden), E = size_t(a.dx_emb);
        fused_in.resize(size_t(T) * size_t(a.in_dim()));
        layers.resize(size_t(a.n_layers));
        for (auto& lc : layers) {
            lc.x_in.resize(size_t(T) * D);
            lc.x_n1.resize(size_t(T) * D);
            lc.inv1.resize(size_t(T));
            lc.qkv.resize(size_t(T) * 3 * D);
            lc.probs.resize(size_t(B) * H * size_t(S) * size_t(S));
            lc.ctx.resize(size_t(T) * D);
            lc.attn_out.resize(size_t(T) * D);
            lc.x_mid.resize(size_t(T) * D);
            lc.x_n2.resize(size_t(T) * D);
            lc.inv2.resize(size_t(T));
            lc.h_pre.resize(size_t(T) * F);
            lc.h_act.resize(size_t(T) * F);
            lc.ffn_out.resize(size_t(T) * D);
        }
        x_pre_lnf.resize(size_t(T) * D);
        h_final.resize(size_t(T) * D);
        inv_f.resize(size_t(T));
        dx_logits.resize(size_t(T) * size_t(a.dx_bins));
        dy_pre.resize(size_t(T) * DH);
        dy_act.resize(size_t(T) * DH);
        dy_logits.resize(size_t(T) * size_t(a.dy_bins));

        d_x.resize(size_t(T) * D);
        d_next.resize(size_t(T) * D);
        d_ffn.resize(size_t(T) * D);
        d_h_act.resize(size_t(T) * F);
        d_h_pre.resize(size_t(T) * F);
        d_x_n2.resize(size_t(T) * D);
        d_attn_out.resize(size_t(T) * D);
        d_ctx.resize(size_t(T) * D);
        d_qkv.resize(size_t(T) * 3 * D);
        d_x_n1.resize(size_t(T) * D);
        d_h_final.resize(size_t(T) * D);
        d_fused_in.resize(size_t(T) * size_t(a.in_dim()));
        d_dy_act.resize(size_t(T) * DH);
        d_dy_pre.resize(size_t(T) * DH);
        d_dy_dx_emb.resize(size_t(T) * E);
    }
};

struct LossStats {
    float total = 0.0f;
    float dx_loss = 0.0f;
    float dy_loss = 0.0f;
    int valid_tokens = 0;
};

// Runs the transformer trunk forward for one micro-batch.
// Note: if backend.handles_attn_fwd() is false, runs causal attention fwd in fp32 Accelerate.
inline void forward_trunk(
    const TrackWeights& w,
    const TrackBatch& batch,
    LinearBackend& backend,
    ForwardCache& c
) {
    const TrackArch& a = w.a;
    c.ensure(batch.B, batch.S, a);
    const int T = c.T, D = a.d_model, S = a.ctx_len, H = a.n_heads;
    const int E = a.dx_emb, EY = a.dy_emb, IN = a.in_dim();

    for (int t = 0; t < T; ++t) {
        float* row = c.fused_in.data() + size_t(t) * IN;
        const int bx = std::clamp(batch.in_dx[t], 0, DX_BOS);
        const int by = std::clamp(batch.in_dy[t], 0, DY_BOS);
        std::memcpy(row, w.dx_emb.data() + size_t(bx) * E, size_t(E) * sizeof(float));
        std::memcpy(row + E, w.dy_emb.data() + size_t(by) * EY, size_t(EY) * sizeof(float));
        // Rows keep the CONT_DIM stride; v1 weights read only their 16 features.
        std::memcpy(row + E + EY, batch.in_cont.data() + size_t(t) * CONT_DIM, size_t(a.cont_dim) * sizeof(float));
    }

    float* cur = c.layers[0].x_in.data();
    sgemm_rm(false, false, T, D, IN, 1.0f, c.fused_in.data(), w.w_in.data(), 0.0f, cur);
    for (int b = 0; b < batch.B; ++b) {
        for (int s = 0; s < S; ++s) {
            float* xr = cur + size_t(b * S + s) * D;
            const float* pe = w.pos_emb.data() + size_t(s) * D;
            for (int d = 0; d < D; ++d) xr[d] += w.b_in[d] + pe[d];
        }
    }

    for (int l = 0; l < a.n_layers; ++l) {
        const LayerWeights& lw = w.layers[l];
        LayerCache& lc = c.layers[l];
        rmsnorm_fwd(lc.x_in.data(), lw.ln1_g.data(), T, D, lc.x_n1.data(), lc.inv1.data());
        backend.qkv_fwd(lc.x_n1.data(), lw.w_qkv.data(), lc.qkv.data());
        if (backend.handles_attn_fwd()) {
            backend.attn_fwd(lc.qkv.data(), lc.probs.data(), lc.ctx.data());
        } else {
            cpu_attn_fwd(lc.qkv.data(), batch.B, S, H, D, lc.probs.data(), lc.ctx.data());
        }
        backend.o_fwd(lc.ctx.data(), lw.w_o.data(), lc.attn_out.data());
        const size_t TD = size_t(T) * D;
        for (size_t i = 0; i < TD; ++i) lc.x_mid[i] = lc.x_in[i] + lc.attn_out[i];

        rmsnorm_fwd(lc.x_mid.data(), lw.ln2_g.data(), T, D, lc.x_n2.data(), lc.inv2.data());
        backend.ffn_fwd(lc.x_n2.data(), lw.w1.data(), lw.w2.data(), lc.h_pre.data(), lc.h_act.data(), lc.ffn_out.data());
        float* next_x = (l + 1 < a.n_layers) ? c.layers[l + 1].x_in.data() : c.x_pre_lnf.data();
        for (size_t i = 0; i < TD; ++i) next_x[i] = lc.x_mid[i] + lc.ffn_out[i];
    }

    rmsnorm_fwd(c.x_pre_lnf.data(), w.ln_f_g.data(), T, D, c.h_final.data(), c.inv_f.data());
}

// Evaluates dual factorized heads using teacher-forced target dx.
inline void forward_heads(const TrackWeights& w, const int* teacher_dx, ForwardCache& c) {
    const TrackArch& a = w.a;
    const int T = c.T, D = a.d_model, DH = a.dy_hidden, E = a.dx_emb;
    sgemm_rm(false, false, T, a.dx_bins, D, 1.0f, c.h_final.data(), w.w_dx.data(), 0.0f, c.dx_logits.data());
    for (int t = 0; t < T; ++t) {
        float* lr = c.dx_logits.data() + size_t(t) * a.dx_bins;
        for (int j = 0; j < a.dx_bins; ++j) lr[j] += w.b_dx[j];
    }

    sgemm_rm(false, false, T, DH, D, 1.0f, c.h_final.data(), w.w_dy_h.data(), 0.0f, c.dy_pre.data());
    for (int t = 0; t < T; ++t) {
        const int bx = std::clamp(teacher_dx[t], 0, a.dx_bins - 1);
        const float* emb = w.dx_out_emb.data() + size_t(bx) * E;
        float* pr = c.dy_pre.data() + size_t(t) * DH;
        float* ar = c.dy_act.data() + size_t(t) * DH;
        for (int j = 0; j < DH; ++j) {
            float v = pr[j] + w.b_dy_h[j];
            for (int e = 0; e < E; ++e) v += emb[e] * w.w_dy_dx[size_t(e) * DH + j];
            pr[j] = v;
            ar[j] = silu_scalar(v);
        }
    }

    sgemm_rm(false, false, T, a.dy_bins, DH, 1.0f, c.dy_act.data(), w.w_dy_o.data(), 0.0f, c.dy_logits.data());
    for (int t = 0; t < T; ++t) {
        float* lr = c.dy_logits.data() + size_t(t) * a.dy_bins;
        for (int j = 0; j < a.dy_bins; ++j) lr[j] += w.b_dy_o[j];
    }
}

// Computes fp32 cross-entropy loss and scaled logit gradients (d_dx_logits, d_dy_logits).
inline LossStats softmax_ce_loss(
    const float* logits,
    const int* targets,
    const float* mask,
    int T,
    int V,
    float grad_scale,
    float* d_logits
) {
    LossStats s;
    double sum_loss = 0.0;
    int valid = 0;
    for (int t = 0; t < T; ++t) {
        const float* lr = logits + size_t(t) * V;
        float* dr = d_logits ? (d_logits + size_t(t) * V) : nullptr;
        if (mask[t] <= 0.5f) {
            if (dr) std::fill(dr, dr + V, 0.0f);
            continue;
        }
        const int tgt = std::clamp(targets[t], 0, V - 1);
        float mx = lr[0];
        for (int j = 1; j < V; ++j) if (lr[j] > mx) mx = lr[j];
        float denom = 0.0f;
        for (int j = 0; j < V; ++j) denom += std::exp(lr[j] - mx);
        const float log_denom = mx + std::log(std::max(denom, 1e-20f));
        sum_loss += double(log_denom - lr[tgt]);
        ++valid;
        if (dr) {
            const float inv_d = 1.0f / std::max(denom, 1e-20f);
            for (int j = 0; j < V; ++j) {
                const float p = std::exp(lr[j] - mx) * inv_d;
                dr[j] = (p - (j == tgt ? 1.0f : 0.0f)) * grad_scale;
            }
        }
    }
    s.valid_tokens = valid;
    s.total = valid > 0 ? float(sum_loss / double(valid)) : 0.0f;
    return s;
}

// Forward + backward for one micro-batch. Accumulates unscaled fp32 gradients into `grads`.
// `loss_scale` scales activations' backward gradients (keeps ANE fp16 dX/dW away from subnormals),
// while `inv_total = 1 / (loss_scale * grad_accum)` unscales directly when accumulating into `grads`.
inline LossStats forward_backward(
    const TrackWeights& w,
    const TrackBatch& batch,
    LinearBackend& backend,
    ForwardCache& c,
    TrackWeights& grads,
    int grad_accum,
    float loss_scale,
    bool do_backward = true
) {
    const TrackArch& a = w.a;
    forward_trunk(w, batch, backend, c);
    forward_heads(w, batch.tgt_dx.data(), c);

    const int valid = batch.valid_count();
    LossStats out;
    out.valid_tokens = valid;
    if (valid == 0) return out;

    const float head_scale = loss_scale / float(valid);
    const float inv_unscale = 1.0f / (loss_scale * float(grad_accum));

    std::vector<float> d_dx_logits, d_dy_logits;
    if (do_backward) {
        d_dx_logits.assign(c.dx_logits.size(), 0.0f);
        d_dy_logits.assign(c.dy_logits.size(), 0.0f);
    }

    const LossStats l_dx = softmax_ce_loss(
        c.dx_logits.data(), batch.tgt_dx.data(), batch.mask.data(), c.T, a.dx_bins, head_scale,
        do_backward ? d_dx_logits.data() : nullptr
    );
    const LossStats l_dy = softmax_ce_loss(
        c.dy_logits.data(), batch.tgt_dy.data(), batch.mask.data(), c.T, a.dy_bins, head_scale,
        do_backward ? d_dy_logits.data() : nullptr
    );
    out.dx_loss = l_dx.total;
    out.dy_loss = l_dy.total;
    out.total = l_dx.total + l_dy.total;
    if (!do_backward) return out;

    const int T = c.T, D = a.d_model, F = a.d_ff, DH = a.dy_hidden, E = a.dx_emb, EY = a.dy_emb, IN = a.in_dim();

    // --- Head backward (fp32 Accelerate) ---
    sgemm_rm(true, false, D, a.dx_bins, T, inv_unscale, c.h_final.data(), d_dx_logits.data(), 1.0f, grads.w_dx.data());
    for (int t = 0; t < T; ++t) {
        for (int j = 0; j < a.dx_bins; ++j) grads.b_dx[j] += d_dx_logits[size_t(t) * a.dx_bins + j] * inv_unscale;
    }
    sgemm_rm(false, true, T, D, a.dx_bins, 1.0f, d_dx_logits.data(), w.w_dx.data(), 0.0f, c.d_h_final.data());

    sgemm_rm(true, false, DH, a.dy_bins, T, inv_unscale, c.dy_act.data(), d_dy_logits.data(), 1.0f, grads.w_dy_o.data());
    for (int t = 0; t < T; ++t) {
        for (int j = 0; j < a.dy_bins; ++j) grads.b_dy_o[j] += d_dy_logits[size_t(t) * a.dy_bins + j] * inv_unscale;
    }
    sgemm_rm(false, true, T, DH, a.dy_bins, 1.0f, d_dy_logits.data(), w.w_dy_o.data(), 0.0f, c.d_dy_act.data());

    const size_t TDH = size_t(T) * DH;
    for (size_t i = 0; i < TDH; ++i) c.d_dy_pre[i] = c.d_dy_act[i] * silu_grad_scalar(c.dy_pre[i]);
    sgemm_rm(true, false, D, DH, T, inv_unscale, c.h_final.data(), c.d_dy_pre.data(), 1.0f, grads.w_dy_h.data());
    sgemm_rm(false, true, T, D, DH, 1.0f, c.d_dy_pre.data(), w.w_dy_h.data(), 1.0f, c.d_h_final.data());
    sgemm_rm(false, true, T, E, DH, 1.0f, c.d_dy_pre.data(), w.w_dy_dx.data(), 0.0f, c.d_dy_dx_emb.data());
    for (int t = 0; t < T; ++t) {
        const int bx = std::clamp(batch.tgt_dx[t], 0, a.dx_bins - 1);
        const float* emb = w.dx_out_emb.data() + size_t(bx) * E;
        const float* dp = c.d_dy_pre.data() + size_t(t) * DH;
        const float* de = c.d_dy_dx_emb.data() + size_t(t) * E;
        for (int j = 0; j < DH; ++j) {
            grads.b_dy_h[j] += dp[j] * inv_unscale;
            for (int e = 0; e < E; ++e) grads.w_dy_dx[size_t(e) * DH + j] += emb[e] * dp[j] * inv_unscale;
        }
        for (int e = 0; e < E; ++e) grads.dx_out_emb[size_t(bx) * E + e] += de[e] * inv_unscale;
    }

    // --- Final RMSNorm backward ---
    rmsnorm_bwd(c.x_pre_lnf.data(), w.ln_f_g.data(), c.inv_f.data(), c.d_h_final.data(), T, D, c.d_x.data(), grads.ln_f_g.data(), inv_unscale);

    // --- Transformer layers backward (heavy GEMMs via LinearBackend / ANE) ---
    const size_t TD = size_t(T) * D;
    const size_t TF = size_t(T) * F;
    for (int l = a.n_layers - 1; l >= 0; --l) {
        const LayerWeights& lw = w.layers[l];
        LayerWeights& lg = grads.layers[l];
        LayerCache& lc = c.layers[l];

        // Residual into FFN: d_x_mid = d_x, d_ffn = d_x
        std::memcpy(c.d_ffn.data(), c.d_x.data(), TD * sizeof(float));
        backend.dw_fd_accum(lc.h_act.data(), c.d_ffn.data(), lg.w2.data(), inv_unscale);
        backend.ffn_dx_w2(c.d_ffn.data(), lw.w2.data(), c.d_h_act.data());
        for (size_t i = 0; i < TF; ++i) c.d_h_pre[i] = c.d_h_act[i] * silu_grad_scalar(lc.h_pre[i]);
        backend.dw_df_accum(lc.x_n2.data(), c.d_h_pre.data(), lg.w1.data(), inv_unscale);
        backend.ffn_dx_w1(c.d_h_pre.data(), lw.w1.data(), c.d_x_n2.data());
        rmsnorm_bwd(lc.x_mid.data(), lw.ln2_g.data(), lc.inv2.data(), c.d_x_n2.data(), T, D, c.d_next.data(), lg.ln2_g.data(), inv_unscale);
        for (size_t i = 0; i < TD; ++i) c.d_x[i] += c.d_next[i]; // d_x_mid

        // Residual into Attention: d_x_in = d_x, d_attn_out = d_x
        std::memcpy(c.d_attn_out.data(), c.d_x.data(), TD * sizeof(float));
        backend.dw_dd_accum(lc.ctx.data(), c.d_attn_out.data(), lg.w_o.data(), inv_unscale);
        backend.o_dx(c.d_attn_out.data(), lw.w_o.data(), c.d_ctx.data());
        cpu_attn_bwd(lc.qkv.data(), lc.probs.data(), c.d_ctx.data(), batch.B, batch.S, a.n_heads, D, c.d_qkv.data());
        backend.dw_d3d_accum(lc.x_n1.data(), c.d_qkv.data(), lg.w_qkv.data(), inv_unscale);
        backend.qkv_dx(c.d_qkv.data(), lw.w_qkv.data(), c.d_x_n1.data());
        rmsnorm_bwd(lc.x_in.data(), lw.ln1_g.data(), lc.inv1.data(), c.d_x_n1.data(), T, D, c.d_next.data(), lg.ln1_g.data(), inv_unscale);
        for (size_t i = 0; i < TD; ++i) c.d_x[i] += c.d_next[i]; // d_x_in
    }

    // --- Input projection, positional embedding, token embeddings backward ---
    for (int b = 0; b < batch.B; ++b) {
        for (int s = 0; s < batch.S; ++s) {
            const float* dxr = c.d_x.data() + size_t(b * batch.S + s) * D;
            float* pe = grads.pos_emb.data() + size_t(s) * D;
            for (int d = 0; d < D; ++d) {
                const float g = dxr[d] * inv_unscale;
                grads.b_in[d] += g;
                pe[d] += g;
            }
        }
    }
    sgemm_rm(true, false, IN, D, T, inv_unscale, c.fused_in.data(), c.d_x.data(), 1.0f, grads.w_in.data());
    sgemm_rm(false, true, T, IN, D, 1.0f, c.d_x.data(), w.w_in.data(), 0.0f, c.d_fused_in.data());
    for (int t = 0; t < T; ++t) {
        const float* dr = c.d_fused_in.data() + size_t(t) * IN;
        const int bx = std::clamp(batch.in_dx[t], 0, DX_BOS);
        const int by = std::clamp(batch.in_dy[t], 0, DY_BOS);
        for (int e = 0; e < E; ++e) grads.dx_emb[size_t(bx) * E + e] += dr[e] * inv_unscale;
        for (int e = 0; e < EY; ++e) grads.dy_emb[size_t(by) * EY + e] += dr[E + e] * inv_unscale;
    }

    return out;
}

// ------------------------------------------------------------------ AdamW + EMA

struct AdamState {
    TrackWeights m;
    TrackWeights v;
    uint64_t step = 0;

    void init(const TrackArch& a) {
        m.allocate(a);
        m.zero();
        v.allocate(a);
        v.zero();
        step = 0;
    }
};

// Returns false (and skips updating weights) if any gradient is non-finite.
inline bool adamw_step(
    TrackWeights& w,
    TrackWeights& grads,
    AdamState& st,
    float lr,
    float beta1,
    float beta2,
    float eps,
    float weight_decay,
    float clip_norm,
    float& out_grad_norm
) {
    auto wr = w.tensor_refs();
    auto gr = grads.tensor_refs();
    auto mr = st.m.tensor_refs();
    auto vr = st.v.tensor_refs();

    double norm_sq = 0.0;
    for (size_t i = 0; i < gr.size(); ++i) {
        for (float gv : *gr[i].data) {
            if (!std::isfinite(gv)) {
                out_grad_norm = std::numeric_limits<float>::quiet_NaN();
                return false;
            }
            norm_sq += double(gv) * double(gv);
        }
    }
    const float norm = float(std::sqrt(norm_sq));
    out_grad_norm = norm;
    const float clip = (clip_norm > 0.0f && norm > clip_norm) ? (clip_norm / norm) : 1.0f;

    ++st.step;
    const float b1c = 1.0f - std::pow(beta1, float(st.step));
    const float b2c = 1.0f - std::pow(beta2, float(st.step));
    const float step_size = lr * std::sqrt(b2c) / b1c;

    for (size_t i = 0; i < wr.size(); ++i) {
        auto& wt = *wr[i].data;
        auto& gt = *gr[i].data;
        auto& mt = *mr[i].data;
        auto& vt = *vr[i].data;
        const float wd = wr[i].weight_decay ? weight_decay : 0.0f;
        for (size_t j = 0; j < wt.size(); ++j) {
            const float g = gt[j] * clip;
            mt[j] = beta1 * mt[j] + (1.0f - beta1) * g;
            vt[j] = beta2 * vt[j] + (1.0f - beta2) * g * g;
            float param = wt[j];
            if (wd > 0.0f) param -= lr * wd * param;
            param -= step_size * mt[j] / (std::sqrt(vt[j]) + eps);
            wt[j] = param;
        }
    }
    return true;
}

inline void ema_update(TrackWeights& ema, const TrackWeights& w, float decay) {
    auto er = ema.tensor_refs();
    auto wr = w.const_tensor_refs();
    const float one_m = 1.0f - decay;
    for (size_t i = 0; i < er.size(); ++i) {
        auto& e = *er[i].data;
        const auto& src = *wr[i].data;
        for (size_t j = 0; j < e.size(); ++j) e[j] = decay * e[j] + one_m * src[j];
    }
}

// ------------------------------------------------------------------ corpus window sampling

inline void fill_batch_from_corpus(
    const TrackCorpus& corpus,
    const std::vector<size_t>& indices,
    int B,
    int S,
    float bos_prob,
    uint32_t& rng_state,
    TrackBatch& batch,
    float label_dropout = 0.25f, // share of labeled windows fed as unknown, so the model also runs unconditioned
    float labeled_share = 0.0f   // share of samples placed on a random labeled train window (train split only)
) {
    auto next_u32 = [&]() {
        rng_state ^= rng_state << 13;
        rng_state ^= rng_state >> 17;
        rng_state ^= rng_state << 5;
        return rng_state;
    };
    auto u01 = [&]() { return float(next_u32() >> 8) * (1.0f / 16777216.0f); };

    batch.resize(B, S);
    if (indices.empty()) throw std::runtime_error("Corpus split is empty");

    for (int b = 0; b < B; ++b) {
        size_t tidx = indices[next_u32() % indices.size()];
        int on_window = -1;
        if (labeled_share > 0.0f && !corpus.labeled_train.empty() && u01() < labeled_share) {
            const auto& lw = corpus.labeled_train[next_u32() % corpus.labeled_train.size()];
            tidx = lw.first;
            on_window = int(lw.second);
        }
        const CorpusTrack& tr = corpus.tracks[tidx];
        const TrackSeg* segs = corpus.segs.data() + tr.seg_offset;
        const int len = int(tr.seg_len);

        bool use_bos = (len <= S) || (u01() < bos_prob);
        int start = 0;
        if (on_window >= 0 && len > S) {
            // Up to S - window segments of context before the labeled window; all of it when that reaches the start.
            const int room = std::max(0, S - DIFF_WINDOW);
            start = std::max(0, on_window * DIFF_WINDOW - int(next_u32() % uint32_t(room + 1)));
            use_bos = start == 0;
        } else if (!use_bos && len > 1) {
            const int max_start = std::max(1, len - S);
            start = 1 + int(next_u32() % uint32_t(max_start));
        }

        // Track-level vertical bias hint (matches live drift governor feature channel).
        float sum_dy = 0.0f, sum_dx = 0.0f;
        const int win_end = std::min(len, start + S);
        for (int i = start; i < win_end; ++i) {
            sum_dx += float(segs[i].dx);
            sum_dy += float(segs[i].dy);
        }
        const float vert_bias = std::clamp(sum_dy / std::max(1.0f, sum_dx), -1.0f, 1.0f);

        // Difficulty of each label window this sample touches (or unknown), dropped out per window.
        const bool labeled = !corpus.seg_label.empty();
        const int first_win = start / DIFF_WINDOW;
        float win_diff[64];
        const int n_win = std::min(64, (std::min(len, start + S) - 1) / DIFF_WINDOW - first_win + 1);
        for (int k = 0; k < n_win; ++k) {
            const int seg0 = (first_win + k) * DIFF_WINDOW;
            float v = labeled ? diff_label_value(corpus.seg_label[tr.seg_offset + size_t(seg0)]) : -1.0f;
            if (v >= 0.0f && u01() < label_dropout) v = -1.0f;
            win_diff[k] = v;
        }

        float rel_y = 0.0f;
        bool has_prev_ang = false;
        float prev_ang = 0.0f;
        if (!use_bos && start >= 2) {
            prev_ang = std::atan2(float(segs[start - 2].dy), float(segs[start - 2].dx));
            has_prev_ang = true;
        }

        for (int s = 0; s < S; ++s) {
            const int seg_i = start + s;
            if (seg_i >= len) break;
            const int row_i = b * S + s;
            const bool is_bos = (s == 0 && use_bos);
            int prev_dx = 0, prev_dy = 0;
            if (!is_bos) {
                const TrackSeg& ps = segs[seg_i - 1];
                // Feed quantized table values so train continuous features match autoregressive inference.
                const int bdx = encode_dx(ps.dx);
                const int bdy = encode_dy(ps.dy);
                prev_dx = decode_dx(bdx);
                prev_dy = decode_dy(bdy);
                batch.in_dx[row_i] = bdx;
                batch.in_dy[row_i] = bdy;
                if (s > 0) rel_y += float(prev_dy);
            } else {
                batch.in_dx[row_i] = DX_BOS;
                batch.in_dy[row_i] = DY_BOS;
            }
            float cur_ang = 0.0f;
            // The difficulty of the stretch the target segment (seg_i) is in.
            const int wk = seg_i / DIFF_WINDOW - first_win;
            const float diff = (wk >= 0 && wk < n_win) ? win_diff[wk] : -1.0f;
            fill_cont_features(
                batch.in_cont.data() + size_t(row_i) * CONT_DIM,
                is_bos, prev_dx, prev_dy, rel_y, has_prev_ang, prev_ang,
                int(tr.level), tr.mean_dx, tr.roughness, vert_bias, cur_ang, diff
            );
            if (!is_bos) {
                prev_ang = cur_ang;
                has_prev_ang = true;
            }
            const TrackSeg& ts = segs[seg_i];
            batch.tgt_dx[row_i] = encode_dx(ts.dx);
            batch.tgt_dy[row_i] = encode_dy(ts.dy);
            batch.mask[row_i] = 1.0f;
        }
    }
}

// ------------------------------------------------------------------ autoregressive sampling

inline int sample_logits_top_p(const float* logits, int V, float temp, float top_p, uint32_t& rng_state) {
    auto next_u32 = [&]() {
        rng_state ^= rng_state << 13;
        rng_state ^= rng_state >> 17;
        rng_state ^= rng_state << 5;
        return rng_state;
    };
    if (temp <= 1e-4f) {
        int best = 0;
        for (int i = 1; i < V; ++i) if (logits[i] > logits[best]) best = i;
        return best;
    }
    std::vector<float> probs(static_cast<size_t>(V), 0.0f);
    float mx = logits[0] / temp;
    for (int i = 1; i < V; ++i) mx = std::max(mx, logits[i] / temp);
    float sum = 0.0f;
    for (int i = 0; i < V; ++i) {
        probs[i] = std::exp(logits[i] / temp - mx);
        sum += probs[i];
    }
    const float inv_s = 1.0f / std::max(sum, 1e-20f);
    for (int i = 0; i < V; ++i) probs[i] *= inv_s;

    std::vector<int> order(static_cast<size_t>(V), 0);
    std::iota(order.begin(), order.end(), 0);
    std::sort(order.begin(), order.end(), [&](int a, int b) { return probs[a] > probs[b]; });

    const float p_cap = std::clamp(top_p, 0.05f, 1.0f);
    float cum = 0.0f;
    int keep = 0;
    for (int i = 0; i < V; ++i) {
        cum += probs[order[i]];
        ++keep;
        if (cum >= p_cap) break;
    }
    const float u = (float(next_u32() >> 8) * (1.0f / 16777216.0f)) * cum;
    float acc = 0.0f;
    for (int i = 0; i < keep; ++i) {
        acc += probs[order[i]];
        if (acc >= u) return order[i];
    }
    return order[keep - 1];
}

struct GenConfig {
    int level = 1;            // 0=Easy, 1=Medium, 2=Pro
    int count = 64;           // new segments to emit
    float temp = 0.9f;
    float top_p = 0.92f;
    float mean_dx = 16.0f;
    float roughness = 0.55f;
    int anchor_y = 0;         // current world Y at seam (file units)
    int target_y = 0;         // soft gravity-well target Y for Rainbow Road (avoids ±32768 wrap)
    int max_abs_y = 20000;    // hard guard well inside int16 range [-32768, 32767]
    float max_slope = 0.0f;   // 0 = disabled; >0 caps |dy|/dx
    uint32_t seed = 42;
    float difficulty = -1.0f; // 0..1 = ask for road this hard (difficulty-trained weights); < 0 = don't say
    // Classifier-free guidance on the difficulty: each step also runs without it and the difference is
    // scaled by this much. 1 = off; higher follows the asked difficulty harder. Doubles the trunk runs.
    float guidance = 1.0f;
};

// Generic trunk runner callback: given (in_dx[S], in_dy[S], in_cont[S*CONT_DIM]), writes h_final[S*D].
template <class TrunkFn>
inline std::vector<std::pair<int, int>> generate_track_chunk(
    const TrackWeights& w,
    const std::vector<std::pair<int, int>>& seed_deltas,
    const GenConfig& cfg,
    TrunkFn&& run_trunk
) {
    const TrackArch& a = w.a;
    const int S = a.ctx_len, D = a.d_model, E = a.dx_emb, DH = a.dy_hidden;
    std::vector<std::pair<int, int>> history = seed_deltas;
    std::vector<std::pair<int, int>> out;
    out.reserve(size_t(std::max(0, cfg.count)));

    int cur_y = cfg.anchor_y;
    uint32_t rng = cfg.seed ? cfg.seed : 1u;

    std::vector<int> in_dx(size_t(S), DX_BOS);
    std::vector<int> in_dy(size_t(S), DY_BOS);
    std::vector<float> in_cont(size_t(S) * CONT_DIM, 0.0f);
    std::vector<float> h_final(size_t(S) * D, 0.0f);
    std::vector<float> dx_logits(size_t(a.dx_bins), 0.0f);
    std::vector<float> dy_act(size_t(DH), 0.0f);
    std::vector<float> dy_logits(size_t(a.dy_bins), 0.0f);
    const bool guided = cfg.difficulty >= 0.0f && cfg.guidance != 1.0f && a.cont_dim >= CONT_DIM;
    std::vector<float> h_plain(guided ? size_t(D) : 0, 0.0f);

    // dx logits, and dy logits given dx, from one final hidden state.
    auto head_dx = [&](const float* h, float* dst) {
        for (int j = 0; j < a.dx_bins; ++j) {
            float v = w.b_dx[j];
            for (int d = 0; d < D; ++d) v += h[d] * w.w_dx[size_t(d) * a.dx_bins + j];
            dst[j] = v;
        }
    };
    auto head_dy = [&](const float* h, int bdx, float* dst) {
        const float* emb = w.dx_out_emb.data() + size_t(bdx) * E;
        for (int j = 0; j < DH; ++j) {
            float v = w.b_dy_h[j];
            for (int d = 0; d < D; ++d) v += h[d] * w.w_dy_h[size_t(d) * DH + j];
            for (int e = 0; e < E; ++e) v += emb[e] * w.w_dy_dx[size_t(e) * DH + j];
            dy_act[j] = silu_scalar(v);
        }
        for (int j = 0; j < a.dy_bins; ++j) {
            float v = w.b_dy_o[j];
            for (int k = 0; k < DH; ++k) v += dy_act[k] * w.w_dy_o[size_t(k) * a.dy_bins + j];
            dst[j] = v;
        }
    };
    // logits = plain + guidance * (logits - plain), on log-probabilities so both sides are on one scale.
    auto guide = [&](std::vector<float>& logits, std::vector<float>& plain) {
        auto log_softmax = [](std::vector<float>& v) {
            const float mx = *std::max_element(v.begin(), v.end());
            float sum = 0.0f;
            for (float x : v) sum += std::exp(x - mx);
            const float z = mx + std::log(sum);
            for (float& x : v) x -= z;
        };
        log_softmax(logits);
        log_softmax(plain);
        for (size_t j = 0; j < logits.size(); ++j) logits[j] = plain[j] + cfg.guidance * (logits[j] - plain[j]);
    };
    std::vector<float> plain_dx(guided ? size_t(a.dx_bins) : 0, 0.0f);
    std::vector<float> plain_dy(guided ? size_t(a.dy_bins) : 0, 0.0f);

    for (int step = 0; step < cfg.count; ++step) {
        // Soft vertical drift governor steers back toward target_y so Rainbow Road stays centered.
        // v1 (16 features) gets a new value every segment. Later weights get one for the whole chunk,
        // as in training, where it is the slope of the whole window (ml/tbnet.py generates the same way).
        const int bias_y = a.cont_dim >= CONT_DIM ? cfg.anchor_y : cur_y;
        const float vert_bias = std::clamp(float(cfg.target_y - bias_y) / 1000.0f, -0.35f, 0.35f);
        const int take = std::min(int(history.size()), S - 1);
        const bool start_bos = (history.size() < size_t(S));
        const int ctx_pos = start_bos ? take : (S - 1);

        std::fill(in_dx.begin(), in_dx.end(), DX_BOS);
        std::fill(in_dy.begin(), in_dy.end(), DY_BOS);
        std::fill(in_cont.begin(), in_cont.end(), 0.0f);

        float rel_y = 0.0f;
        bool has_prev_ang = false;
        float prev_ang = 0.0f;
        const int hist_start = int(history.size()) - (ctx_pos + 1);
        if (!start_bos && hist_start > 0) {
            const auto& p0 = history[hist_start - 1];
            prev_ang = std::atan2(float(p0.second), float(std::max(1, p0.first)));
            has_prev_ang = true;
        }
        for (int pos = 0; pos <= ctx_pos; ++pos) {
            const bool is_bos = (pos == 0 && start_bos);
            int pdx = 0, pdy = 0;
            if (!is_bos) {
                const int hidx = start_bos ? (pos - 1) : (hist_start + pos);
                const auto& seg = history[size_t(hidx)];
                const int bdx = encode_dx(seg.first);
                const int bdy = encode_dy(seg.second);
                pdx = decode_dx(bdx);
                pdy = decode_dy(bdy);
                in_dx[pos] = bdx;
                in_dy[pos] = bdy;
                if (pos > 0) rel_y += float(pdy);
            }
            float ang = 0.0f;
            fill_cont_features(
                in_cont.data() + size_t(pos) * CONT_DIM,
                is_bos, pdx, pdy, rel_y, has_prev_ang, prev_ang,
                cfg.level, cfg.mean_dx, cfg.roughness, vert_bias, ang, cfg.difficulty
            );
            if (!is_bos) {
                prev_ang = ang;
                has_prev_ang = true;
            }
        }

        const float* h = h_final.data() + size_t(ctx_pos) * D;
        if (guided) {
            std::vector<float> plain_cont = in_cont;
            for (int pos = 0; pos <= ctx_pos; ++pos) {
                plain_cont[size_t(pos) * CONT_DIM + 16] = 0.0f;
                plain_cont[size_t(pos) * CONT_DIM + 17] = 0.0f;
            }
            run_trunk(in_dx.data(), in_dy.data(), plain_cont.data(), h_final.data());
            std::copy(h, h + D, h_plain.begin());
        }
        run_trunk(in_dx.data(), in_dy.data(), in_cont.data(), h_final.data());

        // Predict dx
        head_dx(h, dx_logits.data());
        if (guided) {
            head_dx(h_plain.data(), plain_dx.data());
            guide(dx_logits, plain_dx);
        }
        const int bdx = sample_logits_top_p(dx_logits.data(), a.dx_bins, cfg.temp, cfg.top_p, rng);
        const int dx = decode_dx(bdx);

        // Predict dy | context, dx
        head_dy(h, bdx, dy_logits.data());
        if (guided) {
            head_dy(h_plain.data(), bdx, plain_dy.data());
            guide(dy_logits, plain_dy);
        }
        const int bdy = sample_logits_top_p(dy_logits.data(), a.dy_bins, cfg.temp, cfg.top_p, rng);
        int dy = decode_dy(bdy);

        // Safety rails: optional slope limit + hard Y bound far inside int16 wrap limits.
        if (cfg.max_slope > 0.0f) {
            const int lim = std::max(1, int(std::round(cfg.max_slope * float(dx))));
            dy = std::clamp(dy, -lim, lim);
        }
        if (cur_y + dy > cfg.max_abs_y) dy = cfg.max_abs_y - cur_y;
        if (cur_y + dy < -cfg.max_abs_y) dy = -cfg.max_abs_y - cur_y;

        cur_y += dy;
        history.push_back({dx, dy});
        out.push_back({dx, dy});
    }
    return out;
}

// ------------------------------------------------------------------ self-tests

inline bool vocab_selftest() {
    for (int i = 1; i < DX_BINS; ++i) {
        if (DX_TABLE[i] <= DX_TABLE[i - 1]) {
            std::fprintf(stderr, "[selftest] DX_TABLE not strictly increasing at %d\n", i);
            return false;
        }
    }
    for (int i = 1; i < DY_BINS; ++i) {
        if (DY_TABLE[i] <= DY_TABLE[i - 1]) {
            std::fprintf(stderr, "[selftest] DY_TABLE not strictly increasing at %d\n", i);
            return false;
        }
    }
    for (int b = 0; b < DX_BINS; ++b) {
        if (encode_dx(decode_dx(b)) != b) {
            std::fprintf(stderr, "[selftest] DX round-trip failed at bin %d\n", b);
            return false;
        }
    }
    for (int b = 0; b < DY_BINS; ++b) {
        if (encode_dy(decode_dy(b)) != b) {
            std::fprintf(stderr, "[selftest] DY round-trip failed at bin %d\n", b);
            return false;
        }
    }
    if (decode_dx(encode_dx(0)) != 1 || decode_dx(encode_dx(500)) != 127) return false;
    if (decode_dy(encode_dy(-500)) != -128 || decode_dy(encode_dy(500)) != 127) return false;
    std::printf("[selftest] vocab OK (DX=%d bins [1..127], DY=%d bins [-128..127])\n", DX_BINS, DY_BINS);
    return true;
}

inline bool finite_diff_grad_check() {
    TrackArch a;
    a.ctx_len = 4;
    a.d_model = 16;
    a.n_layers = 2;
    a.n_heads = 2;
    a.d_ff = 32;
    a.dx_emb = 8;
    a.dy_emb = 8;
    a.dy_hidden = 16;

    TrackWeights w;
    w.init(a, 777);
    TrackWeights g;
    g.allocate(a);
    g.zero();

    TrackBatch batch;
    batch.resize(2, a.ctx_len);
    uint32_t rng = 12345;
    auto u = [&]() { rng ^= rng << 13; rng ^= rng >> 17; rng ^= rng << 5; return rng; };
    for (int t = 0; t < batch.B * batch.S; ++t) {
        batch.in_dx[t] = (t % a.ctx_len == 0) ? DX_BOS : int(u() % DX_BINS);
        batch.in_dy[t] = (t % a.ctx_len == 0) ? DY_BOS : int(u() % DY_BINS);
        for (int c = 0; c < CONT_DIM; ++c) batch.in_cont[size_t(t) * CONT_DIM + c] = float(int(u() % 200) - 100) / 100.0f;
        batch.tgt_dx[t] = int(u() % DX_BINS);
        batch.tgt_dy[t] = int(u() % DY_BINS);
        batch.mask[t] = (t == 7) ? 0.0f : 1.0f;
    }

    CpuLinearBackend cpu(batch.B, a);
    ForwardCache cache;
    const int grad_accum = 2;
    const float loss_scale = 8.0f;
    // Call twice with grad_accum=2 to verify accumulation and loss scaling cancel cleanly.
    forward_backward(w, batch, cpu, cache, g, grad_accum, loss_scale, true);
    forward_backward(w, batch, cpu, cache, g, grad_accum, loss_scale, true);

    auto wr = w.tensor_refs();
    auto gr = g.tensor_refs();
    const float eps = 2e-3f;
    constexpr double ATOL = 2e-3;
    constexpr double RTOL = 2e-2;
    double max_rel = 0.0;
    double max_abs = 0.0;
    double max_ratio = 0.0;
    std::string worst_name;
    TrackWeights dummy_g;
    dummy_g.allocate(a);
    for (size_t ti = 0; ti < wr.size(); ++ti) {
        auto& t = *wr[ti].data;
        const auto& gt = *gr[ti].data;
        const size_t step = std::max<size_t>(1, t.size() / 4);
        for (size_t idx = 0; idx < t.size(); idx += step) {
            const float orig = t[idx];
            t[idx] = orig + eps;
            const float lp = forward_backward(w, batch, cpu, cache, dummy_g, 1, 1.0f, false).total;
            t[idx] = orig - eps;
            const float lm = forward_backward(w, batch, cpu, cache, dummy_g, 1, 1.0f, false).total;
            t[idx] = orig;
            const float num = (lp - lm) / (2.0f * eps);
            const float ana = gt[idx];
            const double abs_e = std::abs(double(num - ana));
            const double mag = std::max(std::abs(double(num)), std::abs(double(ana)));
            const double tol = ATOL + RTOL * mag;
            const double ratio = abs_e / tol;
            if (ratio > max_ratio) {
                max_ratio = ratio;
                max_rel = abs_e / std::max(1e-6, mag);
                max_abs = abs_e;
                worst_name = wr[ti].name + "[" + std::to_string(idx) + "] num=" + std::to_string(num) + " ana=" + std::to_string(ana);
            }
        }
    }
    const bool ok = max_ratio <= 1.0;
    std::printf("[selftest] finite-diff grad check %s (max_ratio=%.3f, max_abs=%.4e, max_rel=%.4e, worst=%s)\n",
                ok ? "PASS" : "FAIL", max_ratio, max_abs, max_rel, worst_name.c_str());
    return ok;
}

} // namespace track_ai
} // namespace gd
