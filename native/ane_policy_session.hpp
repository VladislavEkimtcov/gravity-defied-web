#pragma once
// Reusable C++17 Apple Neural Engine policy wrapper (ane-native):
// - Supports both standard MLPs (via ane::graph) and 1D Conv terrain-lookahead models (handwritten MIL).
// - Compiles once and accepts dynamic weight updates via ane_write_f16 without recompilation.
// - Also supports frozen/constant-weight sessions for deployment builds.
// - Directly consumes/produces IEEE binary16 (_Float16) buffers via ane_write_f16 / ane_read_f16.
#include <ane/ane.hpp>
#include <unistd.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <memory>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace gd {

enum class NetworkKind {
    Mlp,
    Conv1dTerrain,   // Spatial terrain 1D Conv + temporal bike/suspension frame stack + MLP head
};

struct PolicySpec {
    NetworkKind kind = NetworkKind::Mlp;
    size_t batch = 256;
    size_t in_dim = 64;
    size_t h1 = 256;
    size_t h2 = 256;
    size_t out_dim = 9;
    // Conv1dTerrain spatial + temporal dimensions:
    //   - Spatial: conv_windows K=3 windows over upcoming terrain (rel_x, rel_y, slope, curvature -> 12ch)
    //   - Temporal: bike_dim = frame_stack(4 ticks x 16 bike/suspension features) = 64 floats
    size_t conv_windows = 32;
    size_t conv_in_ch = 12;
    size_t conv_out_ch = 32;
    size_t pool_stride = 4; // 32 -> 8 pooled spatial tokens (or 64 -> 16)
    size_t bike_dim = 64;
    bool frozen = false;
};

struct PolicyWeights {
    PolicySpec spec;
    std::vector<float> w_conv, b_conv; // [conv_in_ch, conv_out_ch], [conv_out_ch]
    std::vector<float> w1, b1;
    std::vector<float> w2, b2;
    std::vector<float> wo, bo;

    // FP16 mirrors for zero-conversion dynamic ANE weight uploads
    std::vector<uint16_t> w_conv_f16, b_conv_f16;
    std::vector<uint16_t> w1_f16, b1_f16, w2_f16, b2_f16, wo_f16, bo_f16;

    size_t fc1_in_dim() const {
        if (spec.kind == NetworkKind::Mlp) return spec.in_dim;
        return (spec.conv_windows / spec.pool_stride) * spec.conv_out_ch + spec.bike_dim;
    }

    size_t param_count() const {
        size_t n = w1.size() + b1.size() + w2.size() + b2.size() + wo.size() + bo.size();
        if (spec.kind == NetworkKind::Conv1dTerrain) n += w_conv.size() + b_conv.size();
        return n;
    }

    void allocate_and_init(const PolicySpec& s, uint32_t seed = 42) {
        spec = s;
        size_t fc1_in = fc1_in_dim();
        if (spec.kind == NetworkKind::Conv1dTerrain) {
            w_conv.assign(spec.conv_in_ch * spec.conv_out_ch, 0.0f);
            b_conv.assign(spec.conv_out_ch, 0.0f);
        } else {
            w_conv.clear();
            b_conv.clear();
        }
        w1.assign(fc1_in * spec.h1, 0.0f);
        b1.assign(spec.h1, 0.0f);
        if (spec.h2 > 0) {
            w2.assign(spec.h1 * spec.h2, 0.0f);
            b2.assign(spec.h2, 0.0f);
        } else {
            w2.clear();
            b2.clear();
        }
        size_t last_h = spec.h2 > 0 ? spec.h2 : spec.h1;
        wo.assign(last_h * spec.out_dim, 0.0f);
        bo.assign(spec.out_dim, 0.0f);

        // Deterministic PRNG Xavier/He init
        uint32_t st = seed ? seed : 1;
        auto next_u32 = [&]() {
            st ^= st << 13;
            st ^= st >> 17;
            st ^= st << 5;
            return st;
        };
        auto next_uniform = [&]() { return (next_u32() / 4294967296.0f) * 2.0f - 1.0f; };
        auto init_mat = [&](std::vector<float>& m, size_t fan_in, float gain) {
            float scale = gain / std::sqrt(static_cast<float>(std::max<size_t>(1, fan_in)));
            for (float& v : m) v = next_uniform() * scale;
        };
        if (spec.kind == NetworkKind::Conv1dTerrain) init_mat(w_conv, spec.conv_in_ch, 1.414f);
        init_mat(w1, fc1_in, 1.414f);
        if (spec.h2 > 0) init_mat(w2, spec.h1, 1.414f);
        init_mat(wo, last_h, 0.5f);
        sync_f16();
    }

    void sync_f16() {
        auto conv = [](const std::vector<float>& src, std::vector<uint16_t>& dst) {
            dst.resize(src.size());
            for (size_t i = 0; i < src.size(); ++i) {
                _Float16 h = static_cast<_Float16>(src[i]);
                std::memcpy(&dst[i], &h, 2);
            }
        };
        if (spec.kind == NetworkKind::Conv1dTerrain) {
            conv(w_conv, w_conv_f16);
            conv(b_conv, b_conv_f16);
        }
        conv(w1, w1_f16); conv(b1, b1_f16);
        conv(w2, w2_f16); conv(b2, b2_f16);
        conv(wo, wo_f16); conv(bo, bo_f16);
    }
};

class AnePolicySession {
public:
    explicit AnePolicySession(const PolicySpec& spec, const PolicyWeights* initial_weights = nullptr)
        : spec_(spec), chunk_batch_(compute_chunk_batch(spec)) {
        if (spec_.frozen && !initial_weights) {
            throw std::invalid_argument("AnePolicySession frozen mode requires initial_weights");
        }
        if (spec_.kind == NetworkKind::Mlp) {
            build_mlp(initial_weights);
        } else {
            build_conv1d_mil(initial_weights);
        }
        if (!spec_.frozen && initial_weights) {
            update_weights(*initial_weights);
        }
    }

    const PolicySpec& spec() const { return spec_; }
    const ane_setup_times& setup_times() const { return setup_times_; }
    size_t chunk_batch() const { return chunk_batch_; }

    void update_weights(const PolicyWeights& w) {
        if (spec_.frozen) throw std::logic_error("Cannot update weights on a frozen AnePolicySession");
        if (spec_.kind == NetworkKind::Conv1dTerrain) {
            sess_->write_f16(slot_wc_, w.w_conv_f16.data(), w.w_conv_f16.size());
            sess_->write_f16(slot_bc_, w.b_conv_f16.data(), w.b_conv_f16.size());
        }
        sess_->write_f16(slot_w1_, w.w1_f16.data(), w.w1_f16.size());
        sess_->write_f16(slot_b1_, w.b1_f16.data(), w.b1_f16.size());
        if (spec_.h2 > 0) {
            sess_->write_f16(slot_w2_, w.w2_f16.data(), w.w2_f16.size());
            sess_->write_f16(slot_b2_, w.b2_f16.data(), w.b2_f16.size());
        }
        sess_->write_f16(slot_wo_, w.wo_f16.data(), w.wo_f16.size());
        sess_->write_f16(slot_bo_, w.bo_f16.data(), w.bo_f16.size());
    }

    // Direct FP16 evaluation for MLP: obs_f16 [batch * in_dim], out_f16 [batch * out_dim].
    void eval_mlp_f16(const uint16_t* obs_f16, uint16_t* out_f16, size_t active_batch) {
        for (size_t off = 0; off < active_batch; off += chunk_batch_) {
            size_t n = std::min(chunk_batch_, active_batch - off);
            if (n == chunk_batch_) {
                sess_->write_f16(slot_obs_, obs_f16 + off * spec_.in_dim, chunk_batch_ * spec_.in_dim);
                sess_->evaluate();
                sess_->read_f16(slot_out_, out_f16 + off * spec_.out_dim, chunk_batch_ * spec_.out_dim);
            } else {
                pad_in_.assign(chunk_batch_ * spec_.in_dim, 0);
                std::memcpy(pad_in_.data(), obs_f16 + off * spec_.in_dim, n * spec_.in_dim * sizeof(uint16_t));
                pad_out_.resize(chunk_batch_ * spec_.out_dim);
                sess_->write_f16(slot_obs_, pad_in_.data(), pad_in_.size());
                sess_->evaluate();
                sess_->read_f16(slot_out_, pad_out_.data(), pad_out_.size());
                std::memcpy(out_f16 + off * spec_.out_dim, pad_out_.data(), n * spec_.out_dim * sizeof(uint16_t));
            }
        }
    }

    // Direct FP16 evaluation for Conv1dTerrain: patches [batch * conv_windows * conv_in_ch], bike [batch * bike_dim].
    void eval_conv_f16(const uint16_t* patches_f16, const uint16_t* bike_f16, uint16_t* out_f16, size_t active_batch) {
        const size_t patch_stride = spec_.conv_windows * spec_.conv_in_ch;
        for (size_t off = 0; off < active_batch; off += chunk_batch_) {
            size_t n = std::min(chunk_batch_, active_batch - off);
            if (n == chunk_batch_) {
                sess_->write_f16(slot_patches_, patches_f16 + off * patch_stride, chunk_batch_ * patch_stride);
                sess_->write_f16(slot_bike_, bike_f16 + off * spec_.bike_dim, chunk_batch_ * spec_.bike_dim);
                sess_->evaluate();
                sess_->read_f16(slot_out_, out_f16 + off * spec_.out_dim, chunk_batch_ * spec_.out_dim);
            } else {
                pad_patches_.assign(chunk_batch_ * patch_stride, 0);
                pad_bike_.assign(chunk_batch_ * spec_.bike_dim, 0);
                std::memcpy(pad_patches_.data(), patches_f16 + off * patch_stride, n * patch_stride * sizeof(uint16_t));
                std::memcpy(pad_bike_.data(), bike_f16 + off * spec_.bike_dim, n * spec_.bike_dim * sizeof(uint16_t));
                pad_out_.resize(chunk_batch_ * spec_.out_dim);
                sess_->write_f16(slot_patches_, pad_patches_.data(), pad_patches_.size());
                sess_->write_f16(slot_bike_, pad_bike_.data(), pad_bike_.size());
                sess_->evaluate();
                sess_->read_f16(slot_out_, pad_out_.data(), pad_out_.size());
                std::memcpy(out_f16 + off * spec_.out_dim, pad_out_.data(), n * spec_.out_dim * sizeof(uint16_t));
            }
        }
    }

private:
    PolicySpec spec_;
    size_t chunk_batch_;
    ane_setup_times setup_times_{};
    std::unique_ptr<ane::session> sess_;

    size_t slot_obs_ = 0, slot_patches_ = 0, slot_bike_ = 0;
    size_t slot_wc_ = 0, slot_bc_ = 0, slot_w1_ = 0, slot_b1_ = 0, slot_w2_ = 0, slot_b2_ = 0, slot_wo_ = 0, slot_bo_ = 0;
    size_t slot_out_ = 0;

    std::vector<uint16_t> pad_in_, pad_patches_, pad_bike_, pad_out_;

    static size_t compute_chunk_batch(const PolicySpec& s) {
        if (s.kind == NetworkKind::Mlp) {
            // ane::graph enforces M * N * K <= 2^28 per matmul. Keep chunk_batch_ <= (2^28 / max_KN) and <= 4096.
            size_t last_h = s.h2 > 0 ? s.h2 : s.h1;
            size_t max_kn = std::max({s.in_dim * s.h1, s.h1 * std::max<size_t>(1, s.h2), last_h * s.out_dim});
            size_t max_b = (1ULL << 28) / std::max<size_t>(1, max_kn);
            // Round down to a multiple of 64 (at least 1)
            size_t aligned_b = max_b >= 64 ? (max_b & ~size_t(63)) : std::max<size_t>(1, max_b);
            return std::min<size_t>({s.batch, size_t(4096), aligned_b});
        }
        // Keep B * conv_windows <= 16384 (r1 reshape [1, B_chunk, W, C1] stays within ANECCompiler limits).
        size_t max_conv_b = std::min<size_t>(size_t(512), 16384 / std::max<size_t>(1, s.conv_windows));
        size_t fc1_in = (s.conv_windows / s.pool_stride) * s.conv_out_ch + s.bike_dim;
        size_t last_h = s.h2 > 0 ? s.h2 : s.h1;
        size_t max_kn = std::max({fc1_in * s.h1, s.h1 * std::max<size_t>(1, s.h2), last_h * s.out_dim});
        size_t max_mac_b = (1ULL << 28) / std::max<size_t>(1, max_kn);
        return std::min<size_t>({s.batch, max_conv_b, max_mac_b});
    }

    void build_mlp(const PolicyWeights* w) {
        ane::graph g;
        auto obs = g.input("obs", {1, chunk_batch_, spec_.in_dim});
        auto make_const_or_in = [&](const char* name, ane_shape sh, const std::vector<float>& vals) -> ane_value {
            if (spec_.frozen) return g.constant(sh, vals);
            return g.input(name, sh);
        };
        auto w1v = make_const_or_in("w1", {1, spec_.in_dim, spec_.h1}, w ? w->w1 : std::vector<float>{});
        auto b1v = make_const_or_in("b1", {1, 1, spec_.h1}, w ? w->b1 : std::vector<float>{});
        auto cur = g.relu(g.add(g.matmul(obs, w1v), b1v));
        size_t last_h = spec_.h1;

        if (spec_.h2 > 0) {
            auto w2v = make_const_or_in("w2", {1, spec_.h1, spec_.h2}, w ? w->w2 : std::vector<float>{});
            auto b2v = make_const_or_in("b2", {1, 1, spec_.h2}, w ? w->b2 : std::vector<float>{});
            cur = g.relu(g.add(g.matmul(cur, w2v), b2v));
            last_h = spec_.h2;
        }
        auto wov = make_const_or_in("wo", {1, last_h, spec_.out_dim}, w ? w->wo : std::vector<float>{});
        auto bov = make_const_or_in("bo", {1, 1, spec_.out_dim}, w ? w->bo : std::vector<float>{});
        g.output("out", g.add(g.matmul(cur, wov), bov));

        sess_ = std::make_unique<ane::session>(g.open(&setup_times_));
        slot_obs_ = sess_->tensor_index(ANE_INPUT, "obs");
        if (!spec_.frozen) {
            slot_w1_ = sess_->tensor_index(ANE_INPUT, "w1");
            slot_b1_ = sess_->tensor_index(ANE_INPUT, "b1");
            if (spec_.h2 > 0) {
                slot_w2_ = sess_->tensor_index(ANE_INPUT, "w2");
                slot_b2_ = sess_->tensor_index(ANE_INPUT, "b2");
            }
            slot_wo_ = sess_->tensor_index(ANE_INPUT, "wo");
            slot_bo_ = sess_->tensor_index(ANE_INPUT, "bo");
        }
        slot_out_ = sess_->tensor_index(ANE_OUTPUT, "out");
    }

    // ane-native keys staged models by a hash of the program, and dynamic-weight sessions of one
    // architecture have identical programs: salt an op name so same-shape sessions (tiers that share
    // an architecture, or two server processes) never collide on "cannot reserve model directory".
    static std::string unique_salt() {
        static std::atomic<uint64_t> counter{0};
        const auto now = std::chrono::steady_clock::now().time_since_epoch().count();
        std::ostringstream os;
        os << std::hex << uint64_t(::getpid()) << "_" << counter.fetch_add(1) << "_" << uint64_t(now);
        return os.str();
    }

    // Handwritten MIL: 1D Conv-via-Matmul over sliding terrain segments + max_pool + leaky_relu + concat + MLP head.
    // Input patches: [1, 1, B * W, C_in], bike: [1, 1, B, bike_dim]
    void build_conv1d_mil(const PolicyWeights* w) {
        (void)w; // Dynamic input weights supported cleanly without recompiling
        const size_t B = chunk_batch_;
        const size_t W = spec_.conv_windows;
        const size_t Cin = spec_.conv_in_ch;
        const size_t C1 = spec_.conv_out_ch;
        const size_t P = spec_.pool_stride;
        const size_t Wp = W / P;
        const size_t flat_dim = Wp * C1;
        const size_t fused_dim = flat_dim + spec_.bike_dim;
        const size_t H1 = spec_.h1;
        const size_t H2 = spec_.h2 > 0 ? spec_.h2 : spec_.h1;
        const size_t Out = spec_.out_dim;

        std::ostringstream os;
        os << "program(1.3) {\n"
           << "func main<ios18>("
           << "tensor<fp16,[1,1," << (B * W) << "," << Cin << "]> patches, "
           << "tensor<fp16,[1,1," << B << "," << spec_.bike_dim << "]> bike, "
           << "tensor<fp16,[1,1," << Cin << "," << C1 << "]> wc, "
           << "tensor<fp16,[1,1,1," << C1 << "]> bc, "
           << "tensor<fp16,[1,1," << fused_dim << "," << H1 << "]> w1, "
           << "tensor<fp16,[1,1,1," << H1 << "]> b1, ";
        if (spec_.h2 > 0) {
            os << "tensor<fp16,[1,1," << H1 << "," << H2 << "]> w2, "
               << "tensor<fp16,[1,1,1," << H2 << "]> b2, ";
        }
        os << "tensor<fp16,[1,1," << H2 << "," << Out << "]> wo, "
           << "tensor<fp16,[1,1,1," << Out << "]> bo) {\n"
           << "  bool f = const()[name=string(\"f\"),val=bool(false)];\n"
           << "  fp16 alpha = const()[name=string(\"alpha\"),val=fp16(0.1)];\n"
           << "  tensor<fp16,[1,1," << (B * W) << "," << C1 << "]> c1 = matmul(transpose_x=f,transpose_y=f,x=patches,y=wc)[name=string(\"c1\")];\n"
           << "  tensor<fp16,[1,1," << (B * W) << "," << C1 << "]> c1b = add(x=c1,y=bc)[name=string(\"c1b\")];\n"
           << "  tensor<fp16,[1,1," << (B * W) << "," << C1 << "]> c1a = leaky_relu(alpha=alpha,x=c1b)[name=string(\"c1a\")];\n"
           << "  tensor<int32,[4]> s4 = const()[name=string(\"s4\"),val=tensor<int32,[4]>([1," << B << "," << W << "," << C1 << "])];\n"
           << "  tensor<fp16,[1," << B << "," << W << "," << C1 << "]> r1 = reshape(shape=s4,x=c1a)[name=string(\"r1\")];\n"
           << "  tensor<int32,[2]> k2 = const()[name=string(\"k2\"),val=tensor<int32,[2]>([" << P << ",1])];\n"
           << "  tensor<int32,[2]> st = const()[name=string(\"st\"),val=tensor<int32,[2]>([" << P << ",1])];\n"
           << "  tensor<int32,[4]> pd = const()[name=string(\"pd\"),val=tensor<int32,[4]>([0,0,0,0])];\n"
           << "  string pt = const()[name=string(\"pt\"),val=string(\"valid\")];\n"
           << "  tensor<fp16,[1," << B << "," << Wp << "," << C1 << "]> mp = max_pool(ceil_mode=f,kernel_sizes=k2,pad=pd,pad_type=pt,strides=st,x=r1)[name=string(\"mp\")];\n"
           << "  tensor<int32,[4]> sflat = const()[name=string(\"sflat\"),val=tensor<int32,[4]>([1,1," << B << "," << flat_dim << "])];\n"
           << "  tensor<fp16,[1,1," << B << "," << flat_dim << "]> flat = reshape(shape=sflat,x=mp)[name=string(\"flat\")];\n"
           << "  int32 ax = const()[name=string(\"ax\"),val=int32(3)];\n"
           << "  tensor<fp16,[1,1," << B << "," << fused_dim << "]> fused = concat(axis=ax,interleave=f,values=(flat,bike))[name=string(\"fused_" << unique_salt() << "\")];\n"
           << "  tensor<fp16,[1,1," << B << "," << H1 << "]> fc1 = matmul(transpose_x=f,transpose_y=f,x=fused,y=w1)[name=string(\"fc1\")];\n"
           << "  tensor<fp16,[1,1," << B << "," << H1 << "]> fc1b = add(x=fc1,y=b1)[name=string(\"fc1b\")];\n"
           << "  tensor<fp16,[1,1," << B << "," << H1 << "]> h1 = leaky_relu(alpha=alpha,x=fc1b)[name=string(\"h1\")];\n";
        std::string last = "h1";
        if (spec_.h2 > 0) {
            os << "  tensor<fp16,[1,1," << B << "," << H2 << "]> fc2 = matmul(transpose_x=f,transpose_y=f,x=h1,y=w2)[name=string(\"fc2\")];\n"
               << "  tensor<fp16,[1,1," << B << "," << H2 << "]> fc2b = add(x=fc2,y=b2)[name=string(\"fc2b\")];\n"
               << "  tensor<fp16,[1,1," << B << "," << H2 << "]> h2 = leaky_relu(alpha=alpha,x=fc2b)[name=string(\"h2\")];\n";
            last = "h2";
        }
        os << "  tensor<fp16,[1,1," << B << "," << Out << "]> lo = matmul(transpose_x=f,transpose_y=f,x=" << last << ",y=wo)[name=string(\"lo\")];\n"
           << "  tensor<fp16,[1,1," << B << "," << Out << "]> out = add(x=lo,y=bo)[name=string(\"out\")];\n"
           << "} -> (out); }";

        std::string mil = os.str();
        ane_program prog{mil.data(), mil.size(), nullptr, 0};
        sess_ = std::make_unique<ane::session>(prog, &setup_times_);
        slot_patches_ = sess_->tensor_index(ANE_INPUT, "patches");
        slot_bike_ = sess_->tensor_index(ANE_INPUT, "bike");
        slot_wc_ = sess_->tensor_index(ANE_INPUT, "wc");
        slot_bc_ = sess_->tensor_index(ANE_INPUT, "bc");
        slot_w1_ = sess_->tensor_index(ANE_INPUT, "w1");
        slot_b1_ = sess_->tensor_index(ANE_INPUT, "b1");
        if (spec_.h2 > 0) {
            slot_w2_ = sess_->tensor_index(ANE_INPUT, "w2");
            slot_b2_ = sess_->tensor_index(ANE_INPUT, "b2");
        }
        slot_wo_ = sess_->tensor_index(ANE_INPUT, "wo");
        slot_bo_ = sess_->tensor_index(ANE_INPUT, "bo");
        slot_out_ = 0; // Raw MIL single output is bound at slot 0 (ANE renames to "<name>@output").
    }
};

} // namespace gd
