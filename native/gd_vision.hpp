#pragma once
// Vision policy for the Gravity Defied neural bots (`ANEV` weights): the bot looks at a rendered
// image of its surroundings instead of hand-made terrain features.
//
//   image  4 x 32 x 64 (C,H,W), 3 world units per pixel, camera on the chassis, world-aligned:
//          x from -40 to +152 (behind/ahead), y from +48 (top row) to -48.
//          ch0 terrain (fraction of each pixel below the contact surface), ch1-3 the bike drawn at
//          ticks t, t-4 and t-8 in the current camera frame, so motion is visible.
//   vector 72 floats: the V3 bike vector (4-tick pose/velocity/suspension stack, league, progress...)
//   net    3 convs (per-layer kernel/stride/pad; default non-overlapping 4x4/4, 2x2/2, 2x2/2 "patchify"
//          kernels, which keep CPU training cheap), leaky 0.1 -> flatten (C,H,W) ++ vector -> H1 -> H2 -> 9 logits + value
//
// Both the trainer and the ANE worker render from the same 112-float wire (BikeSim::extract_wire /
// ObsTracker.extractV4), so the live server only ships that wire and the worker draws the image.
#include "gd_physics.hpp"
#include <ane/ane.hpp>
#include <Accelerate/Accelerate.h>
#include <unistd.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <functional>
#include <memory>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

namespace gd {
namespace vision {

constexpr uint32_t MAGIC = 0x56454E41u; // "ANEV"
constexpr uint32_t FMT_F32 = 3, FMT_F16 = 4;
constexpr int IC = 4, IH = 32, IW = 64, IMG = IC * IH * IW;
constexpr double PX = 3.0, VX0 = -40.0, VY1 = 48.0;
// The physics contacts the track with parts shifted down 8 units and a ~6-8 unit radius, so a
// resting wheel centre sits ~20.5 units above the polyline. The terrain is drawn lifted so the
// drawn wheels (radius 7) touch it exactly when the physics wheels do.
constexpr double GROUND_LIFT = 13.5;
constexpr int VEC = BikeSim::V3_BIKE_DIM; // 72: the body-sense vector
constexpr int WIRE = BikeSim::WIRE;       // 112: wire of a policy without conditioning inputs
constexpr int VEC_OFF = 2, CAM_OFF = 74, POSE_OFF = 76;
constexpr int OUT = 10, NA = 9;           // per head: 9 logits + value
// Conditioning (flavor policies): the wire grows to 124 floats, [112..115] personality weights over the
// flavor heads (speed, safe, stunt, human), [116..123] style code one-hot. The net's vector input is
// then the 72 body-sense floats followed by these 12.
constexpr int NP = 4, NZ = 8, COND = NP + NZ, COND_OFF = WIRE;
constexpr int WIRE_COND = WIRE + COND;    // 124
enum Flavor { SPEED = 0, SAFE = 1, STUNT = 2, HUMAN = 3 };

// ------------------------------------------------------------------ rendering

inline float soft(double inside, double /*px*/ = PX) {
    double v = inside / PX + 0.5;
    return float(v < 0 ? 0 : (v > 1 ? 1 : v));
}

// Renders the CHW image for one wire. `img` gets IMG floats.
inline void render_view(const TrackData& td, const float* wire, float* img) {
    std::memset(img, 0, sizeof(float) * IMG);
    const double camx = wire[CAM_OFF], camy = wire[CAM_OFF + 1];
    // ch0: terrain, antialiased vertically per column.
    for (int c = 0; c < IW; ++c) {
        const double rx = VX0 + (c + 0.5) * PX;
        double gy, gs;
        int gi;
        td.ground_y_and_slope(camx + rx, gy, gs, gi);
        const double g = gy + GROUND_LIFT - camy;
        for (int r = 0; r < IH; ++r) {
            const double bottom = VY1 - (r + 1) * PX;
            double v = (g - bottom) / PX;
            img[r * IW + c] = float(v < 0 ? 0 : (v > 1 ? 1 : v));
        }
    }
    // ch1..3: the bike at t, t-4, t-8. Parts: 0 chassis, 1 front wheel, 2 rear wheel, 3/4 rider body, 5 head.
    static constexpr double RAD[6] = {4, 7, 7, 4, 4, 2};
    static constexpr int SEG[5][2] = {{0, 1}, {0, 2}, {3, 5}, {4, 5}, {3, 4}};
    constexpr double HW = 1.2;
    for (int f = 0; f < 3; ++f) {
        float* ch = img + (1 + f) * IH * IW;
        const float* p = wire + POSE_OFF + f * 12;
        auto box = [&](double x0, double x1, double y0, double y1, auto&& fn) {
            int c0 = std::max(0, int(std::floor((x0 - VX0) / PX))), c1 = std::min(IW - 1, int(std::floor((x1 - VX0) / PX)));
            int r0 = std::max(0, int(std::floor((VY1 - y1) / PX))), r1 = std::min(IH - 1, int(std::floor((VY1 - y0) / PX)));
            for (int r = r0; r <= r1; ++r)
                for (int c = c0; c <= c1; ++c) {
                    const double x = VX0 + (c + 0.5) * PX, y = VY1 - (r + 0.5) * PX;
                    float v = fn(x, y);
                    if (v > ch[r * IW + c]) ch[r * IW + c] = v;
                }
        };
        for (int i = 0; i < 6; ++i) {
            const double cx = p[i * 2], cy = p[i * 2 + 1], R = RAD[i], m = R + PX;
            box(cx - m, cx + m, cy - m, cy + m, [&](double x, double y) { return soft(R - std::hypot(x - cx, y - cy)); });
        }
        for (const auto& s : SEG) {
            const double ax = p[s[0] * 2], ay = p[s[0] * 2 + 1], bx = p[s[1] * 2], by = p[s[1] * 2 + 1];
            const double m = HW + PX;
            box(std::min(ax, bx) - m, std::max(ax, bx) + m, std::min(ay, by) - m, std::max(ay, by) + m, [&](double x, double y) {
                const double dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
                double t = L2 > 1e-9 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0.0;
                t = t < 0 ? 0 : (t > 1 ? 1 : t);
                return soft(HW - std::hypot(x - (ax + t * dx), y - (ay + t * dy)));
            });
        }
    }
}

// ------------------------------------------------------------------ weights

struct Conv {
    int k, s, p;
    int out(int n) const { return (n + 2 * p - k) / s + 1; }
    uint32_t code() const { return uint32_t(k * 100 + s * 10 + p); }
    static Conv from(uint32_t c) { return {int(c / 100), int(c / 10 % 10), int(c % 10)}; }
};

struct Arch {
    int c1 = 32, c2 = 64, c3 = 64, h1 = 256, h2 = 256;
    int vec = VEC;  // VEC, or VEC + COND for flavor policies
    int heads = 1;  // output heads, mixed by the personality weights
    int out() const { return heads * OUT; }
    bool conditioned() const { return vec > VEC; }
    Conv l[3] = {{4, 4, 0}, {2, 2, 0}, {2, 2, 0}};
    int cin(int i) const { return i == 0 ? IC : (i == 1 ? c1 : c2); }
    int cout(int i) const { return i == 0 ? c1 : (i == 1 ? c2 : c3); }
    int h(int i) const { return i == 0 ? IH : l[i - 1].out(h(i - 1)); } // input height of layer i (i = 3: output)
    int w(int i) const { return i == 0 ? IW : l[i - 1].out(w(i - 1)); }
    int kc(int i) const { return cin(i) * l[i].k * l[i].k; }
    int flat() const { return c3 * h(3) * w(3); }
    int fc_in() const { return flat() + vec; }
};

struct Weights {
    Arch a;
    // conv weights [Cout][Cin][K][K]; fc weights [in][out]
    std::vector<float> wc1, bc1, wc2, bc2, wc3, bc3, w1, b1, w2, b2, wo, bo;

    std::array<std::vector<float>*, 12> tensors() { return {&wc1, &bc1, &wc2, &bc2, &wc3, &bc3, &w1, &b1, &w2, &b2, &wo, &bo}; }
    std::array<const std::vector<float>*, 12> tensors() const { return {&wc1, &bc1, &wc2, &bc2, &wc3, &bc3, &w1, &b1, &w2, &b2, &wo, &bo}; }
    size_t params() const {
        size_t n = 0;
        for (auto* t : tensors()) n += t->size();
        return n;
    }

    void allocate(const Arch& arch) {
        a = arch;
        wc1.assign(size_t(a.c1) * a.kc(0), 0); bc1.assign(a.c1, 0);
        wc2.assign(size_t(a.c2) * a.kc(1), 0); bc2.assign(a.c2, 0);
        wc3.assign(size_t(a.c3) * a.kc(2), 0); bc3.assign(a.c3, 0);
        w1.assign(size_t(a.fc_in()) * a.h1, 0); b1.assign(a.h1, 0);
        w2.assign(size_t(a.h1) * a.h2, 0); b2.assign(a.h2, 0);
        wo.assign(size_t(a.h2) * a.out(), 0); bo.assign(a.out(), 0);
    }

    void init(const Arch& arch, uint32_t seed) {
        allocate(arch);
        uint32_t st = seed ? seed : 1;
        auto u = [&]() {
            st ^= st << 13; st ^= st >> 17; st ^= st << 5;
            return (st / 4294967296.0f) * 2.0f - 1.0f;
        };
        auto fill = [&](std::vector<float>& m, size_t fan_in, float gain) {
            const float s = gain * std::sqrt(3.0f / float(std::max<size_t>(1, fan_in)));
            for (float& v : m) v = u() * s;
        };
        fill(wc1, a.kc(0), 1.414f);
        fill(wc2, a.kc(1), 1.414f);
        fill(wc3, a.kc(2), 1.414f);
        fill(w1, a.fc_in(), 1.414f);
        fill(w2, a.h1, 1.414f);
        fill(wo, a.h2, 0.1f);
    }

    // `wide` tier headers (files whose wire is WIRE_COND) also carry the vector size and head count.
    void write(FILE* f, uint32_t fmt, bool wide) const {
        uint32_t th[10] = {uint32_t(a.c1), uint32_t(a.c2), uint32_t(a.c3), uint32_t(a.h1), uint32_t(a.h2), a.l[0].code(), a.l[1].code(), a.l[2].code(),
                           uint32_t(a.vec), uint32_t(a.heads)};
        std::fwrite(th, 4, wide ? 10 : 8, f);
        for (auto* t : tensors()) {
            if (fmt == FMT_F16) {
                std::vector<_Float16> h(t->begin(), t->end());
                std::fwrite(h.data(), 2, h.size(), f);
            } else {
                std::fwrite(t->data(), 4, t->size(), f);
            }
        }
    }

    bool read(FILE* f, uint32_t fmt, bool wide) {
        uint32_t th[10] = {0, 0, 0, 0, 0, 0, 0, 0, uint32_t(VEC), 1};
        if (std::fread(th, 4, wide ? 10 : 8, f) != (wide ? 10u : 8u)) return false;
        Arch arch;
        arch.c1 = int(th[0]); arch.c2 = int(th[1]); arch.c3 = int(th[2]); arch.h1 = int(th[3]); arch.h2 = int(th[4]);
        for (int i = 0; i < 3; ++i) arch.l[i] = Conv::from(th[5 + i]);
        arch.vec = int(th[8]);
        arch.heads = int(th[9]);
        allocate(arch);
        for (auto* t : tensors()) {
            if (fmt == FMT_F16) {
                std::vector<_Float16> h(t->size());
                if (std::fread(h.data(), 2, h.size(), f) != h.size()) return false;
                for (size_t i = 0; i < h.size(); ++i) (*t)[i] = float(h[i]);
            } else if (std::fread(t->data(), 4, t->size(), f) != t->size()) {
                return false;
            }
        }
        return true;
    }
};

inline bool is_vision_file(const std::string& path) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    uint32_t m = 0;
    bool ok = std::fread(&m, 4, 1, f) == 1 && m == MAGIC;
    std::fclose(f);
    return ok;
}

inline void save(const std::string& path, const std::vector<const Weights*>& tiers, uint32_t fmt = FMT_F32) {
    const std::string tmp = path + ".tmp";
    FILE* f = std::fopen(tmp.c_str(), "wb");
    if (!f) throw std::runtime_error("Cannot write " + tmp);
    // Plain and flavor tiers may share a file: the wire then carries the conditioning floats,
    // which plain tiers ignore.
    bool wide = false;
    for (auto* w : tiers) wide = wide || w->a.conditioned() || w->a.heads > 1;
    uint32_t hdr[9] = {MAGIC, fmt, IC, IH, IW, VEC, OUT, uint32_t(tiers.size()), uint32_t(wide ? WIRE_COND : WIRE)};
    std::fwrite(hdr, 4, 9, f);
    for (auto* w : tiers) w->write(f, fmt, wide);
    std::fclose(f);
    std::rename(tmp.c_str(), path.c_str());
}

inline std::vector<Weights> load(const std::string& path) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) throw std::runtime_error("Cannot open " + path);
    uint32_t hdr[9]{};
    if (std::fread(hdr, 4, 9, f) != 9 || hdr[0] != MAGIC || hdr[2] != IC || hdr[3] != IH || hdr[4] != IW || hdr[5] != VEC) {
        std::fclose(f);
        throw std::runtime_error("Not an ANEV vision policy: " + path);
    }
    std::vector<Weights> tiers(hdr[7]);
    for (auto& t : tiers)
        if (!t.read(f, hdr[1], hdr[8] >= uint32_t(WIRE_COND))) {
            std::fclose(f);
            throw std::runtime_error("Truncated " + path);
        }
    std::fclose(f);
    return tiers;
}

// ------------------------------------------------------------------ ANE inference (frozen weights)

// Packs constant tensors into one MILBlob v2 file (records 64-byte aligned, no trailing padding).
struct MilBlob {
    std::vector<std::vector<_Float16>> data;
    std::vector<size_t> meta;
    std::vector<unsigned char> bytes;
    size_t add(const std::vector<float>& v) {
        data.emplace_back(v.begin(), v.end());
        return data.size() - 1;
    }
    void build() {
        const size_t n = data.size();
        size_t pos = 64;
        std::vector<size_t> dpos;
        meta.clear();
        for (size_t i = 0; i < n; ++i) {
            meta.push_back(pos);
            pos += 64;
            dpos.push_back(pos);
            pos += (i + 1 < n) ? (data[i].size() * 2 + 63) / 64 * 64 : data[i].size() * 2;
        }
        bytes.assign(pos, 0);
        auto store = [&](size_t at, auto v) { std::memcpy(bytes.data() + at, &v, sizeof v); };
        store(0, uint32_t(n));
        store(4, uint32_t(2));
        for (size_t i = 0; i < n; ++i) {
            store(meta[i], uint32_t(0xdeadbeef));
            store(meta[i] + 4, uint32_t(1));
            store(meta[i] + 8, uint64_t(data[i].size() * 2));
            store(meta[i] + 16, uint64_t(dpos[i]));
            std::memcpy(bytes.data() + dpos[i], data[i].data(), data[i].size() * 2);
        }
    }
};

inline std::string unique_salt() {
    static std::atomic<uint64_t> counter{0};
    std::ostringstream os;
    os << std::hex << uint64_t(::getpid()) << "_" << counter.fetch_add(1) << "_"
       << uint64_t(std::chrono::steady_clock::now().time_since_epoch().count());
    return os.str();
}

// One compiled ANE model with the weights baked in as constants; batch B images per evaluation.
class AneNet {
public:
    AneNet(const Weights& w, size_t batch) : B_(batch), vecd_(size_t(w.a.vec)), outd_(size_t(w.a.out())) {
        const Arch& a = w.a;
        MilBlob blob;
        size_t iwc1 = blob.add(w.wc1), ibc1 = blob.add(w.bc1), iwc2 = blob.add(w.wc2), ibc2 = blob.add(w.bc2);
        size_t iwc3 = blob.add(w.wc3), ibc3 = blob.add(w.bc3), iw1 = blob.add(w.w1), ib1 = blob.add(w.b1);
        size_t iw2 = blob.add(w.w2), ib2 = blob.add(w.b2), iwo = blob.add(w.wo), ibo = blob.add(w.bo);
        blob.build();
        auto cst = [&](const std::string& name, const std::string& type, size_t idx) {
            return "  " + type + " " + name + " = const()[name=string(\"" + name + "\"),val=" + type +
                   "(BLOBFILE(path=string(\"@model_path/weights/w.bin\"),offset=uint64(" + std::to_string(blob.meta[idx]) + ")))];\n";
        };
        auto t4 = [](size_t a0, size_t a1, size_t a2, size_t a3) {
            return "tensor<fp16,[" + std::to_string(a0) + "," + std::to_string(a1) + "," + std::to_string(a2) + "," + std::to_string(a3) + "]>";
        };
        auto t1 = [](size_t n) { return "tensor<fp16,[" + std::to_string(n) + "]>"; };
        const size_t B = B_;
        const size_t H1 = a.h(1), W1 = a.w(1), H2 = a.h(2), W2 = a.w(2), H3 = a.h(3), W3 = a.w(3);
        const size_t F = size_t(a.flat()), FI = size_t(a.fc_in());
        std::ostringstream m;
        m << "program(1.3) {\nfunc main<ios18>(" << t4(1, B * IC, IH, IW) << " img, " << t4(1, 1, B, a.vec) << " vec) {\n"
          << cst("wc1", t4(a.c1, IC, a.l[0].k, a.l[0].k), iwc1) << cst("bc1", t1(a.c1), ibc1)
          << cst("wc2", t4(a.c2, a.c1, a.l[1].k, a.l[1].k), iwc2) << cst("bc2", t1(a.c2), ibc2)
          << cst("wc3", t4(a.c3, a.c2, a.l[2].k, a.l[2].k), iwc3) << cst("bc3", t1(a.c3), ibc3)
          << cst("w1", t4(1, 1, FI, a.h1), iw1) << cst("b1", t4(1, 1, 1, a.h1), ib1)
          << cst("w2", t4(1, 1, a.h1, a.h2), iw2) << cst("b2", t4(1, 1, 1, a.h2), ib2)
          << cst("wo", t4(1, 1, a.h2, a.out()), iwo) << cst("bo", t4(1, 1, 1, a.out()), ibo)
          << "  bool f = const()[name=string(\"f\"),val=bool(false)];\n"
          << "  fp16 alpha = const()[name=string(\"alpha\"),val=fp16(0.1)];\n"
          << "  tensor<int32,[2]> dl = const()[name=string(\"dl\"),val=tensor<int32,[2]>([1,1])];\n"
          << "  string pt = const()[name=string(\"pt\"),val=string(\"custom\")];\n"
          << conv_params(a)
          << "  int32 g = const()[name=string(\"g\"),val=int32(1)];\n"
          << "  tensor<int32,[4]> sx = const()[name=string(\"sx\"),val=tensor<int32,[4]>([" << B << "," << IC << "," << IH << "," << IW << "])];\n"
          << "  " << t4(B, IC, IH, IW) << " x0 = reshape(shape=sx,x=img)[name=string(\"x0\")];\n"
          << "  " << t4(B, a.c1, H1, W1) << " c1 = conv(x=x0,weight=wc1,bias=bc1,strides=st1,pad_type=pt,pad=pd1,dilations=dl,groups=g)[name=string(\"c1\")];\n"
          << "  " << t4(B, a.c1, H1, W1) << " a1 = leaky_relu(alpha=alpha,x=c1)[name=string(\"a1\")];\n"
          << "  " << t4(B, a.c2, H2, W2) << " c2 = conv(x=a1,weight=wc2,bias=bc2,strides=st2,pad_type=pt,pad=pd2,dilations=dl,groups=g)[name=string(\"c2\")];\n"
          << "  " << t4(B, a.c2, H2, W2) << " a2 = leaky_relu(alpha=alpha,x=c2)[name=string(\"a2\")];\n"
          << "  " << t4(B, a.c3, H3, W3) << " c3 = conv(x=a2,weight=wc3,bias=bc3,strides=st3,pad_type=pt,pad=pd3,dilations=dl,groups=g)[name=string(\"c3\")];\n"
          << "  " << t4(B, a.c3, H3, W3) << " a3 = leaky_relu(alpha=alpha,x=c3)[name=string(\"a3\")];\n"
          << "  tensor<int32,[4]> sf = const()[name=string(\"sf\"),val=tensor<int32,[4]>([1,1," << B << "," << F << "])];\n"
          << "  " << t4(1, 1, B, F) << " flat = reshape(shape=sf,x=a3)[name=string(\"flat\")];\n"
          << "  int32 ax = const()[name=string(\"ax\"),val=int32(3)];\n"
          << "  " << t4(1, 1, B, FI) << " fused = concat(axis=ax,interleave=f,values=(flat,vec))[name=string(\"fused_" << unique_salt() << "\")];\n"
          << "  " << t4(1, 1, B, a.h1) << " f1 = matmul(transpose_x=f,transpose_y=f,x=fused,y=w1)[name=string(\"f1\")];\n"
          << "  " << t4(1, 1, B, a.h1) << " f1b = add(x=f1,y=b1)[name=string(\"f1b\")];\n"
          << "  " << t4(1, 1, B, a.h1) << " h1 = leaky_relu(alpha=alpha,x=f1b)[name=string(\"h1\")];\n"
          << "  " << t4(1, 1, B, a.h2) << " f2 = matmul(transpose_x=f,transpose_y=f,x=h1,y=w2)[name=string(\"f2\")];\n"
          << "  " << t4(1, 1, B, a.h2) << " f2b = add(x=f2,y=b2)[name=string(\"f2b\")];\n"
          << "  " << t4(1, 1, B, a.h2) << " h2 = leaky_relu(alpha=alpha,x=f2b)[name=string(\"h2\")];\n"
          << "  " << t4(1, 1, B, a.out()) << " lo = matmul(transpose_x=f,transpose_y=f,x=h2,y=wo)[name=string(\"lo\")];\n"
          << "  " << t4(1, 1, B, a.out()) << " out = add(x=lo,y=bo)[name=string(\"out\")];\n"
          << "} -> (out); }";
        const std::string mil = m.str();
        ane_weight wt{"w.bin", blob.bytes.data(), blob.bytes.size()};
        ane_program p{mil.c_str(), mil.size(), &wt, 1};
        sess_ = std::make_unique<ane::session>(p);
        img_ = sess_->tensor_index(ANE_INPUT, "img");
        vec_ = sess_->tensor_index(ANE_INPUT, "vec");
        out_ = 0; // a raw MIL program's single output is bound at slot 0 (renamed "out@output")
        pad_img_.assign(B * IMG, 0);
        pad_vec_.assign(B * vecd_, 0);
        pad_out_.assign(B * outd_, 0);
    }

    size_t batch() const { return B_; }
    size_t vec() const { return vecd_; }
    size_t outs() const { return outd_; }

    static std::string conv_params(const Arch& a) {
        std::ostringstream os;
        for (int i = 0; i < 3; ++i) {
            const int s = a.l[i].s, p = a.l[i].p;
            os << "  tensor<int32,[2]> st" << i + 1 << " = const()[name=string(\"st" << i + 1 << "\"),val=tensor<int32,[2]>([" << s << "," << s << "])];\n"
               << "  tensor<int32,[4]> pd" << i + 1 << " = const()[name=string(\"pd" << i + 1 << "\"),val=tensor<int32,[4]>([" << p << "," << p << "," << p << "," << p << "])];\n";
        }
        return os.str();
    }

    // n <= batch rows: img fp16 [n][IMG], vec fp16 [n][vec] -> out fp16 [n][heads * OUT] (unmixed heads)
    void eval(const uint16_t* img, const uint16_t* vec, uint16_t* out, size_t n) {
        if (n == B_) {
            sess_->write_f16(img_, img, B_ * IMG);
            sess_->write_f16(vec_, vec, B_ * vecd_);
            sess_->evaluate();
            sess_->read_f16(out_, out, B_ * outd_);
            return;
        }
        std::memcpy(pad_img_.data(), img, n * IMG * 2);
        std::memcpy(pad_vec_.data(), vec, n * vecd_ * 2);
        sess_->write_f16(img_, pad_img_.data(), B_ * IMG);
        sess_->write_f16(vec_, pad_vec_.data(), B_ * vecd_);
        sess_->evaluate();
        sess_->read_f16(out_, pad_out_.data(), B_ * outd_);
        std::memcpy(out, pad_out_.data(), n * outd_ * 2);
    }

private:
    size_t B_, vecd_, outd_;
    std::unique_ptr<ane::session> sess_;
    size_t img_ = 0, vec_ = 0, out_ = 0;
    std::vector<uint16_t> pad_img_, pad_vec_, pad_out_;
};

// ------------------------------------------------------------------ CPU forward / backward (fp32, training)

using ParFor = std::function<void(size_t, const std::function<void(size_t, size_t)>&)>;

inline void serial_for(size_t n, const std::function<void(size_t, size_t)>& fn) { fn(0, n); }

struct Acts {
    size_t B = 0;
    // im2col matrices [rows][Cin*K*K] and post-activation outputs, HWC per sample
    std::vector<float> col1, a1, col2, a2, col3, a3, fused, h1, h2, out;
    // backward scratch, kept between calls to avoid re-allocating and zero-filling megabytes per chunk
    std::vector<float> dH2, dH1, dF, dA3, dcol, dA2, dA1;
};

inline void grow(std::vector<float>& v, size_t n) {
    if (v.size() < n) v.resize(n);
}

// im2col for conv `cv`. Input per sample: CHW if chw, else HWC. Columns ordered (ci, ky, kx).
inline void im2col(const float* in, size_t B, int Cin, int H, int W, const Conv& cv, bool chw, float* col, const ParFor& par) {
    const int K = cv.k, Ho = cv.out(H), Wo = cv.out(W), Kc = Cin * K * K;
    par(B, [&](size_t b0, size_t b1) {
        for (size_t b = b0; b < b1; ++b) {
            const float* src = in + b * size_t(Cin) * H * W;
            for (int oy = 0; oy < Ho; ++oy)
                for (int ox = 0; ox < Wo; ++ox) {
                    float* row = col + ((b * Ho + oy) * Wo + ox) * Kc;
                    for (int ci = 0; ci < Cin; ++ci)
                        for (int ky = 0; ky < K; ++ky) {
                            const int iy = oy * cv.s - cv.p + ky;
                            for (int kx = 0; kx < K; ++kx) {
                                const int ix = ox * cv.s - cv.p + kx;
                                float v = 0;
                                if (iy >= 0 && iy < H && ix >= 0 && ix < W)
                                    v = chw ? src[(size_t(ci) * H + iy) * W + ix] : src[(size_t(iy) * W + ix) * Cin + ci];
                                row[(ci * K + ky) * K + kx] = v;
                            }
                        }
                }
        }
    });
}

// Scatter-add of column gradients back to an HWC input gradient.
inline void col2im_hwc(const float* dcol, size_t B, int Cin, int H, int W, const Conv& cv, float* din, const ParFor& par) {
    const int K = cv.k, Ho = cv.out(H), Wo = cv.out(W), Kc = Cin * K * K;
    par(B, [&](size_t b0, size_t b1) {
        for (size_t b = b0; b < b1; ++b) {
            float* dst = din + b * size_t(Cin) * H * W;
            std::memset(dst, 0, sizeof(float) * size_t(Cin) * H * W);
            for (int oy = 0; oy < Ho; ++oy)
                for (int ox = 0; ox < Wo; ++ox) {
                    const float* row = dcol + ((b * Ho + oy) * Wo + ox) * Kc;
                    for (int ci = 0; ci < Cin; ++ci)
                        for (int ky = 0; ky < K; ++ky) {
                            const int iy = oy * cv.s - cv.p + ky;
                            if (iy < 0 || iy >= H) continue;
                            for (int kx = 0; kx < K; ++kx) {
                                const int ix = ox * cv.s - cv.p + kx;
                                if (ix < 0 || ix >= W) continue;
                                dst[(size_t(iy) * W + ix) * Cin + ci] += row[(ci * K + ky) * K + kx];
                            }
                        }
                }
        }
    });
}

inline void bias_leaky(float* x, const float* b, size_t rows, size_t cols, const ParFor& par) {
    par(rows, [&](size_t r0, size_t r1) {
        for (size_t r = r0; r < r1; ++r) {
            float* row = x + r * cols;
            for (size_t c = 0; c < cols; ++c) {
                float v = row[c] + b[c];
                row[c] = v >= 0 ? v : 0.1f * v;
            }
        }
    });
}

inline void gemm(bool ta, bool tb, size_t M, size_t N, size_t Kd, const float* A, const float* Bm, float* C, float beta) {
    cblas_sgemm(CblasRowMajor, ta ? CblasTrans : CblasNoTrans, tb ? CblasTrans : CblasNoTrans, int(M), int(N), int(Kd), 1.0f, A,
                int(ta ? M : Kd), Bm, int(tb ? Kd : N), beta, C, int(N));
}

// img: [B][IMG] CHW, vec: [B][a.vec]
inline void forward(const Weights& w, const float* img, const float* vec, size_t B, Acts& a, const ParFor& par) {
    const Arch& A = w.a;
    a.B = B;
    const size_t r1 = B * A.h(1) * A.w(1), r2 = B * A.h(2) * A.w(2), r3 = B * A.h(3) * A.w(3);
    a.col1.resize(r1 * A.kc(0));
    im2col(img, B, IC, IH, IW, A.l[0], true, a.col1.data(), par);
    a.a1.resize(r1 * A.c1);
    gemm(false, true, r1, A.c1, A.kc(0), a.col1.data(), w.wc1.data(), a.a1.data(), 0);
    bias_leaky(a.a1.data(), w.bc1.data(), r1, A.c1, par);
    a.col2.resize(r2 * A.kc(1));
    im2col(a.a1.data(), B, A.c1, A.h(1), A.w(1), A.l[1], false, a.col2.data(), par);
    a.a2.resize(r2 * A.c2);
    gemm(false, true, r2, A.c2, A.kc(1), a.col2.data(), w.wc2.data(), a.a2.data(), 0);
    bias_leaky(a.a2.data(), w.bc2.data(), r2, A.c2, par);
    a.col3.resize(r3 * A.kc(2));
    im2col(a.a2.data(), B, A.c2, A.h(2), A.w(2), A.l[2], false, a.col3.data(), par);
    a.a3.resize(r3 * A.c3);
    gemm(false, true, r3, A.c3, A.kc(2), a.col3.data(), w.wc3.data(), a.a3.data(), 0);
    bias_leaky(a.a3.data(), w.bc3.data(), r3, A.c3, par);
    // flatten in (C, H, W) order, then the vector
    const size_t FI = A.fc_in(), HW3 = size_t(A.h(3)) * A.w(3);
    a.fused.resize(B * FI);
    par(B, [&](size_t b0, size_t b1) {
        for (size_t b = b0; b < b1; ++b) {
            float* dst = a.fused.data() + b * FI;
            const float* src = a.a3.data() + b * HW3 * A.c3;
            for (size_t p = 0; p < HW3; ++p)
                for (int c = 0; c < A.c3; ++c) dst[size_t(c) * HW3 + p] = src[p * A.c3 + c];
            std::memcpy(dst + A.flat(), vec + b * A.vec, A.vec * sizeof(float));
        }
    });
    a.h1.resize(B * A.h1);
    gemm(false, false, B, A.h1, FI, a.fused.data(), w.w1.data(), a.h1.data(), 0);
    bias_leaky(a.h1.data(), w.b1.data(), B, A.h1, par);
    a.h2.resize(B * A.h2);
    gemm(false, false, B, A.h2, A.h1, a.h1.data(), w.w2.data(), a.h2.data(), 0);
    bias_leaky(a.h2.data(), w.b2.data(), B, A.h2, par);
    a.out.resize(B * A.out());
    gemm(false, false, B, A.out(), A.h2, a.h2.data(), w.wo.data(), a.out.data(), 0);
    for (size_t b = 0; b < B; ++b)
        for (int j = 0; j < A.out(); ++j) a.out[b * A.out() + j] += w.bo[j];
}

inline void col_sums(float* g, const float* d, size_t rows, size_t cols) {
    static thread_local std::vector<float> ones;
    if (ones.size() < rows) ones.assign(rows, 1.0f);
    cblas_sgemv(CblasRowMajor, CblasTrans, int(rows), int(cols), 1.0f, d, int(cols), ones.data(), 1, 1.0f, g, 1);
}

inline void leaky_grad(float* d, const float* act, size_t rows, size_t cols, const ParFor& par) {
    par(rows, [&](size_t r0, size_t r1) {
        for (size_t i = r0 * cols; i < r1 * cols; ++i)
            if (act[i] < 0) d[i] *= 0.1f;
    });
}

// Accumulates parameter gradients of dL/dout into g.
inline void backward(const Weights& w, Acts& a, const float* dOut, Weights& g, const ParFor& par) {
    const Arch& A = w.a;
    const size_t B = a.B, FI = A.fc_in(), HW3 = size_t(A.h(3)) * A.w(3);
    const size_t r1 = B * A.h(1) * A.w(1), r2 = B * A.h(2) * A.w(2), r3 = B * HW3;
    gemm(true, false, A.h2, A.out(), B, a.h2.data(), dOut, g.wo.data(), 1);
    col_sums(g.bo.data(), dOut, B, A.out());
    grow(a.dH2, B * A.h2);
    float* dH2 = a.dH2.data();
    gemm(false, true, B, A.h2, A.out(), dOut, w.wo.data(), dH2, 0);
    leaky_grad(dH2, a.h2.data(), B, A.h2, par);
    gemm(true, false, A.h1, A.h2, B, a.h1.data(), dH2, g.w2.data(), 1);
    col_sums(g.b2.data(), dH2, B, A.h2);
    grow(a.dH1, B * A.h1);
    float* dH1 = a.dH1.data();
    gemm(false, true, B, A.h1, A.h2, dH2, w.w2.data(), dH1, 0);
    leaky_grad(dH1, a.h1.data(), B, A.h1, par);
    gemm(true, false, FI, A.h1, B, a.fused.data(), dH1, g.w1.data(), 1);
    col_sums(g.b1.data(), dH1, B, A.h1);
    grow(a.dF, B * FI);
    float* dF = a.dF.data();
    gemm(false, true, B, FI, A.h1, dH1, w.w1.data(), dF, 0);
    // un-flatten to HWC
    grow(a.dA3, r3 * A.c3);
    float* dA3 = a.dA3.data();
    par(B, [&](size_t b0, size_t b1) {
        for (size_t b = b0; b < b1; ++b)
            for (size_t p = 0; p < HW3; ++p)
                for (int c = 0; c < A.c3; ++c) dA3[(b * HW3 + p) * A.c3 + c] = dF[b * FI + size_t(c) * HW3 + p];
    });
    leaky_grad(dA3, a.a3.data(), r3, A.c3, par);
    const size_t k3 = A.kc(2), k2 = A.kc(1), k1 = A.kc(0);
    gemm(true, false, A.c3, k3, r3, dA3, a.col3.data(), g.wc3.data(), 1);
    col_sums(g.bc3.data(), dA3, r3, A.c3);
    grow(a.dcol, std::max(r3 * k3, r2 * k2));
    float* dcol = a.dcol.data();
    gemm(false, false, r3, k3, A.c3, dA3, w.wc3.data(), dcol, 0);
    grow(a.dA2, r2 * A.c2);
    float* dA2 = a.dA2.data();
    col2im_hwc(dcol, B, A.c2, A.h(2), A.w(2), A.l[2], dA2, par);
    leaky_grad(dA2, a.a2.data(), r2, A.c2, par);
    gemm(true, false, A.c2, k2, r2, dA2, a.col2.data(), g.wc2.data(), 1);
    col_sums(g.bc2.data(), dA2, r2, A.c2);
    gemm(false, false, r2, k2, A.c2, dA2, w.wc2.data(), dcol, 0);
    grow(a.dA1, r1 * A.c1);
    float* dA1 = a.dA1.data();
    col2im_hwc(dcol, B, A.c1, A.h(1), A.w(1), A.l[1], dA1, par);
    leaky_grad(dA1, a.a1.data(), r1, A.c1, par);
    gemm(true, false, A.c1, k1, r1, dA1, a.col1.data(), g.wc1.data(), 1);
    col_sums(g.bc1.data(), dA1, r1, A.c1);
}

// ------------------------------------------------------------------ flavor conditioning

// The net's vector input for a wire: body-sense floats, then (conditioned nets) personality + style.
inline void vec_from_wire(const float* wire, int vec, float* out) {
    for (int i = 0; i < VEC; ++i) out[i] = wire[VEC_OFF + i];
    for (int i = VEC; i < vec; ++i) out[i] = wire[COND_OFF + (i - VEC)];
}

// Blends the heads' outputs (9 logits + value each) with the personality weights into one OUT row.
inline void mix_heads(const float* heads_out, int heads, const float* personality, float* out10) {
    if (heads == 1) {
        for (int j = 0; j < OUT; ++j) out10[j] = heads_out[j];
        return;
    }
    float wsum = 0;
    for (int k = 0; k < heads; ++k) wsum += std::max(0.0f, personality[k]);
    for (int j = 0; j < OUT; ++j) out10[j] = 0;
    for (int k = 0; k < heads; ++k) {
        const float wk = wsum > 0 ? std::max(0.0f, personality[k]) / wsum : 1.0f / float(heads);
        for (int j = 0; j < OUT; ++j) out10[j] += wk * heads_out[k * OUT + j];
    }
}

// Function-preserving growth (net2net): copies `src` into a larger arch; new inputs and units get
// zero outgoing weights and every new head starts as a copy of the old head, so the grown net
// computes exactly what `src` did until training moves the new weights.
inline Weights grow(const Weights& src, const Arch& to, uint32_t seed) {
    const Arch& a = src.a;
    if (to.c1 != a.c1 || to.c2 != a.c2 || to.c3 != a.c3 || to.h1 < a.h1 || to.h2 < a.h2 || to.vec < a.vec || a.heads != 1)
        throw std::runtime_error("grow: convs must match; fc sizes, vec and heads may only grow from a 1-head net");
    for (int i = 0; i < 3; ++i)
        if (to.l[i].code() != a.l[i].code()) throw std::runtime_error("grow: conv kernels differ");
    Weights w;
    w.init(to, seed);
    w.wc1 = src.wc1; w.bc1 = src.bc1; w.wc2 = src.wc2; w.bc2 = src.bc2; w.wc3 = src.wc3; w.bc3 = src.bc3;
    const int F = a.flat();
    // w1 [fc_in][h1]: old rows (flat + old vec) copied into the left block; new input rows 0; new
    // units keep their random incoming weights.
    for (int r = 0; r < to.fc_in(); ++r)
        for (int c = 0; c < to.h1; ++c) {
            const bool old_row = r < F + a.vec;
            if (old_row && c < a.h1) w.w1[size_t(r) * to.h1 + c] = src.w1[size_t(r) * a.h1 + c];
            else if (!old_row) w.w1[size_t(r) * to.h1 + c] = 0;
        }
    for (int c = 0; c < to.h1; ++c) w.b1[c] = c < a.h1 ? src.b1[c] : 0;
    // w2 [h1][h2]: rows of new h1 units are 0 (they do not reach h2 yet)
    for (int r = 0; r < to.h1; ++r)
        for (int c = 0; c < to.h2; ++c) {
            if (r < a.h1 && c < a.h2) w.w2[size_t(r) * to.h2 + c] = src.w2[size_t(r) * a.h2 + c];
            else if (r >= a.h1) w.w2[size_t(r) * to.h2 + c] = 0;
        }
    for (int c = 0; c < to.h2; ++c) w.b2[c] = c < a.h2 ? src.b2[c] : 0;
    // heads: each a copy of the old head; rows of new h2 units 0
    for (int r = 0; r < to.h2; ++r)
        for (int k = 0; k < to.heads; ++k)
            for (int j = 0; j < OUT; ++j) w.wo[size_t(r) * to.out() + k * OUT + j] = r < a.h2 ? src.wo[size_t(r) * OUT + j] : 0;
    for (int k = 0; k < to.heads; ++k)
        for (int j = 0; j < OUT; ++j) w.bo[k * OUT + j] = src.bo[j];
    return w;
}

} // namespace vision
} // namespace gd
