// ANE-native inference and training worker for Gravity Defied neural bots.
// Modes:
//   --probe
//   --serve <weights.bin>
//   --train <h1> <h2_or_0> <out_dim> <batch_rollout> <batch_train>
//   --obs-trace <pack.mrg> <level> <track> <league> <steps> <seed>   (C++/TS observation parity test)
//   --wire-trace <pack.mrg> <level> <track> <league> <steps> <seed>  (same, for the V4 vision wire)
//   --stunt-trace <pack.mrg> <level> <track> <league> <steps> <seed> (same, stunt points per tick)
#include "ane_policy_session.hpp"
#include "gd_physics.hpp"
#include "gd_vision.hpp"
#include <ane/ane.hpp>
#include <Accelerate/Accelerate.h>
#include <algorithm>
#include <cmath>
#include <csignal>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <random>
#include <stdexcept>
#include <string>
#include <unistd.h>
#include <vector>

namespace {

constexpr uint32_t ANEB_MAGIC = 0x42454E41u; // "ANEB"
constexpr uint32_t ANE2_MAGIC = 0x32454E41u; // "ANE2"
constexpr uint32_t READY_MAGIC = 0x52454459u; // "REDY"
constexpr uint32_t ANEB_VERSION = 1;
constexpr uint32_t OBS_DIM = 64;
constexpr uint32_t ACT_DIM = 9;
constexpr uint32_t OUT_STRIDE = 10; // 9 logits + 1 optional value
constexpr uint32_t MAX_SERVE_BATCH = 8;
constexpr uint32_t MIXED_TIERS = 0xFFFFFFFEu; // request header: per-row tier ids follow

bool read_exact(int fd, void* dst, size_t bytes) {
    auto* p = static_cast<uint8_t*>(dst);
    size_t got = 0;
    while (got < bytes) {
        ssize_t n = ::read(fd, p + got, bytes - got);
        if (n <= 0) return false;
        got += static_cast<size_t>(n);
    }
    return true;
}

bool write_exact(int fd, const void* src, size_t bytes) {
    const auto* p = static_cast<const uint8_t*>(src);
    size_t sent = 0;
    while (sent < bytes) {
        ssize_t n = ::write(fd, p + sent, bytes - sent);
        if (n <= 0) return false;
        sent += static_cast<size_t>(n);
    }
    return true;
}

struct MlpWeights {
    uint32_t h1 = 0;
    uint32_t h2 = 0; // 0 => single hidden layer
    uint32_t out_dim = 9;
    std::vector<float> w1, b1;
    std::vector<float> w2, b2;
    std::vector<float> wo, bo;

    size_t last_hidden() const { return h2 > 0 ? h2 : h1; }

    void resize_zero() {
        w1.assign(OBS_DIM * h1, 0.0f);
        b1.assign(h1, 0.0f);
        if (h2 > 0) {
            w2.assign(h1 * h2, 0.0f);
            b2.assign(h2, 0.0f);
        } else {
            w2.clear();
            b2.clear();
        }
        wo.assign(last_hidden() * out_dim, 0.0f);
        bo.assign(out_dim, 0.0f);
    }

    size_t param_count() const {
        return w1.size() + b1.size() + w2.size() + b2.size() + wo.size() + bo.size();
    }

    void init_he(uint32_t seed) {
        resize_zero();
        std::mt19937 rng(seed);
        auto fill_he = [&](std::vector<float>& w, size_t fan_in, float gain) {
            std::normal_distribution<float> dist(0.0f, gain / std::sqrt(static_cast<float>(fan_in)));
            for (auto& v : w) v = dist(rng);
        };
        fill_he(w1, OBS_DIM, std::sqrt(2.0f));
        if (h2 > 0) fill_he(w2, h1, std::sqrt(2.0f));
        fill_he(wo, last_hidden(), 0.25f); // small initial logits for smooth exploration
    }

    void pack_flat(std::vector<float>& out) const {
        out.clear();
        out.reserve(param_count());
        auto app = [&](const std::vector<float>& v) { out.insert(out.end(), v.begin(), v.end()); };
        app(w1); app(b1);
        if (h2 > 0) { app(w2); app(b2); }
        app(wo); app(bo);
    }

    void unpack_flat(const float* src) {
        auto take = [&](std::vector<float>& v) {
            std::memcpy(v.data(), src, v.size() * sizeof(float));
            src += v.size();
        };
        take(w1); take(b1);
        if (h2 > 0) { take(w2); take(b2); }
        take(wo); take(bo);
    }
};

std::vector<MlpWeights> load_aneb_file(const char* path) {
    FILE* f = std::fopen(path, "rb");
    if (!f) throw std::runtime_error(std::string("Cannot open weights file: ") + path);
    auto close_f = [&]() { std::fclose(f); };
    uint32_t hdr[5]{};
    if (std::fread(hdr, sizeof(uint32_t), 5, f) != 5) {
        close_f();
        throw std::runtime_error("Truncated ANEB header");
    }
    if (hdr[0] != ANEB_MAGIC || hdr[1] != ANEB_VERSION || hdr[2] != OBS_DIM || hdr[3] != ACT_DIM || hdr[4] == 0 || hdr[4] > 16) {
        close_f();
        throw std::runtime_error("Invalid ANEB header");
    }
    std::vector<MlpWeights> tiers(hdr[4]);
    for (auto& t : tiers) {
        uint32_t dims[3]{};
        if (std::fread(dims, sizeof(uint32_t), 3, f) != 3) {
            close_f();
            throw std::runtime_error("Truncated tier header");
        }
        t.h1 = dims[0];
        t.h2 = dims[1];
        t.out_dim = dims[2];
        if (t.h1 == 0 || (t.out_dim != 9 && t.out_dim != 10)) {
            close_f();
            throw std::runtime_error("Invalid tier dimensions");
        }
        t.resize_zero();
        auto rd = [&](std::vector<float>& v) {
            if (!v.empty() && std::fread(v.data(), sizeof(float), v.size(), f) != v.size()) {
                close_f();
                throw std::runtime_error("Truncated tier weights");
            }
        };
        rd(t.w1); rd(t.b1);
        if (t.h2 > 0) { rd(t.w2); rd(t.b2); }
        rd(t.wo); rd(t.bo);
    }
    close_f();
    return tiers;
}

std::string json_escape(const char* s) {
    std::string out;
    for (; *s; ++s) {
        if (*s == '"' || *s == '\\') out.push_back('\\');
        if (static_cast<unsigned char>(*s) >= 0x20) out.push_back(*s);
    }
    return out;
}

int cmd_probe() {
    ane_device dev{};
    ane_error err{};
    if (ane_probe(&dev, &err) != ANE_OK) {
        std::printf("{\"available\":false,\"reason\":\"%s\"}\n", json_escape(err.message).c_str());
        return 0;
    }
    ane_topology topo{};
    ane_probe_topology(&topo, nullptr);
    // Verify we can actually compile and evaluate a tiny graph on this OS/hardware.
    try {
        ane::graph g;
        auto x = g.input("x", {1, 8, OBS_DIM});
        std::vector<float> w(OBS_DIM * 16, 0.01f), b(16, 0.0f);
        auto y = g.relu(g.add(g.matmul(x, g.constant({1, OBS_DIM, 16}, w)), g.constant({1, 1, 16}, b)));
        g.output("y", y);
        auto s = g.open();
        std::vector<float> xv(8 * OBS_DIM, 0.1f), yv(8 * 16, 0.0f);
        s.write(0, xv.data(), xv.size());
        s.evaluate();
        s.read(0, yv.data(), yv.size());
    } catch (const std::exception& e) {
        std::printf("{\"available\":false,\"reason\":\"%s\"}\n", json_escape(e.what()).c_str());
        return 0;
    }
    std::printf("{\"available\":true,\"cores\":%u,\"engines\":%u,\"arch\":\"%s\"}\n",
                dev.cores, topo.engines, json_escape(topo.architecture).c_str());
    return 0;
}

ane::session build_const_session(const MlpWeights& w, size_t batch) {
    ane::graph g;
    auto cur = g.input("obs", {1, batch, OBS_DIM});
    cur = g.relu(g.add(g.matmul(cur, g.constant({1, OBS_DIM, w.h1}, w.w1)), g.constant({1, 1, w.h1}, w.b1)));
    if (w.h2 > 0) {
        cur = g.relu(g.add(g.matmul(cur, g.constant({1, w.h1, w.h2}, w.w2)), g.constant({1, 1, w.h2}, w.b2)));
    }
    auto out = g.add(g.matmul(cur, g.constant({1, w.last_hidden(), w.out_dim}, w.wo)), g.constant({1, 1, w.out_dim}, w.bo));
    g.output("out", out);
    return g.open();
}

int cmd_serve_v2(const char* weights_path) {
    FILE* f = std::fopen(weights_path, "rb");
    if (!f) throw std::runtime_error(std::string("Cannot open v2 weights: ") + weights_path);
    uint32_t hdr[9]{};
    if (std::fread(hdr, 4, 9, f) != 9 || hdr[0] != ANE2_MAGIC) {
        std::fclose(f);
        throw std::runtime_error("Invalid ANE2 header");
    }
    const size_t num_tiers = hdr[8];
    const size_t patch_elems = size_t(hdr[2]) * size_t(hdr[3]);
    const size_t bike_elems = size_t(hdr[6]);
    const size_t in_stride = patch_elems + bike_elems;

    std::vector<std::unique_ptr<gd::AnePolicySession>> sessions;
    std::vector<uint32_t> out_dims;
    sessions.reserve(num_tiers);
    for (size_t t = 0; t < num_tiers; ++t) {
        uint32_t th[4]{};
        if (std::fread(th, 4, 4, f) != 4) { std::fclose(f); throw std::runtime_error("Truncated ANE2 tier"); }
        gd::PolicySpec s;
        s.kind = gd::NetworkKind::Conv1dTerrain;
        s.batch = MAX_SERVE_BATCH;
        s.conv_windows = hdr[2];
        s.conv_in_ch = hdr[3];
        s.conv_out_ch = th[0];
        s.pool_stride = hdr[5];
        s.bike_dim = hdr[6];
        s.h1 = th[1];
        s.h2 = th[2];
        s.out_dim = th[3];
        gd::PolicyWeights w;
        w.allocate_and_init(s, 1);
        // Header version 4 stores the payload as fp16 (what the ANE computes with); others as fp32.
        auto rd = [&](std::vector<float>& v) {
            bool ok = true;
            if (hdr[1] == 4) {
                std::vector<_Float16> h(v.size());
                ok = h.empty() || std::fread(h.data(), 2, h.size(), f) == h.size();
                for (size_t i = 0; i < h.size(); ++i) v[i] = float(h[i]);
            } else {
                ok = v.empty() || std::fread(v.data(), 4, v.size(), f) == v.size();
            }
            if (!ok) {
                std::fclose(f);
                throw std::runtime_error("Truncated ANE2 weights");
            }
        };
        rd(w.w_conv); rd(w.b_conv);
        rd(w.w1); rd(w.b1);
        if (s.h2 > 0) { rd(w.w2); rd(w.b2); }
        rd(w.wo); rd(w.bo);
        w.sync_f16();
        sessions.push_back(std::make_unique<gd::AnePolicySession>(s, &w));
        out_dims.push_back(th[3]);
    }
    std::fclose(f);

    const uint32_t ready[2] = {READY_MAGIC, static_cast<uint32_t>(num_tiers)};
    if (!write_exact(STDOUT_FILENO, ready, sizeof(ready))) return 1;

    std::vector<float> in_f32(MAX_SERVE_BATCH * in_stride, 0.0f);
    std::vector<uint16_t> patch_f16(MAX_SERVE_BATCH * patch_elems, 0);
    std::vector<uint16_t> bike_f16(MAX_SERVE_BATCH * bike_elems, 0);
    std::vector<uint16_t> out_f16(MAX_SERVE_BATCH * OUT_STRIDE, 0);
    std::vector<float> reply(MAX_SERVE_BATCH * OUT_STRIDE, 0.0f);

    // Requests: [tier, batch] + batch observations, or [MIXED_TIERS, batch] + batch tier ids +
    // batch observations (one round trip for every bot in a tick; rows are grouped by tier here).
    std::vector<uint32_t> row_tier(MAX_SERVE_BATCH);
    std::vector<float> mixed_in(MAX_SERVE_BATCH * in_stride);
    std::vector<float> mixed_reply(MAX_SERVE_BATCH * OUT_STRIDE);
    while (true) {
        uint32_t hdr_req[2]{};
        if (!read_exact(STDIN_FILENO, hdr_req, sizeof(hdr_req))) break;
        const uint32_t tier = hdr_req[0];
        const uint32_t batch = hdr_req[1];
        if (tier == 0xFFFFFFFFu) break;
        if (tier == MIXED_TIERS) {
            if (batch == 0 || batch > MAX_SERVE_BATCH) return 2;
            if (!read_exact(STDIN_FILENO, row_tier.data(), batch * sizeof(uint32_t))) break;
            if (!read_exact(STDIN_FILENO, mixed_in.data(), static_cast<size_t>(batch) * in_stride * sizeof(float))) break;
            for (uint32_t b = 0; b < batch; ++b)
                if (row_tier[b] >= sessions.size()) return 2;
            for (size_t t = 0; t < sessions.size(); ++t) {
                uint32_t n = 0;
                uint32_t rows[MAX_SERVE_BATCH];
                for (uint32_t b = 0; b < batch; ++b)
                    if (row_tier[b] == t) rows[n++] = b;
                if (n == 0) continue;
                for (uint32_t k = 0; k < n; ++k) {
                    const float* src = mixed_in.data() + size_t(rows[k]) * in_stride;
                    for (size_t e = 0; e < patch_elems; ++e) {
                        _Float16 h = static_cast<_Float16>(src[e]);
                        std::memcpy(&patch_f16[k * patch_elems + e], &h, 2);
                    }
                    for (size_t e = 0; e < bike_elems; ++e) {
                        _Float16 h = static_cast<_Float16>(src[patch_elems + e]);
                        std::memcpy(&bike_f16[k * bike_elems + e], &h, 2);
                    }
                }
                sessions[t]->eval_conv_f16(patch_f16.data(), bike_f16.data(), out_f16.data(), n);
                const uint32_t od = out_dims[t];
                for (uint32_t k = 0; k < n; ++k) {
                    float* dst = mixed_reply.data() + size_t(rows[k]) * OUT_STRIDE;
                    std::fill(dst, dst + OUT_STRIDE, 0.0f);
                    for (uint32_t j = 0; j < od && j < OUT_STRIDE; ++j) {
                        _Float16 h;
                        std::memcpy(&h, &out_f16[k * od + j], 2);
                        dst[j] = static_cast<float>(h);
                    }
                }
            }
            if (!write_exact(STDOUT_FILENO, mixed_reply.data(), static_cast<size_t>(batch) * OUT_STRIDE * sizeof(float))) break;
            continue;
        }
        if (tier >= sessions.size() || batch == 0 || batch > MAX_SERVE_BATCH) return 2;
        if (!read_exact(STDIN_FILENO, in_f32.data(), static_cast<size_t>(batch) * in_stride * sizeof(float))) break;

        for (uint32_t b = 0; b < batch; ++b) {
            const float* src = in_f32.data() + b * in_stride;
            for (size_t k = 0; k < patch_elems; ++k) {
                _Float16 h = static_cast<_Float16>(src[k]);
                std::memcpy(&patch_f16[b * patch_elems + k], &h, 2);
            }
            for (size_t k = 0; k < bike_elems; ++k) {
                _Float16 h = static_cast<_Float16>(src[patch_elems + k]);
                std::memcpy(&bike_f16[b * bike_elems + k], &h, 2);
            }
        }
        sessions[tier]->eval_conv_f16(patch_f16.data(), bike_f16.data(), out_f16.data(), batch);
        const uint32_t od = out_dims[tier];
        std::fill(reply.begin(), reply.begin() + static_cast<size_t>(batch) * OUT_STRIDE, 0.0f);
        for (uint32_t b = 0; b < batch; ++b) {
            for (uint32_t j = 0; j < od && j < OUT_STRIDE; ++j) {
                _Float16 h;
                std::memcpy(&h, &out_f16[b * od + j], 2);
                reply[b * OUT_STRIDE + j] = static_cast<float>(h);
            }
        }
        if (!write_exact(STDOUT_FILENO, reply.data(), static_cast<size_t>(batch) * OUT_STRIDE * sizeof(float))) break;
    }
    return 0;
}

// Vision policies (`ANEV`): rows are 112-float wires; the worker draws each bot's image itself from
// the track the server registered in that row's slot, then runs the conv net on the ANE.
//   [SET_TRACK, slot, n] + n x (int32 x, int32 y) level points   registers a track (no reply)
//   [tier, batch] / [MIXED_TIERS, batch] + tier ids, then batch wires   as for ANE2
int cmd_serve_vision(const char* weights_path) {
    namespace V = gd::vision;
    constexpr uint32_t SET_TRACK = 0xFFFFFFFDu;
    constexpr uint32_t MAX_SLOTS = 64;
    auto tiers = V::load(weights_path);
    std::vector<std::unique_ptr<V::AneNet>> nets;
    for (const auto& t : tiers) nets.push_back(std::make_unique<V::AneNet>(t, MAX_SERVE_BATCH));
    // Flavor policies read the 124-float wire (personality + style appended) and mix their heads by
    // each row's personality; plain ones read 112 floats.
    bool cond = false;
    for (const auto& t : tiers) cond = cond || t.a.conditioned() || t.a.heads > 1;
    const size_t WL = cond ? size_t(V::WIRE_COND) : size_t(V::WIRE);
    size_t max_vec = 0, max_out = 0;
    for (const auto& t : tiers) {
        max_vec = std::max(max_vec, size_t(t.a.vec));
        max_out = std::max(max_out, size_t(t.a.out()));
    }
    std::vector<gd::TrackData> tracks(MAX_SLOTS);
    const uint32_t ready[2] = {READY_MAGIC, static_cast<uint32_t>(nets.size())};
    if (!write_exact(STDOUT_FILENO, ready, sizeof(ready))) return 1;

    std::vector<uint32_t> row_tier(MAX_SERVE_BATCH);
    std::vector<float> wires(MAX_SERVE_BATCH * V::WIRE_COND, 0.0f), img(V::IMG), vecf(V::VEC + V::COND), heads(max_out),
        reply(MAX_SERVE_BATCH * OUT_STRIDE);
    std::vector<uint16_t> img16(MAX_SERVE_BATCH * V::IMG), vec16(MAX_SERVE_BATCH * max_vec), out16(MAX_SERVE_BATCH * max_out);
    while (true) {
        uint32_t hdr[2]{};
        if (!read_exact(STDIN_FILENO, hdr, sizeof(hdr))) break;
        if (hdr[0] == 0xFFFFFFFFu) break;
        if (hdr[0] == SET_TRACK) {
            uint32_t n = 0;
            if (hdr[1] >= MAX_SLOTS || !read_exact(STDIN_FILENO, &n, 4) || n < 2 || n > 1000000) return 2;
            std::vector<int32_t> pts(size_t(n) * 2);
            if (!read_exact(STDIN_FILENO, pts.data(), pts.size() * 4)) break;
            gd::TrackData td;
            td.points.resize(n);
            for (uint32_t i = 0; i < n; ++i) td.points[i] = {pts[i * 2], pts[i * 2 + 1]};
            tracks[hdr[1]] = std::move(td);
            continue;
        }
        const uint32_t batch = hdr[1];
        if (batch == 0 || batch > MAX_SERVE_BATCH) return 2;
        if (hdr[0] == MIXED_TIERS) {
            if (!read_exact(STDIN_FILENO, row_tier.data(), batch * 4)) break;
        } else {
            std::fill(row_tier.begin(), row_tier.begin() + batch, hdr[0]);
        }
        if (!read_exact(STDIN_FILENO, wires.data(), size_t(batch) * WL * 4)) break;
        for (uint32_t b = 0; b < batch; ++b) {
            const uint32_t slot = uint32_t(wires[b * WL]);
            if (row_tier[b] >= nets.size() || slot >= MAX_SLOTS || tracks[slot].points.size() < 2) return 2;
        }
        std::fill(reply.begin(), reply.end(), 0.0f);
        for (uint32_t t = 0; t < nets.size(); ++t) {
            uint32_t n = 0, rows[MAX_SERVE_BATCH];
            for (uint32_t b = 0; b < batch; ++b)
                if (row_tier[b] == t) rows[n++] = b;
            if (n == 0) continue;
            const V::Arch& a = tiers[t].a;
            for (uint32_t k = 0; k < n; ++k) {
                const float* wire = wires.data() + size_t(rows[k]) * WL;
                V::render_view(tracks[uint32_t(wire[0])], wire, img.data());
                for (int i = 0; i < V::IMG; ++i) {
                    _Float16 h = _Float16(img[i]);
                    std::memcpy(&img16[k * V::IMG + i], &h, 2);
                }
                V::vec_from_wire(wire, a.vec, vecf.data());
                for (int i = 0; i < a.vec; ++i) {
                    _Float16 h = _Float16(vecf[i]);
                    std::memcpy(&vec16[k * size_t(a.vec) + i], &h, 2);
                }
            }
            nets[t]->eval(img16.data(), vec16.data(), out16.data(), n);
            for (uint32_t k = 0; k < n; ++k) {
                for (int j = 0; j < a.out(); ++j) {
                    _Float16 h;
                    std::memcpy(&h, &out16[k * size_t(a.out()) + j], 2);
                    heads[j] = float(h);
                }
                float mixed[V::OUT];
                V::mix_heads(heads.data(), a.heads, wires.data() + size_t(rows[k]) * WL + V::COND_OFF, mixed);
                for (int j = 0; j < V::OUT && j < int(OUT_STRIDE); ++j) reply[rows[k] * OUT_STRIDE + j] = mixed[j];
            }
        }
        if (!write_exact(STDOUT_FILENO, reply.data(), size_t(batch) * OUT_STRIDE * sizeof(float))) break;
    }
    return 0;
}

int cmd_serve(const char* weights_path) {
    // Let parent Node process drive shutdown via stdin EOF / 0xFFFFFFFF so ~session() cleans ANE staging dirs.
    std::signal(SIGINT, SIG_IGN);
    if (gd::vision::is_vision_file(weights_path)) return cmd_serve_vision(weights_path);
    {
        FILE* f = std::fopen(weights_path, "rb");
        if (f) {
            uint32_t magic = 0;
            size_t r = std::fread(&magic, 4, 1, f);
            std::fclose(f);
            if (r == 1 && magic == ANE2_MAGIC) return cmd_serve_v2(weights_path);
        }
    }
    auto tiers = load_aneb_file(weights_path);
    std::vector<ane::session> sessions;
    sessions.reserve(tiers.size());
    for (const auto& t : tiers) {
        sessions.push_back(build_const_session(t, MAX_SERVE_BATCH));
    }

    const uint32_t ready[2] = {READY_MAGIC, static_cast<uint32_t>(tiers.size())};
    if (!write_exact(STDOUT_FILENO, ready, sizeof(ready))) return 1;

    std::vector<float> in_buf(MAX_SERVE_BATCH * OBS_DIM, 0.0f);
    std::vector<float> raw_out(MAX_SERVE_BATCH * OUT_STRIDE, 0.0f);
    std::vector<float> reply(MAX_SERVE_BATCH * OUT_STRIDE, 0.0f);

    while (true) {
        uint32_t hdr[2]{};
        if (!read_exact(STDIN_FILENO, hdr, sizeof(hdr))) break;
        const uint32_t tier = hdr[0];
        const uint32_t batch = hdr[1];
        if (tier == 0xFFFFFFFFu) break;
        if (tier >= sessions.size() || batch == 0 || batch > MAX_SERVE_BATCH) {
            std::fprintf(stderr, "ane_bot_worker: bad serve request tier=%u batch=%u\n", tier, batch);
            return 2;
        }
        std::fill(in_buf.begin(), in_buf.end(), 0.0f);
        if (!read_exact(STDIN_FILENO, in_buf.data(), static_cast<size_t>(batch) * OBS_DIM * sizeof(float))) break;

        auto& sess = sessions[tier];
        const uint32_t out_dim = tiers[tier].out_dim;
        sess.write(0, in_buf.data(), MAX_SERVE_BATCH * OBS_DIM);
        sess.evaluate();
        sess.read(0, raw_out.data(), MAX_SERVE_BATCH * out_dim);

        std::fill(reply.begin(), reply.begin() + static_cast<size_t>(batch) * OUT_STRIDE, 0.0f);
        for (uint32_t b = 0; b < batch; ++b) {
            for (uint32_t j = 0; j < out_dim; ++j) {
                reply[b * OUT_STRIDE + j] = raw_out[b * out_dim + j];
            }
        }
        if (!write_exact(STDOUT_FILENO, reply.data(), static_cast<size_t>(batch) * OUT_STRIDE * sizeof(float))) break;
    }
    return 0;
}

struct DynamicSession {
    ane::session sess;
    size_t batch;
    size_t obs_slot, w1_slot, b1_slot, w2_slot, b2_slot, wo_slot, bo_slot;
    size_t h1_slot, h2_slot, out_slot;
    bool has_h2;
    bool export_hidden;
};

DynamicSession build_dynamic_session(uint32_t h1_dim, uint32_t h2_dim, uint32_t out_dim, size_t batch, bool export_hidden) {
    ane::graph g;
    auto obs = g.input("obs", {1, batch, OBS_DIM});
    auto w1 = g.input("w1", {1, OBS_DIM, h1_dim});
    auto b1 = g.input("b1", {1, 1, h1_dim});
    auto h1 = g.relu(g.add(g.matmul(obs, w1), b1));
    ane_value last = h1;
    size_t last_dim = h1_dim;

    if (export_hidden) g.output("h1", h1);

    if (h2_dim > 0) {
        auto w2 = g.input("w2", {1, h1_dim, h2_dim});
        auto b2 = g.input("b2", {1, 1, h2_dim});
        auto h2 = g.relu(g.add(g.matmul(h1, w2), b2));
        if (export_hidden) g.output("h2", h2);
        last = h2;
        last_dim = h2_dim;
    }
    auto wo = g.input("wo", {1, last_dim, out_dim});
    auto bo = g.input("bo", {1, 1, out_dim});
    auto out = g.add(g.matmul(last, wo), bo);
    g.output("out", out);

    ane::session s = g.open();
    DynamicSession ds{
        std::move(s),
        batch,
        0, 0, 0, 0, 0, 0, 0,
        0, 0, 0,
        h2_dim > 0,
        export_hidden
    };
    ds.obs_slot = ds.sess.tensor_index(ANE_INPUT, "obs");
    ds.w1_slot = ds.sess.tensor_index(ANE_INPUT, "w1");
    ds.b1_slot = ds.sess.tensor_index(ANE_INPUT, "b1");
    if (ds.has_h2) {
        ds.w2_slot = ds.sess.tensor_index(ANE_INPUT, "w2");
        ds.b2_slot = ds.sess.tensor_index(ANE_INPUT, "b2");
    }
    ds.wo_slot = ds.sess.tensor_index(ANE_INPUT, "wo");
    ds.bo_slot = ds.sess.tensor_index(ANE_INPUT, "bo");
    if (export_hidden) {
        ds.h1_slot = ds.sess.tensor_index(ANE_OUTPUT, "h1");
        if (ds.has_h2) ds.h2_slot = ds.sess.tensor_index(ANE_OUTPUT, "h2");
    }
    ds.out_slot = ds.sess.tensor_index(ANE_OUTPUT, "out");
    return ds;
}

void upload_weights(DynamicSession& ds, const MlpWeights& w) {
    ds.sess.write(ds.w1_slot, w.w1.data(), w.w1.size());
    ds.sess.write(ds.b1_slot, w.b1.data(), w.b1.size());
    if (ds.has_h2) {
        ds.sess.write(ds.w2_slot, w.w2.data(), w.w2.size());
        ds.sess.write(ds.b2_slot, w.b2.data(), w.b2.size());
    }
    ds.sess.write(ds.wo_slot, w.wo.data(), w.wo.size());
    ds.sess.write(ds.bo_slot, w.bo.data(), w.bo.size());
}

struct AdamW {
    std::vector<float> m, v;
    uint64_t step = 0;

    void reset(size_t n) {
        m.assign(n, 0.0f);
        v.assign(n, 0.0f);
        step = 0;
    }

    void update(std::vector<float>& params, const std::vector<float>& grads, float lr, float weight_decay, float max_grad_norm) {
        double sq = 0.0;
        for (float g : grads) sq += double(g) * double(g);
        float norm = std::sqrt(static_cast<float>(sq));
        float scale = (norm > max_grad_norm && norm > 1e-8f) ? (max_grad_norm / norm) : 1.0f;

        ++step;
        const float b1 = 0.9f, b2 = 0.999f, eps = 1e-8f;
        const float bc1 = 1.0f - std::pow(b1, static_cast<float>(step));
        const float bc2 = 1.0f - std::pow(b2, static_cast<float>(step));
        const float step_lr = lr * std::sqrt(bc2) / bc1;

        for (size_t i = 0; i < params.size(); ++i) {
            float g = grads[i] * scale;
            if (!std::isfinite(g)) g = 0.0f;
            m[i] = b1 * m[i] + (1.0f - b1) * g;
            v[i] = b2 * v[i] + (1.0f - b2) * g * g;
            float upd = m[i] / (std::sqrt(v[i]) + eps) + weight_decay * params[i];
            float p = params[i] - step_lr * upd;
            params[i] = std::max(-8.0f, std::min(8.0f, p));
        }
    }
};

void softmax_9(const float* logits, float* probs, float* logprobs = nullptr) {
    float mx = logits[0];
    for (int j = 1; j < 9; ++j) mx = std::max(mx, logits[j]);
    float sum = 0.0f;
    for (int j = 0; j < 9; ++j) {
        probs[j] = std::exp(logits[j] - mx);
        sum += probs[j];
    }
    float inv = 1.0f / std::max(1e-12f, sum);
    for (int j = 0; j < 9; ++j) {
        probs[j] *= inv;
        if (logprobs) logprobs[j] = (logits[j] - mx) - std::log(std::max(1e-12f, sum));
    }
}

int cmd_train(uint32_t h1_dim, uint32_t h2_dim, uint32_t out_dim, uint32_t b_rollout, uint32_t b_train) {
    MlpWeights w;
    w.h1 = h1_dim;
    w.h2 = h2_dim;
    w.out_dim = out_dim;
    w.init_he(42);

    auto rollout_ds = build_dynamic_session(h1_dim, h2_dim, out_dim, b_rollout, false);
    auto train_ds = build_dynamic_session(h1_dim, h2_dim, out_dim, b_train, true);
    upload_weights(rollout_ds, w);
    upload_weights(train_ds, w);

    AdamW opt;
    const size_t n_params = w.param_count();
    opt.reset(n_params);

    std::vector<float> flat_params(n_params), flat_grads(n_params);
    w.pack_flat(flat_params);

    const uint32_t ready[2] = {READY_MAGIC, static_cast<uint32_t>(n_params)};
    if (!write_exact(STDOUT_FILENO, ready, sizeof(ready))) return 1;

    std::vector<float> r_obs(b_rollout * OBS_DIM, 0.0f);
    std::vector<float> r_out(b_rollout * out_dim, 0.0f);

    std::vector<float> mb_obs(b_train * OBS_DIM, 0.0f);
    std::vector<float> mb_h1(b_train * h1_dim, 0.0f);
    std::vector<float> mb_h2(b_train * std::max<uint32_t>(1, h2_dim), 0.0f);
    std::vector<float> mb_out(b_train * out_dim, 0.0f);
    std::vector<float> d_out(b_train * out_dim, 0.0f);
    const size_t last_dim = w.last_hidden();
    std::vector<float> d_last(b_train * last_dim, 0.0f);
    std::vector<float> d_h1(b_train * h1_dim, 0.0f);

    std::vector<float> gw1(w.w1.size()), gb1(w.b1.size());
    std::vector<float> gw2(w.w2.size()), gb2(w.b2.size());
    std::vector<float> gwo(w.wo.size()), gbo(w.bo.size());

    auto pack_grads = [&]() {
        float* dst = flat_grads.data();
        auto put = [&](const std::vector<float>& v) {
            std::memcpy(dst, v.data(), v.size() * sizeof(float));
            dst += v.size();
        };
        put(gw1); put(gb1);
        if (h2_dim > 0) { put(gw2); put(gb2); }
        put(gwo); put(gbo);
    };

    auto backward_and_step = [&](size_t active_b, float lr, float wd, float clip_norm) {
        // d_out [B, out_dim] is already computed for rows 0..active_b-1 (0 for padded rows).
        // gwo = last^T @ d_out, gbo = sum(d_out)
        const float* last_ptr = (h2_dim > 0) ? mb_h2.data() : mb_h1.data();
        cblas_sgemm(CblasRowMajor, CblasTrans, CblasNoTrans,
                    static_cast<int>(last_dim), static_cast<int>(out_dim), static_cast<int>(b_train),
                    1.0f, last_ptr, static_cast<int>(last_dim),
                    d_out.data(), static_cast<int>(out_dim),
                    0.0f, gwo.data(), static_cast<int>(out_dim));
        std::fill(gbo.begin(), gbo.end(), 0.0f);
        for (size_t i = 0; i < active_b; ++i)
            for (size_t j = 0; j < out_dim; ++j)
                gbo[j] += d_out[i * out_dim + j];

        // d_last = d_out @ wo^T
        cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans,
                    static_cast<int>(b_train), static_cast<int>(last_dim), static_cast<int>(out_dim),
                    1.0f, d_out.data(), static_cast<int>(out_dim),
                    w.wo.data(), static_cast<int>(out_dim),
                    0.0f, d_last.data(), static_cast<int>(last_dim));
        for (size_t i = 0; i < b_train * last_dim; ++i) {
            if (last_ptr[i] <= 0.0f) d_last[i] = 0.0f;
        }

        if (h2_dim > 0) {
            cblas_sgemm(CblasRowMajor, CblasTrans, CblasNoTrans,
                        static_cast<int>(h1_dim), static_cast<int>(h2_dim), static_cast<int>(b_train),
                        1.0f, mb_h1.data(), static_cast<int>(h1_dim),
                        d_last.data(), static_cast<int>(h2_dim),
                        0.0f, gw2.data(), static_cast<int>(h2_dim));
            std::fill(gb2.begin(), gb2.end(), 0.0f);
            for (size_t i = 0; i < active_b; ++i)
                for (size_t j = 0; j < h2_dim; ++j)
                    gb2[j] += d_last[i * h2_dim + j];

            cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans,
                        static_cast<int>(b_train), static_cast<int>(h1_dim), static_cast<int>(h2_dim),
                        1.0f, d_last.data(), static_cast<int>(h2_dim),
                        w.w2.data(), static_cast<int>(h2_dim),
                        0.0f, d_h1.data(), static_cast<int>(h1_dim));
            for (size_t i = 0; i < b_train * h1_dim; ++i) {
                if (mb_h1[i] <= 0.0f) d_h1[i] = 0.0f;
            }
        } else {
            std::memcpy(d_h1.data(), d_last.data(), b_train * h1_dim * sizeof(float));
        }

        cblas_sgemm(CblasRowMajor, CblasTrans, CblasNoTrans,
                    static_cast<int>(OBS_DIM), static_cast<int>(h1_dim), static_cast<int>(b_train),
                    1.0f, mb_obs.data(), static_cast<int>(OBS_DIM),
                    d_h1.data(), static_cast<int>(h1_dim),
                    0.0f, gw1.data(), static_cast<int>(h1_dim));
        std::fill(gb1.begin(), gb1.end(), 0.0f);
        for (size_t i = 0; i < active_b; ++i)
            for (size_t j = 0; j < h1_dim; ++j)
                gb1[j] += d_h1[i * h1_dim + j];

        pack_grads();
        opt.update(flat_params, flat_grads, lr, wd, clip_norm);
        w.unpack_flat(flat_params.data());
        upload_weights(rollout_ds, w);
        upload_weights(train_ds, w);
    };

    while (true) {
        uint32_t cmd = 0;
        if (!read_exact(STDIN_FILENO, &cmd, sizeof(cmd))) break;
        if (cmd == 0xFFFFFFFFu) break;

        if (cmd == 1) { // INIT(seed)
            uint32_t seed = 42;
            if (!read_exact(STDIN_FILENO, &seed, sizeof(seed))) break;
            w.init_he(seed);
            w.pack_flat(flat_params);
            opt.reset(n_params);
            upload_weights(rollout_ds, w);
            upload_weights(train_ds, w);
            uint32_t ok = 1;
            if (!write_exact(STDOUT_FILENO, &ok, sizeof(ok))) break;
        } else if (cmd == 2) { // LOAD(weights)
            if (!read_exact(STDIN_FILENO, flat_params.data(), n_params * sizeof(float))) break;
            w.unpack_flat(flat_params.data());
            opt.reset(n_params);
            upload_weights(rollout_ds, w);
            upload_weights(train_ds, w);
            uint32_t ok = 1;
            if (!write_exact(STDOUT_FILENO, &ok, sizeof(ok))) break;
        } else if (cmd == 3) { // ROLLOUT(count, obs)
            uint32_t count = 0;
            if (!read_exact(STDIN_FILENO, &count, sizeof(count))) break;
            if (count == 0 || count > b_rollout) return 2;
            std::fill(r_obs.begin(), r_obs.end(), 0.0f);
            if (!read_exact(STDIN_FILENO, r_obs.data(), static_cast<size_t>(count) * OBS_DIM * sizeof(float))) break;
            rollout_ds.sess.write(rollout_ds.obs_slot, r_obs.data(), r_obs.size());
            rollout_ds.sess.evaluate();
            rollout_ds.sess.read(rollout_ds.out_slot, r_out.data(), r_out.size());
            if (!write_exact(STDOUT_FILENO, r_out.data(), static_cast<size_t>(count) * out_dim * sizeof(float))) break;
        } else if (cmd == 4) { // TRAIN_BC
            uint32_t n_samples = 0;
            float params[2]{}; // lr, weight_decay
            if (!read_exact(STDIN_FILENO, &n_samples, sizeof(n_samples))) break;
            if (!read_exact(STDIN_FILENO, params, sizeof(params))) break;
            const float lr = params[0], wd = params[1];
            std::vector<float> obs(static_cast<size_t>(n_samples) * OBS_DIM);
            std::vector<float> tgt(static_cast<size_t>(n_samples) * ACT_DIM);
            std::vector<float> sw(n_samples);
            if (!read_exact(STDIN_FILENO, obs.data(), obs.size() * sizeof(float))) break;
            if (!read_exact(STDIN_FILENO, tgt.data(), tgt.size() * sizeof(float))) break;
            if (!read_exact(STDIN_FILENO, sw.data(), sw.size() * sizeof(float))) break;

            double loss_sum = 0.0, w_sum = 0.0;
            uint64_t correct = 0;
            for (uint32_t start = 0; start < n_samples; start += b_train) {
                uint32_t active = std::min<uint32_t>(b_train, n_samples - start);
                std::fill(mb_obs.begin(), mb_obs.end(), 0.0f);
                std::memcpy(mb_obs.data(), obs.data() + static_cast<size_t>(start) * OBS_DIM,
                            static_cast<size_t>(active) * OBS_DIM * sizeof(float));

                train_ds.sess.write(train_ds.obs_slot, mb_obs.data(), mb_obs.size());
                train_ds.sess.evaluate();
                train_ds.sess.read(train_ds.h1_slot, mb_h1.data(), mb_h1.size());
                if (h2_dim > 0) train_ds.sess.read(train_ds.h2_slot, mb_h2.data(), mb_h2.size());
                train_ds.sess.read(train_ds.out_slot, mb_out.data(), mb_out.size());

                std::fill(d_out.begin(), d_out.end(), 0.0f);
                const float inv_b = 1.0f / static_cast<float>(active);
                for (uint32_t i = 0; i < active; ++i) {
                    const float* logits = mb_out.data() + i * out_dim;
                    const float* target = tgt.data() + (start + i) * ACT_DIM;
                    const float wt = sw[start + i];
                    float probs[9], logp[9];
                    softmax_9(logits, probs, logp);
                    int best_p = 0, best_t = 0;
                    for (int j = 0; j < 9; ++j) {
                        if (probs[j] > probs[best_p]) best_p = j;
                        if (target[j] > target[best_t]) best_t = j;
                        loss_sum -= double(wt) * double(target[j]) * double(logp[j]);
                        d_out[i * out_dim + j] = wt * (probs[j] - target[j]) * inv_b;
                    }
                    if (best_p == best_t) ++correct;
                    w_sum += wt;
                }
                backward_and_step(active, lr, wd, 1.0f);
            }
            float stats[2] = {
                static_cast<float>(loss_sum / std::max(1.0, w_sum)),
                static_cast<float>(double(correct) / std::max<uint32_t>(1, n_samples))
            };
            if (!write_exact(STDOUT_FILENO, stats, sizeof(stats))) break;
        } else if (cmd == 5) { // TRAIN_PPO
            uint32_t n_samples = 0;
            float params[5]{}; // lr, clip_eps, vf_coef, ent_coef, weight_decay
            if (!read_exact(STDIN_FILENO, &n_samples, sizeof(n_samples))) break;
            if (!read_exact(STDIN_FILENO, params, sizeof(params))) break;
            const float lr = params[0], clip_eps = params[1], vf_coef = params[2], ent_coef = params[3], wd = params[4];

            std::vector<float> obs(static_cast<size_t>(n_samples) * OBS_DIM);
            std::vector<uint32_t> actions(n_samples);
            std::vector<float> old_lp(n_samples), adv(n_samples), ret(n_samples);
            if (!read_exact(STDIN_FILENO, obs.data(), obs.size() * sizeof(float))) break;
            if (!read_exact(STDIN_FILENO, actions.data(), actions.size() * sizeof(uint32_t))) break;
            if (!read_exact(STDIN_FILENO, old_lp.data(), old_lp.size() * sizeof(float))) break;
            if (!read_exact(STDIN_FILENO, adv.data(), adv.size() * sizeof(float))) break;
            if (!read_exact(STDIN_FILENO, ret.data(), ret.size() * sizeof(float))) break;

            double pi_loss_sum = 0.0, vf_loss_sum = 0.0, ent_sum = 0.0;
            for (uint32_t start = 0; start < n_samples; start += b_train) {
                uint32_t active = std::min<uint32_t>(b_train, n_samples - start);
                std::fill(mb_obs.begin(), mb_obs.end(), 0.0f);
                std::memcpy(mb_obs.data(), obs.data() + static_cast<size_t>(start) * OBS_DIM,
                            static_cast<size_t>(active) * OBS_DIM * sizeof(float));

                train_ds.sess.write(train_ds.obs_slot, mb_obs.data(), mb_obs.size());
                train_ds.sess.evaluate();
                train_ds.sess.read(train_ds.h1_slot, mb_h1.data(), mb_h1.size());
                if (h2_dim > 0) train_ds.sess.read(train_ds.h2_slot, mb_h2.data(), mb_h2.size());
                train_ds.sess.read(train_ds.out_slot, mb_out.data(), mb_out.size());

                std::fill(d_out.begin(), d_out.end(), 0.0f);
                const float inv_b = 1.0f / static_cast<float>(active);
                for (uint32_t i = 0; i < active; ++i) {
                    const float* logits = mb_out.data() + i * out_dim;
                    const uint32_t act = std::min<uint32_t>(8, actions[start + i]);
                    const float a_val = adv[start + i];
                    float probs[9], logp[9];
                    softmax_9(logits, probs, logp);

                    const float ratio = std::exp(std::max(-10.0f, std::min(10.0f, logp[act] - old_lp[start + i])));
                    const float surr1 = ratio * a_val;
                    const float clipped_ratio = std::max(1.0f - clip_eps, std::min(1.0f + clip_eps, ratio));
                    const float surr2 = clipped_ratio * a_val;
                    const bool unclipped_active = (surr1 <= surr2);
                    pi_loss_sum -= std::min(surr1, surr2);

                    // Policy gradient wrt logp[act]: d(-min(surr1,surr2))/d(logp[act])
                    const float d_logp_act = unclipped_active ? (-ratio * a_val) : 0.0f;

                    float H = 0.0f;
                    for (int j = 0; j < 9; ++j) H -= probs[j] * logp[j];
                    ent_sum += H;

                    // d(loss)/d(logits[j]):
                    // policy term: d_logp_act * ((j == act ? 1 : 0) - probs[j])
                    // entropy bonus (-ent_coef * H): ent_coef * probs[j] * (logp[j] + H)
                    for (int j = 0; j < 9; ++j) {
                        const float pg = d_logp_act * ((j == static_cast<int>(act) ? 1.0f : 0.0f) - probs[j]);
                        const float eg = ent_coef * probs[j] * (logp[j] + H);
                        d_out[i * out_dim + j] = (pg + eg) * inv_b;
                    }
                    if (out_dim == 10) {
                        const float v_pred = logits[9];
                        const float v_err = v_pred - ret[start + i];
                        vf_loss_sum += 0.5 * double(v_err) * double(v_err);
                        d_out[i * out_dim + 9] = vf_coef * v_err * inv_b;
                    }
                }
                backward_and_step(active, lr, wd, 0.5f);
            }
            float stats[3] = {
                static_cast<float>(pi_loss_sum / std::max<uint32_t>(1, n_samples)),
                static_cast<float>(vf_loss_sum / std::max<uint32_t>(1, n_samples)),
                static_cast<float>(ent_sum / std::max<uint32_t>(1, n_samples))
            };
            if (!write_exact(STDOUT_FILENO, stats, sizeof(stats))) break;
        } else if (cmd == 6) { // EXPORT
            uint32_t cnt = static_cast<uint32_t>(n_params);
            if (!write_exact(STDOUT_FILENO, &cnt, sizeof(cnt))) break;
            if (!write_exact(STDOUT_FILENO, flat_params.data(), n_params * sizeof(float))) break;
        } else {
            return 3;
        }
    }
    return 0;
}

// Drives BikeSim like a live NeuralPolicy spawn (30 zero-input ticks, then a seeded pseudo-random
// action script shared with server/bots/Neural.test.ts) and writes per tick the 456-float V3
// observation followed by the physics result code, all as float32 to stdout.
int cmd_obs_trace(const char* pack_path, int level, int track, int league, int steps, uint32_t seed, bool wire_mode = false, bool stunt_mode = false) {
    gd::LevelPack pack = gd::LevelPack::load_mrg(pack_path);
    gd::BikeSim sim;
    sim.bind(&pack.tracks[level].at(size_t(track)), league);
    uint32_t a = seed;
    auto rnd = [&]() -> double {
        a += 0x6d2b79f5u;
        uint32_t t = a;
        t = (t ^ (t >> 15)) * (t | 1u);
        t ^= t + (t ^ (t >> 7)) * (t | 61u);
        return double(t ^ (t >> 14)) / 4294967296.0;
    };
    static constexpr int ACTS[9][2] = {{1, -1}, {1, 0}, {1, 1}, {0, -1}, {0, 0}, {0, 1}, {-1, -1}, {-1, 0}, {-1, 1}};
    int act = 4;
    std::vector<float> row(stunt_mode ? 2 : (wire_mode ? gd::BikeSim::WIRE + 1 : 457));
    gd::StuntDetector det;
    _Float16 p16[32 * 12], b16[gd::BikeSim::V3_BIKE_DIM];
    for (int s = 0; s < steps; ++s) {
        if (wire_mode) sim.extract_wire(row.data());
        else if (!stunt_mode) sim.extract_v3_f16(p16, b16);
        if (!wire_mode && !stunt_mode) {
            for (int i = 0; i < 384; ++i) row[i] = float(p16[i]);
            for (int i = 0; i < gd::BikeSim::V3_BIKE_DIM; ++i) row[384 + i] = float(b16[i]);
        }
        int th = 0, le = 0;
        if (s >= 30) {
            if ((s - 30) % 8 == 0) act = rnd() < 0.55 ? int(rnd() * 3) : int(rnd() * 9);
            th = ACTS[act][0];
            le = ACTS[act][1];
        }
        sim.prev_throttle = float(th);
        sim.prev_lean = float(le);
        sim.set_input(th, le);
        int res = sim.update_physics();
        if (stunt_mode) row[0] = float(det.step(sim)); // stunt points completed this tick
        row.back() = float(res);
        if (!write_exact(STDOUT_FILENO, row.data(), row.size() * sizeof(float))) return 1;
        if (res == 1 || res == 2 || res == 3 || res == 5) break;
    }
    return 0;
}

} // namespace

int main(int argc, char** argv) {
    try {
        if (argc >= 2 && std::strcmp(argv[1], "--probe") == 0) {
            return cmd_probe();
        }
        if (argc >= 3 && std::strcmp(argv[1], "--serve") == 0) {
            return cmd_serve(argv[2]);
        }
        if (argc >= 8 && std::strcmp(argv[1], "--stunt-trace") == 0) {
            return cmd_obs_trace(argv[2], std::atoi(argv[3]), std::atoi(argv[4]), std::atoi(argv[5]), std::atoi(argv[6]),
                                 static_cast<uint32_t>(std::stoul(argv[7])), false, true);
        }
        if (argc >= 8 && std::strcmp(argv[1], "--wire-trace") == 0) {
            return cmd_obs_trace(argv[2], std::atoi(argv[3]), std::atoi(argv[4]), std::atoi(argv[5]), std::atoi(argv[6]),
                                 static_cast<uint32_t>(std::stoul(argv[7])), true);
        }
        if (argc >= 8 && std::strcmp(argv[1], "--obs-trace") == 0) {
            return cmd_obs_trace(argv[2], std::atoi(argv[3]), std::atoi(argv[4]), std::atoi(argv[5]), std::atoi(argv[6]),
                                 static_cast<uint32_t>(std::stoul(argv[7])));
        }
        if (argc >= 7 && std::strcmp(argv[1], "--train") == 0) {
            uint32_t h1 = static_cast<uint32_t>(std::stoul(argv[2]));
            uint32_t h2 = static_cast<uint32_t>(std::stoul(argv[3]));
            uint32_t out_dim = static_cast<uint32_t>(std::stoul(argv[4]));
            uint32_t b_roll = static_cast<uint32_t>(std::stoul(argv[5]));
            uint32_t b_train = static_cast<uint32_t>(std::stoul(argv[6]));
            return cmd_train(h1, h2, out_dim, b_roll, b_train);
        }
        std::fprintf(stderr, "Usage: %s --probe | --serve <weights.bin> | --train <h1> <h2_or_0> <out_dim> <b_roll> <b_train>\n", argv[0]);
        return 1;
    } catch (const std::exception& e) {
        std::fprintf(stderr, "ane_bot_worker fatal: %s\n", e.what());
        return 1;
    }
}
