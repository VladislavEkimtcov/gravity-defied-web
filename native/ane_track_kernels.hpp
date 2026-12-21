#pragma once
// Fast low-level Apple Neural Engine engine for the Gravity Defied AI Track Builder.
//
// Design (zero CoreML; direct AppleNeuralEngine.framework via ane-native v0.2.0):
//   1. Training (`AneTrackTrainEngine`):
//      - Compiles a small fixed set of persistent dynamic-weight MIL kernels ONCE at startup
//        (10-11 total compiles, reused across ALL layers and ALL optimizer steps).
//      - Never hits macOS's ~119-compiles-per-process limit and pays 0 ms compilation per step.
//      - Passes weights as runtime FP16 IOSurface inputs to MIL `matmul` (recall ANE rejects
//        dynamic runtime weights in `conv` on h13g, whereas `matmul` accepts dynamic inputs!).
//      - Runs forward GEMMs, FFN SiLU, optional causal multi-head attention forward, backward dX,
//        and backward dW (with runtime FP16 `inv_scale` scalar input to avoid FP16 overflow!) on ANE.
//      - Keeps RMSNorm, attention softmax backward, cross-entropy loss, and fp32 master-weight
//        AdamW on host Accelerate to prevent FP16 NaN cascades.
//   2. Deployment inference (`AneTrackFrozenInfer`):
//      - Compiles the full L-layer causal Transformer trunk ONCE with all weights baked into a
//        64-byte-aligned MILBlob v2 constant file (fastest steady-state ANE inference for live
//        multiplayer Rainbow Road generation).
#include "gd_track_model.hpp"
#include <ane/ane.hpp>
#include <unistd.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <memory>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace gd {
namespace track_ai {

// Conservative cap below the ~119 per-process AppleNeuralEngine compilation ceiling.
constexpr uint32_t ANE_MAX_PROCESS_COMPILES = 96u;

class AneCompileBudget {
public:
    static uint32_t used() { return count_.load(); }
    static void reserve_one(const char* label) {
        const uint32_t next = count_.fetch_add(1) + 1;
        if (next > ANE_MAX_PROCESS_COMPILES) {
            throw std::runtime_error(
                std::string("ANE compile budget exceeded (") + std::to_string(next) + "/" +
                std::to_string(ANE_MAX_PROCESS_COMPILES) + ") while compiling " + label +
                " — persistent kernels must not recompile per step!"
            );
        }
    }

private:
    static inline std::atomic<uint32_t> count_{0};
};

// ane-native keys staged model directories by program hash; salting one op name guarantees
// distinct keys across same-shape sessions and concurrent processes.
inline std::string track_unique_salt() {
    static std::atomic<uint64_t> counter{0};
    std::ostringstream os;
    os << std::hex << uint64_t(::getpid()) << "_" << counter.fetch_add(1) << "_"
       << uint64_t(std::chrono::steady_clock::now().time_since_epoch().count());
    return os.str();
}

inline std::string mil_t4(size_t a0, size_t a1, size_t a2, size_t a3) {
    return "tensor<fp16,[" + std::to_string(a0) + "," + std::to_string(a1) + "," +
           std::to_string(a2) + "," + std::to_string(a3) + "]>";
}

inline void check_mnk(const char* label, size_t m, size_t n, size_t k) {
    if (m == 0 || n == 0 || k == 0 || m > 4096 || n > 4096 || k > 4096) {
        throw std::runtime_error(std::string(label) + ": dim outside [1, 4096]");
    }
    constexpr uint64_t MAX_MNK = (1ULL << 28);
    if (uint64_t(m) * uint64_t(n) * uint64_t(k) > MAX_MNK) {
        throw std::runtime_error(
            std::string(label) + ": M*N*K exceeds 2^28 (" + std::to_string(m) + "x" +
            std::to_string(n) + "x" + std::to_string(k) + "); reduce --batch-seq"
        );
    }
}

// Raw MIL outputs may be returned out of declaration order and suffixed with "@output".
inline size_t find_mil_output_slot(const ane::session& s, const std::string& name) {
    const std::string suffixed = name + "@output";
    const size_t n = s.count(ANE_OUTPUT);
    for (size_t i = 0; i < n; ++i) {
        const ane_tensor& info = s.info(ANE_OUTPUT, i);
        if (name == info.name || suffixed == info.name) return i;
    }
    if (n == 1) return 0;
    std::ostringstream os;
    os << "ANE output '" << name << "' not found among:";
    for (size_t i = 0; i < n; ++i) os << " " << s.info(ANE_OUTPUT, i).name;
    throw std::runtime_error(os.str());
}

// Canonical MILBlob v2 packer (64-byte-aligned records, no trailing padding).
struct TrackMilBlob {
    std::vector<std::vector<uint16_t>> data;
    std::vector<size_t> meta;
    std::vector<uint8_t> bytes;

    size_t add_f32_as_f16(const std::vector<float>& v) {
        std::vector<uint16_t> h(v.size());
        f32_to_f16_buf(v.data(), h.data(), v.size());
        data.push_back(std::move(h));
        return data.size() - 1;
    }

    void build() {
        const size_t n = data.size();
        size_t pos = 64;
        std::vector<size_t> dpos;
        dpos.reserve(n);
        meta.clear();
        meta.reserve(n);
        for (size_t i = 0; i < n; ++i) {
            meta.push_back(pos);
            pos += 64;
            dpos.push_back(pos);
            const size_t b = data[i].size() * 2;
            pos += (i + 1 < n) ? ((b + 63) & ~size_t(63)) : b;
        }
        bytes.assign(pos, 0);
        auto put = [&](size_t at, auto val) { std::memcpy(bytes.data() + at, &val, sizeof(val)); };
        put(0, uint32_t(n));
        put(4, uint32_t(2));
        for (size_t i = 0; i < n; ++i) {
            const size_t b = data[i].size() * 2;
            put(meta[i], uint32_t(0xdeadbeef));
            put(meta[i] + 4, uint32_t(1)); // fp16
            put(meta[i] + 8, uint64_t(b));
            put(meta[i] + 16, uint64_t(dpos[i]));
            std::memcpy(bytes.data() + dpos[i], data[i].data(), b);
        }
    }
};

// ------------------------------------------------------------------ persistent dynamic-weight kernels

struct MatmulKernel {
    std::unique_ptr<ane::session> sess;
    size_t in_a = 0, in_b = 0, in_s = 0, out_c = 0;
    size_t elems_a = 0, elems_b = 0, elems_c = 0;
    bool has_scale = false;
    std::vector<uint16_t> buf_a, buf_b, buf_c;

    // Computes C = (scaled ? inv_s : 1) * op(A) @ op(B) in dynamic FP16 IOSurfaces.
    void init(const char* label, size_t a_r, size_t a_c, size_t b_r, size_t b_c, size_t c_r, size_t c_c,
              bool tx, bool ty, bool scaled) {
        const size_t M = c_r, N = c_c, K = tx ? a_r : a_c;
        check_mnk(label, M, N, K);
        has_scale = scaled;
        elems_a = a_r * a_c;
        elems_b = b_r * b_c;
        elems_c = c_r * c_c;
        buf_a.resize(elems_a);
        buf_b.resize(elems_b);
        buf_c.resize(elems_c);

        std::ostringstream m;
        m << "program(1.3) {\nfunc main<ios18>("
          << mil_t4(1, 1, a_r, a_c) << " a, "
          << mil_t4(1, 1, b_r, b_c) << " b";
        if (scaled) m << ", " << mil_t4(1, 1, 1, 1) << " inv_s";
        m << ") {\n"
          << "  bool tx = const()[name=string(\"tx\"),val=bool(" << (tx ? "true" : "false") << ")];\n"
          << "  bool ty = const()[name=string(\"ty\"),val=bool(" << (ty ? "true" : "false") << ")];\n"
          << "  " << mil_t4(1, 1, c_r, c_c) << " p = matmul(transpose_x=tx,transpose_y=ty,x=a,y=b)[name=string(\"mm_"
          << label << "_" << track_unique_salt() << "\")];\n";
        if (scaled) {
            m << "  " << mil_t4(1, 1, c_r, c_c) << " out = mul(x=p,y=inv_s)[name=string(\"out\")];\n"
              << "} -> (out); }\n";
        } else {
            m << "} -> (p); }\n";
        }
        const std::string mil = m.str();
        AneCompileBudget::reserve_one(label);
        ane_program prog{mil.data(), mil.size(), nullptr, 0};
        sess = std::make_unique<ane::session>(prog);
        in_a = sess->tensor_index(ANE_INPUT, "a");
        in_b = sess->tensor_index(ANE_INPUT, "b");
        if (scaled) in_s = sess->tensor_index(ANE_INPUT, "inv_s");
        out_c = find_mil_output_slot(*sess, scaled ? "out" : "p");
    }

    void run(const float* a, const float* b, float* out, float inv_s = 1.0f, bool accum = false) {
        f32_to_f16_buf(a, buf_a.data(), elems_a);
        f32_to_f16_buf(b, buf_b.data(), elems_b);
        sess->write_f16(in_a, buf_a.data(), elems_a);
        sess->write_f16(in_b, buf_b.data(), elems_b);
        if (has_scale) {
            const uint16_t s16 = f32_to_f16(inv_s);
            sess->write_f16(in_s, &s16, 1);
        }
        sess->evaluate();
        sess->read_f16(out_c, buf_c.data(), elems_c);
        if (accum) {
            for (size_t i = 0; i < elems_c; ++i) out[i] += f16_to_f32(buf_c[i]);
        } else {
            f16_to_f32_buf(buf_c.data(), out, elems_c);
        }
    }

    // Accumulated transposed output for dW2^T = d_out^T @ h_act -> out[dst_r, dst_c] += result^T
    void run_accum_transposed(const float* a, const float* b, float inv_s, float* dst, size_t src_r, size_t src_c) {
        f32_to_f16_buf(a, buf_a.data(), elems_a);
        f32_to_f16_buf(b, buf_b.data(), elems_b);
        sess->write_f16(in_a, buf_a.data(), elems_a);
        sess->write_f16(in_b, buf_b.data(), elems_b);
        if (has_scale) {
            const uint16_t s16 = f32_to_f16(inv_s);
            sess->write_f16(in_s, &s16, 1);
        }
        sess->evaluate();
        sess->read_f16(out_c, buf_c.data(), elems_c);
        for (size_t r = 0; r < src_r; ++r) {
            for (size_t c = 0; c < src_c; ++c) {
                dst[c * src_r + r] += f16_to_f32(buf_c[r * src_c + c]);
            }
        }
    }
};

// Fused FFN forward kernel: x [T,D] @ w1 [D,F] -> h_pre; silu -> h_act; h_act @ w2 [F,D] -> out
struct FfnFwdKernel {
    std::unique_ptr<ane::session> sess;
    size_t in_x = 0, in_w1 = 0, in_w2 = 0;
    size_t out_hpre = 0, out_hact = 0, out_y = 0;
    size_t n_td = 0, n_df = 0, n_tf = 0;
    std::vector<uint16_t> bx, bw1, bw2, bhpre, bhact, by;

    void init(size_t T, size_t D, size_t F) {
        check_mnk("ffn_fwd_1", T, F, D);
        check_mnk("ffn_fwd_2", T, D, F);
        n_td = T * D;
        n_df = D * F;
        n_tf = T * F;
        bx.resize(n_td);
        bw1.resize(n_df);
        bw2.resize(n_df);
        bhpre.resize(n_tf);
        bhact.resize(n_tf);
        by.resize(n_td);

        std::ostringstream m;
        m << "program(1.3) {\nfunc main<ios18>("
          << mil_t4(1, 1, T, D) << " x, "
          << mil_t4(1, 1, D, F) << " w1, "
          << mil_t4(1, 1, F, D) << " w2) {\n"
          << "  bool f = const()[name=string(\"f\"),val=bool(false)];\n"
          << "  " << mil_t4(1, 1, T, F) << " h_pre = matmul(transpose_x=f,transpose_y=f,x=x,y=w1)[name=string(\"h_pre_"
          << track_unique_salt() << "\")];\n"
          << "  " << mil_t4(1, 1, T, F) << " sig = sigmoid(x=h_pre)[name=string(\"sig\")];\n"
          << "  " << mil_t4(1, 1, T, F) << " h_act = mul(x=h_pre,y=sig)[name=string(\"h_act\")];\n"
          << "  " << mil_t4(1, 1, T, D) << " out = matmul(transpose_x=f,transpose_y=f,x=h_act,y=w2)[name=string(\"out\")];\n"
          << "} -> (h_pre, h_act, out); }\n";
        const std::string mil = m.str();
        AneCompileBudget::reserve_one("ffn_fwd");
        ane_program prog{mil.data(), mil.size(), nullptr, 0};
        sess = std::make_unique<ane::session>(prog);
        in_x = sess->tensor_index(ANE_INPUT, "x");
        in_w1 = sess->tensor_index(ANE_INPUT, "w1");
        in_w2 = sess->tensor_index(ANE_INPUT, "w2");
        out_hpre = find_mil_output_slot(*sess, "h_pre");
        out_hact = find_mil_output_slot(*sess, "h_act");
        out_y = find_mil_output_slot(*sess, "out");
    }

    void run(const float* x, const float* w1, const float* w2, float* h_pre, float* h_act, float* out) {
        f32_to_f16_buf(x, bx.data(), n_td);
        f32_to_f16_buf(w1, bw1.data(), n_df);
        f32_to_f16_buf(w2, bw2.data(), n_df);
        sess->write_f16(in_x, bx.data(), n_td);
        sess->write_f16(in_w1, bw1.data(), n_df);
        sess->write_f16(in_w2, bw2.data(), n_df);
        sess->evaluate();
        sess->read_f16(out_hpre, bhpre.data(), n_tf);
        sess->read_f16(out_hact, bhact.data(), n_tf);
        sess->read_f16(out_y, by.data(), n_td);
        f16_to_f32_buf(bhpre.data(), h_pre, n_tf);
        f16_to_f32_buf(bhact.data(), h_act, n_tf);
        f16_to_f32_buf(by.data(), out, n_td);
    }
};

// Causal multi-head attention forward on ANE (N=1 matmul/softmax over channel axis B*H).
// Uses additive mask 0 (j<=i) / -10000.0 (j>i) instead of -inf to avoid FP16 NaN.
struct AttnFwdKernel {
    std::unique_ptr<ane::session> sess;
    size_t in_qkv = 0, in_mask = 0;
    size_t out_probs = 0, out_ctx = 0;
    size_t n_qkv = 0, n_probs = 0, n_ctx = 0, n_mask = 0;
    std::vector<uint16_t> bqkv, bprobs, bctx;

    void init(size_t B, size_t S, size_t H, size_t D) {
        const size_t T = B * S, hd = D / H;
        check_mnk("attn_qk", S, S, hd);
        n_qkv = T * 3 * D;
        n_probs = B * H * S * S;
        n_ctx = T * D;
        n_mask = S * S;
        bqkv.resize(n_qkv);
        bprobs.resize(n_probs);
        bctx.resize(n_ctx);

        const float scale = 1.0f / std::sqrt(float(hd));
        std::ostringstream m;
        m << "program(1.3) {\nfunc main<ios18>("
          << mil_t4(1, 1, T, 3 * D) << " qkv, "
          << mil_t4(1, 1, S, S) << " mask) {\n"
          << "  bool f = const()[name=string(\"f\"),val=bool(false)];\n"
          << "  bool t = const()[name=string(\"t\"),val=bool(true)];\n"
          << "  int32 ax3 = const()[name=string(\"ax3\"),val=int32(3)];\n"
          << "  fp16 sc = const()[name=string(\"sc\"),val=fp16(" << scale << ")];\n"
          << "  tensor<int32,[3]> ss = const()[name=string(\"ss\"),val=tensor<int32,[3]>([" << D << "," << D << "," << D << "])];\n"
          << "  tensor<int32,[4]> s_bshd = const()[name=string(\"s_bshd\"),val=tensor<int32,[4]>([" << B << "," << S << "," << H << "," << hd << "])];\n"
          << "  tensor<int32,[4]> s_bhsd = const()[name=string(\"s_bhsd\"),val=tensor<int32,[4]>([" << B << "," << H << "," << S << "," << hd << "])];\n"
          << "  tensor<int32,[4]> s_1bh = const()[name=string(\"s_1bh\"),val=tensor<int32,[4]>([1," << (B * H) << "," << S << "," << hd << "])];\n"
          << "  tensor<int32,[4]> s_td = const()[name=string(\"s_td\"),val=tensor<int32,[4]>([1,1," << T << "," << D << "])];\n"
          << "  tensor<int32,[4]> perm = const()[name=string(\"perm\"),val=tensor<int32,[4]>([0,2,1,3])];\n"
          << "  " << mil_t4(1, 1, T, D) << " q0, " << mil_t4(1, 1, T, D) << " k0, " << mil_t4(1, 1, T, D)
          << " v0 = split(x=qkv,axis=ax3,split_sizes=ss)[name=string(\"qkv_sp_" << track_unique_salt() << "\")];\n"
          << "  " << mil_t4(B, S, H, hd) << " q1 = reshape(shape=s_bshd,x=q0)[name=string(\"q1\")];\n"
          << "  " << mil_t4(B, H, S, hd) << " q2 = transpose(perm=perm,x=q1)[name=string(\"q2\")];\n"
          << "  " << mil_t4(1, B * H, S, hd) << " q = reshape(shape=s_1bh,x=q2)[name=string(\"q\")];\n"
          << "  " << mil_t4(B, S, H, hd) << " k1 = reshape(shape=s_bshd,x=k0)[name=string(\"k1\")];\n"
          << "  " << mil_t4(B, H, S, hd) << " k2 = transpose(perm=perm,x=k1)[name=string(\"k2\")];\n"
          << "  " << mil_t4(1, B * H, S, hd) << " k = reshape(shape=s_1bh,x=k2)[name=string(\"k\")];\n"
          << "  " << mil_t4(B, S, H, hd) << " v1 = reshape(shape=s_bshd,x=v0)[name=string(\"v1\")];\n"
          << "  " << mil_t4(B, H, S, hd) << " v2 = transpose(perm=perm,x=v1)[name=string(\"v2\")];\n"
          << "  " << mil_t4(1, B * H, S, hd) << " v = reshape(shape=s_1bh,x=v2)[name=string(\"v\")];\n"
          << "  " << mil_t4(1, B * H, S, S) << " raw = matmul(transpose_x=f,transpose_y=t,x=q,y=k)[name=string(\"raw\")];\n"
          << "  " << mil_t4(1, B * H, S, S) << " scaled = mul(x=raw,y=sc)[name=string(\"scaled\")];\n"
          << "  " << mil_t4(1, B * H, S, S) << " masked = add(x=scaled,y=mask)[name=string(\"masked\")];\n"
          << "  " << mil_t4(1, B * H, S, S) << " probs = softmax(axis=ax3,x=masked)[name=string(\"probs\")];\n"
          << "  " << mil_t4(1, B * H, S, hd) << " c0 = matmul(transpose_x=f,transpose_y=f,x=probs,y=v)[name=string(\"c0\")];\n"
          << "  " << mil_t4(B, H, S, hd) << " c1 = reshape(shape=s_bhsd,x=c0)[name=string(\"c1\")];\n"
          << "  " << mil_t4(B, S, H, hd) << " c2 = transpose(perm=perm,x=c1)[name=string(\"c2\")];\n"
          << "  " << mil_t4(1, 1, T, D) << " ctx = reshape(shape=s_td,x=c2)[name=string(\"ctx\")];\n"
          << "} -> (probs, ctx); }\n";
        (void)0;
        const std::string mil = m.str();
        AneCompileBudget::reserve_one("attn_fwd");
        ane_program prog{mil.data(), mil.size(), nullptr, 0};
        sess = std::make_unique<ane::session>(prog);
        in_qkv = sess->tensor_index(ANE_INPUT, "qkv");
        in_mask = sess->tensor_index(ANE_INPUT, "mask");
        out_probs = find_mil_output_slot(*sess, "probs");
        out_ctx = find_mil_output_slot(*sess, "ctx");

        // Upload static causal mask once into persistent IOSurface.
        std::vector<uint16_t> mask16(n_mask, 0);
        const uint16_t neg = f32_to_f16(-10000.0f);
        for (size_t i = 0; i < S; ++i) {
            for (size_t j = i + 1; j < S; ++j) mask16[i * S + j] = neg;
        }
        sess->write_f16(in_mask, mask16.data(), n_mask);
    }

    void run(const float* qkv, float* probs, float* ctx) {
        f32_to_f16_buf(qkv, bqkv.data(), n_qkv);
        sess->write_f16(in_qkv, bqkv.data(), n_qkv);
        sess->evaluate();
        sess->read_f16(out_probs, bprobs.data(), n_probs);
        sess->read_f16(out_ctx, bctx.data(), n_ctx);
        f16_to_f32_buf(bprobs.data(), probs, n_probs);
        f16_to_f32_buf(bctx.data(), ctx, n_ctx);
    }
};

class AneTrackTrainEngine final : public LinearBackend {
public:
    AneTrackTrainEngine(int B, const TrackArch& a, bool use_ane_attn = true)
        : B_(B), S_(a.ctx_len), T_(B * a.ctx_len), H_(a.n_heads), D_(a.d_model), F_(a.d_ff), use_ane_attn_(use_ane_attn) {
        a.validate();
        const size_t T = size_t(T_), D = size_t(D_), F = size_t(F_);
        const uint32_t before = AneCompileBudget::used();
        qkv_fwd_.init("qkv_fwd", T, D, D, 3 * D, T, 3 * D, false, false, false);
        o_fwd_.init("o_fwd", T, D, D, D, T, D, false, false, false);
        ffn_fwd_.init(T, D, F);
        if (use_ane_attn_) {
            attn_fwd_.init(size_t(B), size_t(S_), size_t(H_), D);
        }
        ffn_dx_w2_.init("ffn_dx_w2", T, D, F, D, T, F, false, true, false);
        ffn_dx_w1_.init("ffn_dx_w1", T, F, D, F, T, D, false, true, false);
        o_dx_.init("o_dx", T, D, D, D, T, D, false, true, false);
        qkv_dx_.init("qkv_dx", T, 3 * D, D, 3 * D, T, D, false, true, false);
        dw_dd_.init("dw_dd", T, D, T, D, D, D, true, false, true);
        dw_d3d_.init("dw_d3d", T, D, T, 3 * D, D, 3 * D, true, false, true);
        dw_df_.init("dw_df", T, D, T, F, D, F, true, false, true);
        compiles_ = AneCompileBudget::used() - before;
        std::printf("[ane] Compiled %u persistent dynamic-weight kernels (total process compiles: %u/%u, attn=%s)\n",
                    compiles_, AneCompileBudget::used(), ANE_MAX_PROCESS_COMPILES,
                    use_ane_attn_ ? "ANE" : "CPU-fp32");
    }

    const char* name() const override { return use_ane_attn_ ? "ane-dynamic-full" : "ane-dynamic-hybrid-attn"; }
    bool handles_attn_fwd() const override { return use_ane_attn_; }
    uint32_t compiles_used() const { return compiles_; }

    void qkv_fwd(const float* x, const float* w_qkv, float* qkv) override { qkv_fwd_.run(x, w_qkv, qkv); }
    void o_fwd(const float* x, const float* w_o, float* out) override { o_fwd_.run(x, w_o, out); }
    void ffn_fwd(const float* x, const float* w1, const float* w2, float* h_pre, float* h_act, float* out) override {
        ffn_fwd_.run(x, w1, w2, h_pre, h_act, out);
    }
    void attn_fwd(const float* qkv, float* probs, float* ctx) override { attn_fwd_.run(qkv, probs, ctx); }

    void ffn_dx_w2(const float* d_out, const float* w2, float* d_h_act) override { ffn_dx_w2_.run(d_out, w2, d_h_act); }
    void ffn_dx_w1(const float* d_h_pre, const float* w1, float* d_x) override { ffn_dx_w1_.run(d_h_pre, w1, d_x); }
    void o_dx(const float* d_out, const float* w_o, float* d_ctx) override { o_dx_.run(d_out, w_o, d_ctx); }
    void qkv_dx(const float* d_qkv, const float* w_qkv, float* d_x) override { qkv_dx_.run(d_qkv, w_qkv, d_x); }

    void dw_dd_accum(const float* a, const float* b, float* g, float inv_scale) override {
        dw_dd_.run(a, b, g, inv_scale, true);
    }
    void dw_d3d_accum(const float* a, const float* b, float* g, float inv_scale) override {
        dw_d3d_.run(a, b, g, inv_scale, true);
    }
    void dw_df_accum(const float* a, const float* b, float* g, float inv_scale) override {
        dw_df_.run(a, b, g, inv_scale, true);
    }
    // dW2 = h_act^T @ d_out = (d_out^T @ h_act)^T — reuses dw_df kernel (no extra ANE compile!).
    void dw_fd_accum(const float* h_act, const float* d_out, float* g_w2, float inv_scale) override {
        dw_df_.run_accum_transposed(d_out, h_act, inv_scale, g_w2, size_t(D_), size_t(F_));
    }

    // Verifies every compiled ANE kernel against fp32 Accelerate reference within fp16 tolerance.
    bool verify_vs_cpu(const TrackArch& arch) {
        CpuLinearBackend ref(B_, arch);
        uint32_t st = 999111u;
        auto fill = [&](std::vector<float>& v, float scale) {
            for (float& x : v) {
                st ^= st << 13; st ^= st >> 17; st ^= st << 5;
                x = ((float(st >> 8) * (1.0f / 16777216.0f)) * 2.0f - 1.0f) * scale;
            }
        };
        auto max_err = [](const std::vector<float>& a, const std::vector<float>& b) {
            double me = 0.0;
            for (size_t i = 0; i < a.size(); ++i) me = std::max(me, std::abs(double(a[i] - b[i])));
            return me;
        };

        const size_t T = size_t(T_), D = size_t(D_), F = size_t(F_);
        std::vector<float> x(T * D), wqkv(D * 3 * D), wo(D * D), w1(D * F), w2(F * D);
        std::vector<float> dout(T * D), dqkv(T * 3 * D), dhpre(T * F), hact(T * F);
        fill(x, 0.5f); fill(wqkv, 0.1f); fill(wo, 0.1f); fill(w1, 0.1f); fill(w2, 0.1f);
        fill(dout, 0.2f); fill(dqkv, 0.2f); fill(dhpre, 0.2f); fill(hact, 0.5f);

        bool ok = true;
        auto chk = [&](const char* label, double err, double tol) {
            std::printf("[selftest] ANE vs CPU %-10s max_err=%.4e (tol=%.1e) %s\n",
                        label, err, tol, err <= tol ? "PASS" : "FAIL");
            if (err > tol) ok = false;
        };

        std::vector<float> r1(T * 3 * D), a1(T * 3 * D);
        ref.qkv_fwd(x.data(), wqkv.data(), r1.data());
        qkv_fwd(x.data(), wqkv.data(), a1.data());
        chk("qkv_fwd", max_err(r1, a1), 2e-2);

        if (use_ane_attn_) {
            const size_t np = size_t(B_) * H_ * S_ * S_;
            std::vector<float> rp(np), ap(np), rc(T * D), ac(T * D);
            ref.attn_fwd(r1.data(), rp.data(), rc.data());
            attn_fwd(r1.data(), ap.data(), ac.data());
            chk("attn_p", max_err(rp, ap), 2e-2);
            chk("attn_ctx", max_err(rc, ac), 2e-2);
        }

        std::vector<float> ro(T * D), ao(T * D);
        ref.o_fwd(x.data(), wo.data(), ro.data());
        o_fwd(x.data(), wo.data(), ao.data());
        chk("o_fwd", max_err(ro, ao), 2e-2);

        std::vector<float> rhp(T * F), ahp(T * F), rha(T * F), aha(T * F), rfo(T * D), afo(T * D);
        ref.ffn_fwd(x.data(), w1.data(), w2.data(), rhp.data(), rha.data(), rfo.data());
        ffn_fwd(x.data(), w1.data(), w2.data(), ahp.data(), aha.data(), afo.data());
        // M1 Pro (h13g) ANE implements sigmoid with a coarse hardware approximation (~1.5e-2 max err in silu).
        chk("ffn_hpre", max_err(rhp, ahp), 2e-2);
        chk("ffn_hact", max_err(rha, aha), 2.5e-2);
        chk("ffn_fwd", max_err(rfo, afo), 5e-2);

        std::vector<float> rdh(T * F), adh(T * F);
        ref.ffn_dx_w2(dout.data(), w2.data(), rdh.data());
        ffn_dx_w2(dout.data(), w2.data(), adh.data());
        chk("ffn_dx_w2", max_err(rdh, adh), 2e-2);

        std::vector<float> rdx(T * D), adx(T * D);
        ref.ffn_dx_w1(dhpre.data(), w1.data(), rdx.data());
        ffn_dx_w1(dhpre.data(), w1.data(), adx.data());
        chk("ffn_dx_w1", max_err(rdx, adx), 2e-2);

        ref.o_dx(dout.data(), wo.data(), rdx.data());
        o_dx(dout.data(), wo.data(), adx.data());
        chk("o_dx", max_err(rdx, adx), 2e-2);

        ref.qkv_dx(dqkv.data(), wqkv.data(), rdx.data());
        qkv_dx(dqkv.data(), wqkv.data(), adx.data());
        chk("qkv_dx", max_err(rdx, adx), 3e-2);

        const float inv_s = 1.0f / 64.0f;
        std::vector<float> rgdd(D * D, 0), agdd(D * D, 0);
        ref.dw_dd_accum(x.data(), dout.data(), rgdd.data(), inv_s);
        dw_dd_accum(x.data(), dout.data(), agdd.data(), inv_s);
        chk("dw_dd", max_err(rgdd, agdd), 2e-2);

        std::vector<float> rg3d(D * 3 * D, 0), ag3d(D * 3 * D, 0);
        ref.dw_d3d_accum(x.data(), dqkv.data(), rg3d.data(), inv_s);
        dw_d3d_accum(x.data(), dqkv.data(), ag3d.data(), inv_s);
        chk("dw_d3d", max_err(rg3d, ag3d), 2e-2);

        std::vector<float> rgdf(D * F, 0), agdf(D * F, 0);
        ref.dw_df_accum(x.data(), dhpre.data(), rgdf.data(), inv_s);
        dw_df_accum(x.data(), dhpre.data(), agdf.data(), inv_s);
        chk("dw_df", max_err(rgdf, agdf), 2e-2);

        std::vector<float> rgfd(F * D, 0), agfd(F * D, 0);
        ref.dw_fd_accum(hact.data(), dout.data(), rgfd.data(), inv_s);
        dw_fd_accum(hact.data(), dout.data(), agfd.data(), inv_s);
        chk("dw_fd", max_err(rgfd, agfd), 2e-2);

        return ok;
    }

private:
    int B_, S_, T_, H_, D_, F_;
    bool use_ane_attn_;
    uint32_t compiles_ = 0;
    MatmulKernel qkv_fwd_, o_fwd_, ffn_dx_w2_, ffn_dx_w1_, o_dx_, qkv_dx_, dw_dd_, dw_d3d_, dw_df_;
    FfnFwdKernel ffn_fwd_;
    AttnFwdKernel attn_fwd_;
};

// ------------------------------------------------------------------ frozen deployment trunk (B=1)

// Compiles the full L-layer causal Transformer trunk once with baked FP16 BLOBFILE constants.
// Inputs: x0 [1,1,S,D] (embedded input + pos_emb on host), mask [1,1,S,S] (written once).
// Output: h_final [1,1,S,D].
class AneTrackFrozenInfer {
public:
    explicit AneTrackFrozenInfer(const TrackWeights& w) : a_(w.a) {
        a_.validate();
        const size_t S = size_t(a_.ctx_len), D = size_t(a_.d_model), F = size_t(a_.d_ff);
        const size_t H = size_t(a_.n_heads), hd = size_t(a_.head_dim());
        const float scale = 1.0f / std::sqrt(float(hd));

        TrackMilBlob blob;
        struct LayerIds { size_t g1, qkv, o, g2, w1, w2; };
        std::vector<LayerIds> lids(size_t(a_.n_layers));
        for (int l = 0; l < a_.n_layers; ++l) {
            const auto& lw = w.layers[l];
            lids[l] = {
                blob.add_f32_as_f16(lw.ln1_g),
                blob.add_f32_as_f16(lw.w_qkv),
                blob.add_f32_as_f16(lw.w_o),
                blob.add_f32_as_f16(lw.ln2_g),
                blob.add_f32_as_f16(lw.w1),
                blob.add_f32_as_f16(lw.w2),
            };
        }
        const size_t id_lnf = blob.add_f32_as_f16(w.ln_f_g);
        blob.build();

        auto cst = [&](const std::string& name, const std::string& type, size_t idx) {
            return "  " + type + " " + name + " = const()[name=string(\"" + name + "\"),val=" + type +
                   "(BLOBFILE(path=string(\"@model_path/weights/w.bin\"),offset=uint64(" +
                   std::to_string(blob.meta[idx]) + ")))];\n";
        };
        std::ostringstream m;
        m << "program(1.3) {\nfunc main<ios18>("
          << mil_t4(1, 1, S, D) << " x0, "
          << mil_t4(1, 1, S, S) << " mask) {\n"
          << "  bool f = const()[name=string(\"f\"),val=bool(false)];\n"
          << "  bool t = const()[name=string(\"t\"),val=bool(true)];\n"
          << "  int32 ax3 = const()[name=string(\"ax3\"),val=int32(3)];\n"
          << "  tensor<int32,[1]> rax = const()[name=string(\"rax\"),val=tensor<int32,[1]>([3])];\n"
          << "  fp16 eps = const()[name=string(\"eps\"),val=fp16(0.0001)];\n"
          << "  fp16 nh = const()[name=string(\"nh\"),val=fp16(-0.5)];\n"
          << "  fp16 sc = const()[name=string(\"sc\"),val=fp16(" << scale << ")];\n"
          << "  tensor<int32,[3]> ss = const()[name=string(\"ss\"),val=tensor<int32,[3]>([" << D << "," << D << "," << D << "])];\n"
          << "  tensor<int32,[4]> s_shd = const()[name=string(\"s_shd\"),val=tensor<int32,[4]>([1," << S << "," << H << "," << hd << "])];\n"
          << "  tensor<int32,[4]> s_hsd = const()[name=string(\"s_hsd\"),val=tensor<int32,[4]>([1," << H << "," << S << "," << hd << "])];\n"
          << "  tensor<int32,[4]> s_sd = const()[name=string(\"s_sd\"),val=tensor<int32,[4]>([1,1," << S << "," << D << "])];\n"
          << "  tensor<int32,[4]> perm = const()[name=string(\"perm\"),val=tensor<int32,[4]>([0,2,1,3])];\n";

        auto emit_rmsnorm = [&](const std::string& p, const std::string& x_name, const std::string& g_name) {
            m << "  " << mil_t4(1, 1, S, D) << " " << p << "_sq = mul(x=" << x_name << ",y=" << x_name << ")[name=string(\"" << p << "_sq\")];\n"
              << "  " << mil_t4(1, 1, S, 1) << " " << p << "_ms = reduce_mean(axes=rax,keep_dims=t,x=" << p << "_sq)[name=string(\"" << p << "_ms\")];\n"
              << "  " << mil_t4(1, 1, S, 1) << " " << p << "_me = add(x=" << p << "_ms,y=eps)[name=string(\"" << p << "_me\")];\n"
              << "  " << mil_t4(1, 1, S, 1) << " " << p << "_ir = pow(x=" << p << "_me,y=nh)[name=string(\"" << p << "_ir\")];\n"
              << "  " << mil_t4(1, 1, S, D) << " " << p << "_xn = mul(x=" << x_name << ",y=" << p << "_ir)[name=string(\"" << p << "_xn\")];\n"
              << "  " << mil_t4(1, 1, S, D) << " " << p << "_y = mul(x=" << p << "_xn,y=" << g_name << ")[name=string(\"" << p << "_y\")];\n";
        };

        std::string cur = "x0";
        const std::string salt = track_unique_salt();
        for (int l = 0; l < a_.n_layers; ++l) {
            const std::string p = "l" + std::to_string(l) + "_" + salt;
            m << cst(p + "_g1", mil_t4(1, 1, 1, D), lids[l].g1)
              << cst(p + "_wqkv", mil_t4(1, 1, D, 3 * D), lids[l].qkv)
              << cst(p + "_wo", mil_t4(1, 1, D, D), lids[l].o)
              << cst(p + "_g2", mil_t4(1, 1, 1, D), lids[l].g2)
              << cst(p + "_w1", mil_t4(1, 1, D, F), lids[l].w1)
              << cst(p + "_w2", mil_t4(1, 1, F, D), lids[l].w2);
            emit_rmsnorm(p + "_n1", cur, p + "_g1");
            m << "  " << mil_t4(1, 1, S, 3 * D) << " " << p << "_qkv = matmul(transpose_x=f,transpose_y=f,x=" << p << "_n1_y,y=" << p << "_wqkv)[name=string(\"" << p << "_qkv\")];\n"
              << "  " << mil_t4(1, 1, S, D) << " " << p << "_q0, " << mil_t4(1, 1, S, D) << " " << p << "_k0, " << mil_t4(1, 1, S, D) << " " << p << "_v0"
              << " = split(x=" << p << "_qkv,axis=ax3,split_sizes=ss)[name=string(\"" << p << "_sp\")];\n"
              << "  " << mil_t4(1, S, H, hd) << " " << p << "_q1 = reshape(shape=s_shd,x=" << p << "_q0)[name=string(\"" << p << "_q1\")];\n"
              << "  " << mil_t4(1, H, S, hd) << " " << p << "_q = transpose(perm=perm,x=" << p << "_q1)[name=string(\"" << p << "_q\")];\n"
              << "  " << mil_t4(1, S, H, hd) << " " << p << "_k1 = reshape(shape=s_shd,x=" << p << "_k0)[name=string(\"" << p << "_k1\")];\n"
              << "  " << mil_t4(1, H, S, hd) << " " << p << "_k = transpose(perm=perm,x=" << p << "_k1)[name=string(\"" << p << "_k\")];\n"
              << "  " << mil_t4(1, S, H, hd) << " " << p << "_v1 = reshape(shape=s_shd,x=" << p << "_v0)[name=string(\"" << p << "_v1\")];\n"
              << "  " << mil_t4(1, H, S, hd) << " " << p << "_v = transpose(perm=perm,x=" << p << "_v1)[name=string(\"" << p << "_v\")];\n"
              << "  " << mil_t4(1, H, S, S) << " " << p << "_qk = matmul(transpose_x=f,transpose_y=t,x=" << p << "_q,y=" << p << "_k)[name=string(\"" << p << "_qk\")];\n"
              << "  " << mil_t4(1, H, S, S) << " " << p << "_sc = mul(x=" << p << "_qk,y=sc)[name=string(\"" << p << "_sc\")];\n"
              << "  " << mil_t4(1, H, S, S) << " " << p << "_mk = add(x=" << p << "_sc,y=mask)[name=string(\"" << p << "_mk\")];\n"
              << "  " << mil_t4(1, H, S, S) << " " << p << "_pr = softmax(axis=ax3,x=" << p << "_mk)[name=string(\"" << p << "_pr\")];\n"
              << "  " << mil_t4(1, H, S, hd) << " " << p << "_c0 = matmul(transpose_x=f,transpose_y=f,x=" << p << "_pr,y=" << p << "_v)[name=string(\"" << p << "_c0\")];\n"
              << "  " << mil_t4(1, S, H, hd) << " " << p << "_c1 = transpose(perm=perm,x=" << p << "_c0)[name=string(\"" << p << "_c1\")];\n"
              << "  " << mil_t4(1, 1, S, D) << " " << p << "_ctx = reshape(shape=s_sd,x=" << p << "_c1)[name=string(\"" << p << "_ctx\")];\n"
              << "  " << mil_t4(1, 1, S, D) << " " << p << "_ao = matmul(transpose_x=f,transpose_y=f,x=" << p << "_ctx,y=" << p << "_wo)[name=string(\"" << p << "_ao\")];\n"
              << "  " << mil_t4(1, 1, S, D) << " " << p << "_xm = add(x=" << cur << ",y=" << p << "_ao)[name=string(\"" << p << "_xm\")];\n";
            emit_rmsnorm(p + "_n2", p + "_xm", p + "_g2");
            m << "  " << mil_t4(1, 1, S, F) << " " << p << "_hp = matmul(transpose_x=f,transpose_y=f,x=" << p << "_n2_y,y=" << p << "_w1)[name=string(\"" << p << "_hp\")];\n"
              << "  " << mil_t4(1, 1, S, F) << " " << p << "_sg = sigmoid(x=" << p << "_hp)[name=string(\"" << p << "_sg\")];\n"
              << "  " << mil_t4(1, 1, S, F) << " " << p << "_ha = mul(x=" << p << "_hp,y=" << p << "_sg)[name=string(\"" << p << "_ha\")];\n"
              << "  " << mil_t4(1, 1, S, D) << " " << p << "_fo = matmul(transpose_x=f,transpose_y=f,x=" << p << "_ha,y=" << p << "_w2)[name=string(\"" << p << "_fo\")];\n"
              << "  " << mil_t4(1, 1, S, D) << " " << p << "_y = add(x=" << p << "_xm,y=" << p << "_fo)[name=string(\"" << p << "_y\")];\n";
            cur = p + "_y";
        }
        m << cst("lnf_g", mil_t4(1, 1, 1, D), id_lnf);
        emit_rmsnorm("lnf", cur, "lnf_g");
        m << "} -> (lnf_y); }\n";

        const std::string mil = m.str();
        AneCompileBudget::reserve_one("frozen_infer_trunk");
        ane_weight wt{"w.bin", blob.bytes.data(), blob.bytes.size()};
        ane_program prog{mil.c_str(), mil.size(), &wt, 1};
        sess_ = std::make_unique<ane::session>(prog);
        in_x0_ = sess_->tensor_index(ANE_INPUT, "x0");
        in_mask_ = sess_->tensor_index(ANE_INPUT, "mask");
        out_h_ = find_mil_output_slot(*sess_, "lnf_y");

        std::vector<uint16_t> mask16(S * S, 0);
        const uint16_t neg = f32_to_f16(-10000.0f);
        for (size_t i = 0; i < S; ++i) {
            for (size_t j = i + 1; j < S; ++j) mask16[i * S + j] = neg;
        }
        sess_->write_f16(in_mask_, mask16.data(), S * S);
        bx_.resize(S * D);
        bh_.resize(S * D);
    }

    // Runs frozen trunk on host-embedded input x0 [S*D], writing h_final [S*D].
    void eval(const float* x0, float* h_final) {
        f32_to_f16_buf(x0, bx_.data(), bx_.size());
        sess_->write_f16(in_x0_, bx_.data(), bx_.size());
        sess_->evaluate();
        sess_->read_f16(out_h_, bh_.data(), bh_.size());
        f16_to_f32_buf(bh_.data(), h_final, bh_.size());
    }

    // Convenience wrapper matching generate_track_chunk's TrunkFn callback.
    void run_from_tokens(
        const TrackWeights& w,
        const int* in_dx,
        const int* in_dy,
        const float* in_cont,
        float* h_final
    ) {
        const int S = a_.ctx_len, D = a_.d_model, E = a_.dx_emb, EY = a_.dy_emb, IN = a_.in_dim();
        fused_.resize(size_t(S) * IN);
        x0_.resize(size_t(S) * D);
        for (int s = 0; s < S; ++s) {
            float* row = fused_.data() + size_t(s) * IN;
            const int bx = std::clamp(in_dx[s], 0, DX_BOS);
            const int by = std::clamp(in_dy[s], 0, DY_BOS);
            std::memcpy(row, w.dx_emb.data() + size_t(bx) * E, size_t(E) * sizeof(float));
            std::memcpy(row + E, w.dy_emb.data() + size_t(by) * EY, size_t(EY) * sizeof(float));
            std::memcpy(row + E + EY, in_cont + size_t(s) * CONT_DIM, size_t(a_.cont_dim) * sizeof(float));
        }
        sgemm_rm(false, false, S, D, IN, 1.0f, fused_.data(), w.w_in.data(), 0.0f, x0_.data());
        for (int s = 0; s < S; ++s) {
            float* xr = x0_.data() + size_t(s) * D;
            const float* pe = w.pos_emb.data() + size_t(s) * D;
            for (int d = 0; d < D; ++d) xr[d] += w.b_in[d] + pe[d];
        }
        eval(x0_.data(), h_final);
    }

private:
    TrackArch a_;
    std::unique_ptr<ane::session> sess_;
    size_t in_x0_ = 0, in_mask_ = 0, out_h_ = 0;
    std::vector<uint16_t> bx_, bh_;
    std::vector<float> fused_, x0_;
};

} // namespace track_ai
} // namespace gd
