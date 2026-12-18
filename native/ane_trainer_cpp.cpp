// PPO trainer for the Gravity Defied neural bots (V3 observation, `ANE2` weights with bike_dim 72).
//
// One Conv1D-terrain policy is trained on every campaign track of both packs in all four leagues,
// plus procedural tracks. Rollouts run on 8 CPU physics threads, double-buffered against policy
// inference on the Apple Neural Engine (or Accelerate, whichever is faster for the net size);
// PPO updates run in fp32 on Accelerate.
//
//   ane_trainer_cpp --mins 720 --out runs/megamind            train for 720 min total (resumes from <out>/state.bin)
//   ane_trainer_cpp --eval weights.bin [--tier k]             greedy evaluation of one tier
//   ane_trainer_cpp --build-tiers out.bin a.bin b.bin ...     stack the last tier of each file into one fp16 file
//
// Episodes start exactly like a live bot spawn (NeuralPolicy: 30 zero-input settle ticks with the
// observation tracker running), or from a Go-Explore snapshot of a state the policy survived 64+
// ticks past. Campaign (track, league) pairs are sampled more often while the policy fails them.
#include "ane_policy_session.hpp"
#include "ane_rollout_engine.hpp"
#include "cpu_backends.hpp"
#include "gd_physics.hpp"
#include "gd_procedural.hpp"
#include <Accelerate/Accelerate.h>
#include <sys/stat.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <csignal>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <random>
#include <string>
#include <vector>

using namespace gd;
using Clock = std::chrono::steady_clock;

namespace {

volatile std::sig_atomic_t g_stop = 0;
void on_signal(int) { g_stop = 1; }

constexpr uint32_t ANE2_MAGIC = 0x32454E41u; // "ANE2"
constexpr uint32_t STATE_MAGIC = 0x33544447u; // "GDT3"
constexpr int NA = 9;
constexpr size_t W = 32, CIN = 12, POOL = 4;
constexpr size_t PATCH = W * CIN;
constexpr size_t BIKE = BikeSim::V3_BIKE_DIM;
constexpr int SETTLE_STEPS = 30;   // NeuralPolicy holds zero input while tracker.step <= 30
constexpr int MAX_EP_STEPS = 6000; // 2 simulated minutes
constexpr int IDLE_LIMIT = 400;    // 8 s without gaining a world unit
constexpr int NB = 40;             // Go-Explore progress buckets per (track, league)
constexpr int SNAPS_PER_BUCKET = 4;
constexpr double LEAGUE_W[4] = {0.24, 0.26, 0.28, 0.22};

inline float h2f(uint16_t h) {
    _Float16 v;
    std::memcpy(&v, &h, 2);
    return float(v);
}

inline uint32_t xs32(uint32_t& s) {
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    return s;
}
inline float u01(uint32_t& s) { return (xs32(s) >> 8) * (1.0f / 16777216.0f); }

PolicySpec make_spec(size_t c1, size_t h1, size_t h2, size_t batch) {
    PolicySpec s;
    s.kind = NetworkKind::Conv1dTerrain;
    s.batch = batch;
    s.conv_windows = W;
    s.conv_in_ch = CIN;
    s.conv_out_ch = c1;
    s.pool_stride = POOL;
    s.bike_dim = BIKE;
    s.h1 = h1;
    s.h2 = h2;
    s.out_dim = 10;
    return s;
}

std::array<std::vector<float>*, 8> tensors(PolicyWeights& w) {
    return {&w.w_conv, &w.b_conv, &w.w1, &w.b1, &w.w2, &w.b2, &w.wo, &w.bo};
}
std::array<const std::vector<float>*, 8> tensors(const PolicyWeights& w) {
    return {&w.w_conv, &w.b_conv, &w.w1, &w.b1, &w.w2, &w.b2, &w.wo, &w.bo};
}

// ---------------------------------------------------------------- weights file I/O (ANE2)

// Header word 1 is the payload format: 3 = fp32, 4 = fp16 (the precision the ANE computes in).
constexpr uint32_t FMT_F32 = 3, FMT_F16 = 4;

void write_tier(FILE* f, const PolicyWeights& w, uint32_t fmt = FMT_F32) {
    uint32_t th[4] = {uint32_t(w.spec.conv_out_ch), uint32_t(w.spec.h1), uint32_t(w.spec.h2), uint32_t(w.spec.out_dim)};
    std::fwrite(th, 4, 4, f);
    for (const auto* t : tensors(w)) {
        if (fmt == FMT_F16) {
            std::vector<_Float16> h(t->size());
            for (size_t i = 0; i < h.size(); ++i) h[i] = _Float16((*t)[i]);
            std::fwrite(h.data(), 2, h.size(), f);
        } else {
            std::fwrite(t->data(), 4, t->size(), f);
        }
    }
}

void save_ane2(const std::string& path, const std::vector<const PolicyWeights*>& tiers, uint32_t fmt = FMT_F32) {
    const PolicySpec& s0 = tiers[0]->spec;
    std::string tmp = path + ".tmp";
    FILE* f = std::fopen(tmp.c_str(), "wb");
    if (!f) throw std::runtime_error("Cannot write " + tmp);
    uint32_t hdr[9] = {ANE2_MAGIC, fmt, uint32_t(s0.conv_windows), uint32_t(s0.conv_in_ch), uint32_t(s0.conv_out_ch),
                       uint32_t(s0.pool_stride), uint32_t(s0.bike_dim), uint32_t(s0.out_dim), uint32_t(tiers.size())};
    std::fwrite(hdr, 4, 9, f);
    for (const auto* w : tiers) write_tier(f, *w, fmt);
    std::fclose(f);
    std::rename(tmp.c_str(), path.c_str());
}

bool read_tier(FILE* f, const uint32_t* hdr, PolicyWeights& w) {
    uint32_t th[4]{};
    if (std::fread(th, 4, 4, f) != 4) return false;
    PolicySpec s = make_spec(th[0], th[1], th[2], 1);
    s.conv_windows = hdr[2];
    s.conv_in_ch = hdr[3];
    s.pool_stride = hdr[5];
    s.bike_dim = hdr[6];
    s.out_dim = th[3];
    w.allocate_and_init(s, 1);
    for (auto* t : tensors(w)) {
        if (t->empty()) continue;
        if (hdr[1] == FMT_F16) {
            std::vector<_Float16> h(t->size());
            if (std::fread(h.data(), 2, h.size(), f) != h.size()) return false;
            for (size_t i = 0; i < h.size(); ++i) (*t)[i] = float(h[i]);
        } else if (std::fread(t->data(), 4, t->size(), f) != t->size()) {
            return false;
        }
    }
    w.sync_f16();
    return true;
}

std::vector<PolicyWeights> load_ane2(const std::string& path) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) throw std::runtime_error("Cannot open " + path);
    uint32_t hdr[9]{};
    if (std::fread(hdr, 4, 9, f) != 9 || hdr[0] != ANE2_MAGIC) {
        std::fclose(f);
        throw std::runtime_error("Not an ANE2 file: " + path);
    }
    if (hdr[2] != W || hdr[3] != CIN || hdr[5] != POOL || hdr[6] != BIKE) {
        std::fclose(f);
        throw std::runtime_error("Not a V3 (bike_dim 72) policy: " + path);
    }
    std::vector<PolicyWeights> tiers(hdr[8]);
    for (auto& t : tiers) {
        if (!read_tier(f, hdr, t)) {
            std::fclose(f);
            throw std::runtime_error("Truncated " + path);
        }
    }
    std::fclose(f);
    return tiers;
}

// ---------------------------------------------------------------- fp32 network (matches AnePolicySession)

ThreadPool* g_pool = nullptr; // elementwise loops of forward/backward fan out here when set

void par(size_t n, const std::function<void(size_t, size_t)>& fn) {
    if (g_pool && n >= 256) g_pool->parallel_for(n, fn);
    else fn(0, n);
}

// g[j] += sum_rows d[r * cols + j]
void add_col_sums(float* g, const float* d, size_t rows, size_t cols) {
    static thread_local std::vector<float> ones;
    if (ones.size() < rows) ones.assign(rows, 1.0f);
    cblas_sgemv(CblasRowMajor, CblasTrans, int(rows), int(cols), 1.0f, d, int(cols), ones.data(), 1, 1.0f, g, 1);
}

struct Acts {
    std::vector<float> c, fused, h1, h2, out;
    std::vector<int32_t> arg;
};

inline void sgemm_nn(size_t M, size_t N, size_t K, const float* A, const float* B, float* C, float beta = 0.0f) {
    cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasNoTrans, int(M), int(N), int(K), 1.0f, A, int(K), B, int(N), beta, C, int(N));
}

void bias_leaky(float* x, const float* b, size_t rows, size_t cols) {
    par(rows, [&](size_t r0, size_t r1) {
        for (size_t r = r0; r < r1; ++r) {
            float* row = x + r * cols;
            for (size_t c = 0; c < cols; ++c) {
                float v = row[c] + b[c];
                row[c] = v >= 0.0f ? v : 0.1f * v;
            }
        }
    });
}

void forward(const PolicyWeights& w, const float* P, const float* X, size_t B, Acts& a) {
    const PolicySpec& s = w.spec;
    const size_t C1 = s.conv_out_ch, Wp = W / POOL, F = w.fc1_in_dim(), flat = Wp * C1;
    a.c.resize(B * W * C1);
    sgemm_nn(B * W, C1, CIN, P, w.w_conv.data(), a.c.data());
    bias_leaky(a.c.data(), w.b_conv.data(), B * W, C1);
    a.fused.resize(B * F);
    a.arg.resize(B * flat);
    par(B, [&](size_t b0, size_t b1) {
    for (size_t b = b0; b < b1; ++b) {
        float* dst = a.fused.data() + b * F;
        const float* src = a.c.data() + b * W * C1;
        int32_t* arg = a.arg.data() + b * flat;
        for (size_t wp = 0; wp < Wp; ++wp) {
            for (size_t c = 0; c < C1; ++c) {
                size_t bi = wp * POOL;
                float bv = src[bi * C1 + c];
                for (size_t k = 1; k < POOL; ++k) {
                    float v = src[(wp * POOL + k) * C1 + c];
                    if (v > bv) { bv = v; bi = wp * POOL + k; }
                }
                dst[wp * C1 + c] = bv;
                arg[wp * C1 + c] = int32_t(bi);
            }
        }
        std::memcpy(dst + flat, X + b * BIKE, BIKE * sizeof(float));
    }
    });
    a.h1.resize(B * s.h1);
    sgemm_nn(B, s.h1, F, a.fused.data(), w.w1.data(), a.h1.data());
    bias_leaky(a.h1.data(), w.b1.data(), B, s.h1);
    a.h2.resize(B * s.h2);
    sgemm_nn(B, s.h2, s.h1, a.h1.data(), w.w2.data(), a.h2.data());
    bias_leaky(a.h2.data(), w.b2.data(), B, s.h2);
    a.out.resize(B * s.out_dim);
    sgemm_nn(B, s.out_dim, s.h2, a.h2.data(), w.wo.data(), a.out.data());
    for (size_t b = 0; b < B; ++b)
        for (size_t j = 0; j < s.out_dim; ++j) a.out[b * s.out_dim + j] += w.bo[j];
}

// Accumulates parameter gradients for dL/dout into g (same shapes as w).
void backward(const PolicyWeights& w, const float* P, size_t B, const Acts& a, const float* dOut, PolicyWeights& g) {
    const PolicySpec& s = w.spec;
    const size_t C1 = s.conv_out_ch, Wp = W / POOL, F = w.fc1_in_dim(), flat = Wp * C1, O = s.out_dim;
    auto leaky_grad = [](float* d, const float* act, size_t rows, size_t cols) {
        par(rows, [&](size_t r0, size_t r1) {
            for (size_t i = r0 * cols; i < r1 * cols; ++i)
                if (act[i] < 0.0f) d[i] *= 0.1f;
        });
    };
    // out layer
    cblas_sgemm(CblasRowMajor, CblasTrans, CblasNoTrans, int(s.h2), int(O), int(B), 1.0f, a.h2.data(), int(s.h2), dOut, int(O), 1.0f, g.wo.data(), int(O));
    add_col_sums(g.bo.data(), dOut, B, O);
    std::vector<float> dH2(B * s.h2);
    cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, int(B), int(s.h2), int(O), 1.0f, dOut, int(O), w.wo.data(), int(O), 0.0f, dH2.data(), int(s.h2));
    leaky_grad(dH2.data(), a.h2.data(), B, s.h2);
    // h2 layer
    cblas_sgemm(CblasRowMajor, CblasTrans, CblasNoTrans, int(s.h1), int(s.h2), int(B), 1.0f, a.h1.data(), int(s.h1), dH2.data(), int(s.h2), 1.0f, g.w2.data(), int(s.h2));
    add_col_sums(g.b2.data(), dH2.data(), B, s.h2);
    std::vector<float> dH1(B * s.h1);
    cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, int(B), int(s.h1), int(s.h2), 1.0f, dH2.data(), int(s.h2), w.w2.data(), int(s.h2), 0.0f, dH1.data(), int(s.h1));
    leaky_grad(dH1.data(), a.h1.data(), B, s.h1);
    // h1 layer
    cblas_sgemm(CblasRowMajor, CblasTrans, CblasNoTrans, int(F), int(s.h1), int(B), 1.0f, a.fused.data(), int(F), dH1.data(), int(s.h1), 1.0f, g.w1.data(), int(s.h1));
    add_col_sums(g.b1.data(), dH1.data(), B, s.h1);
    std::vector<float> dF(B * F);
    cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, int(B), int(F), int(s.h1), 1.0f, dH1.data(), int(s.h1), w.w1.data(), int(s.h1), 0.0f, dF.data(), int(F));
    // max-pool + conv
    std::vector<float> dC(B * W * C1, 0.0f);
    par(B, [&](size_t b0, size_t b1) {
    for (size_t b = b0; b < b1; ++b) {
        const float* df = dF.data() + b * F;
        const int32_t* arg = a.arg.data() + b * flat;
        float* dc = dC.data() + b * W * C1;
        const float* cc = a.c.data() + b * W * C1;
        for (size_t wp = 0; wp < Wp; ++wp) {
            for (size_t c = 0; c < C1; ++c) {
                size_t idx = size_t(arg[wp * C1 + c]) * C1 + c;
                dc[idx] += df[wp * C1 + c] * (cc[idx] >= 0.0f ? 1.0f : 0.1f);
            }
        }
    }
    });
    cblas_sgemm(CblasRowMajor, CblasTrans, CblasNoTrans, int(CIN), int(C1), int(B * W), 1.0f, P, int(CIN), dC.data(), int(C1), 1.0f, g.w_conv.data(), int(C1));
    add_col_sums(g.b_conv.data(), dC.data(), B * W, C1);
}

struct Adam {
    std::array<std::vector<float>, 8> m, v;
    uint64_t step = 0;
    void init(const PolicyWeights& w) {
        auto ts = tensors(w);
        for (int i = 0; i < 8; ++i) {
            m[i].assign(ts[i]->size(), 0.0f);
            v[i].assign(ts[i]->size(), 0.0f);
        }
        step = 0;
    }
    void apply(PolicyWeights& w, PolicyWeights& g, float lr, float max_norm) {
        auto ws = tensors(w);
        auto gs = tensors(g);
        double sq = 0.0;
        for (auto* t : gs)
            for (float x : *t) sq += double(x) * double(x);
        float norm = float(std::sqrt(sq));
        float scale = (std::isfinite(norm) && norm > max_norm) ? max_norm / norm : 1.0f;
        if (!std::isfinite(norm)) scale = 0.0f;
        ++step;
        const float b1 = 0.9f, b2 = 0.999f, eps = 1e-8f;
        const float bc1 = 1.0f - std::pow(b1, float(step)), bc2 = 1.0f - std::pow(b2, float(step));
        const float slr = lr * std::sqrt(bc2) / bc1;
        for (int i = 0; i < 8; ++i) {
            auto& p = *ws[i];
            auto& gr = *gs[i];
            const float wd = (i % 2 == 0) ? 1e-5f : 0.0f;
            for (size_t k = 0; k < p.size(); ++k) {
                float gk = gr[k] * scale;
                m[i][k] = b1 * m[i][k] + (1 - b1) * gk;
                v[i][k] = b2 * v[i][k] + (1 - b2) * gk * gk;
                float nv = p[k] - slr * (m[i][k] / (std::sqrt(v[i][k]) + eps) + wd * p[k]);
                p[k] = std::max(-16.0f, std::min(16.0f, nv));
            }
        }
    }
};

void zero_grads(PolicyWeights& g) {
    for (auto* t : tensors(g)) std::fill(t->begin(), t->end(), 0.0f);
}

// ---------------------------------------------------------------- tracks

struct Task {
    const TrackData* td = nullptr;
    std::string name;
    double len = 1.0;
    bool campaign = true;
};

double track_len(const TrackData& td) {
    return std::max(1.0, (td.points[td.finish_flag_point].x - td.points[td.start_flag_point].x) / 8192.0);
}

struct World {
    LevelPack packs[2];
    std::vector<TrackData> proc_train, proc_eval;
    std::vector<Task> tasks; // campaign first (pack-major, level, track), then procedural training tracks
    size_t n_campaign = 0;

    void load(const std::string& p0, const std::string& p1, uint32_t seed) {
        packs[0] = LevelPack::load_mrg(p0);
        packs[1] = LevelPack::load_mrg(p1);
        std::mt19937 rng(seed);
        for (int k = 0; k < 96; ++k) {
            ProceduralTrackConfig cfg;
            cfg.difficulty = std::uniform_real_distribution<float>(0.1f, 1.0f)(rng);
            cfg.length_world = std::uniform_real_distribution<float>(600.0f, 1300.0f)(rng);
            cfg.seed = rng();
            proc_train.push_back(generate_procedural_track(cfg));
        }
        for (int k = 0; k < 8; ++k) {
            ProceduralTrackConfig cfg;
            cfg.difficulty = 0.2f + 0.1f * float(k);
            cfg.seed = 900001u + uint32_t(k) * 7919u;
            proc_eval.push_back(generate_procedural_track(cfg));
        }
        static const char* pid[2] = {"orig", "alt"};
        for (int p = 0; p < 2; ++p)
            for (int lv = 0; lv < 3; ++lv)
                for (size_t t = 0; t < packs[p].tracks[lv].size(); ++t) {
                    const TrackData& td = packs[p].tracks[lv][t];
                    tasks.push_back({&td, std::string(pid[p]) + ":" + "EMP"[lv] + std::to_string(t) + " " + td.name, track_len(td), true});
                }
        n_campaign = tasks.size();
        for (const auto& td : proc_train) tasks.push_back({&td, td.name, track_len(td), false});
    }
};

// Live-identical spawn: bind, then 30 zero-input ticks with the observation tracker running.
void spawn_from_start(BikeSim& sim, const TrackData* td, int league, uint16_t* scratch_p, uint16_t* scratch_b) {
    sim.domain_rand.enabled = false;
    sim.bind(td, league);
    for (int s = 0; s < SETTLE_STEPS; ++s) {
        sim.extract_v3_f16(reinterpret_cast<_Float16*>(scratch_p), reinterpret_cast<_Float16*>(scratch_b));
        sim.prev_throttle = 0;
        sim.prev_lean = 0;
        sim.set_input(0, 0);
        sim.update_physics();
    }
}

inline float sim_progress(const BikeSim& sim) { return sim.progress_f16() / 65536.0f; }

// ---------------------------------------------------------------- greedy evaluation

struct EvalResult {
    std::vector<float> prog, time_s; // per episode; time_s < 0 when unfinished
    int fins_league[4]{};
    int fins_level[3]{}; // Easy / Medium / Pro, both packs, all leagues (of 80 each)
    int camp_fins = 0, proc_fins = 0;
    double camp_prog = 0, proc_prog = 0, mean_time = 0;
    double score = 0;
};

EvalResult evaluate(const PolicyWeights& w, const World& world, ThreadPool& pool) {
    struct Ep {
        BikeSim sim;
        const TrackData* td;
        int league;
        bool campaign;
        bool active = true;
        int steps = 0, idle = 0;
        float best_x = -1e9f, prog = 0, time_s = -1;
    };
    std::vector<Ep> eps;
    for (size_t t = 0; t < world.n_campaign; ++t)
        for (int l = 0; l < 4; ++l) eps.push_back({BikeSim{}, world.tasks[t].td, l, true});
    for (size_t k = 0; k < world.proc_eval.size(); ++k) eps.push_back({BikeSim{}, &world.proc_eval[k], int(k % 4), false});
    const size_t N = eps.size();
    std::vector<uint16_t> p16(N * PATCH), b16(N * BIKE);
    std::vector<float> P(N * PATCH), X(N * BIKE);
    pool.parallel_for(N, [&](size_t s, size_t e) {
        std::vector<uint16_t> sp(PATCH), sb(BIKE);
        for (size_t i = s; i < e; ++i) {
            spawn_from_start(eps[i].sim, eps[i].td, eps[i].league, sp.data(), sb.data());
            eps[i].sim.extract_v3_f16(reinterpret_cast<_Float16*>(&p16[i * PATCH]), reinterpret_cast<_Float16*>(&b16[i * BIKE]));
        }
    });
    Acts acts;
    std::vector<size_t> idx;
    for (int step = 0; step < MAX_EP_STEPS; ++step) {
        idx.clear();
        for (size_t i = 0; i < N; ++i)
            if (eps[i].active) idx.push_back(i);
        if (idx.empty()) break;
        const size_t M = idx.size();
        for (size_t j = 0; j < M; ++j) {
            const size_t i = idx[j];
            for (size_t k = 0; k < PATCH; ++k) P[j * PATCH + k] = h2f(p16[i * PATCH + k]);
            for (size_t k = 0; k < BIKE; ++k) X[j * BIKE + k] = h2f(b16[i * BIKE + k]);
        }
        forward(w, P.data(), X.data(), M, acts);
        pool.parallel_for(M, [&](size_t s, size_t e) {
            for (size_t j = s; j < e; ++j) {
                Ep& ep = eps[idx[j]];
                const float* lo = acts.out.data() + j * w.spec.out_dim;
                int a = 0;
                for (int k = 1; k < NA; ++k)
                    if (lo[k] > lo[a]) a = k;
                ep.sim.prev_throttle = float(kActions[a][0]);
                ep.sim.prev_lean = float(kActions[a][1]);
                ep.sim.set_input(kActions[a][0], kActions[a][1]);
                int res = ep.sim.update_physics();
                ep.steps++;
                float pr = sim_progress(ep.sim);
                ep.prog = std::max(ep.prog, pr);
                if (res == 1 || res == 2) {
                    ep.prog = 1.0f;
                    ep.time_s = float(ep.steps + SETTLE_STEPS) * 0.02f;
                    ep.active = false;
                    continue;
                }
                if (res == 3 || res == 5) {
                    ep.active = false;
                    continue;
                }
                float lead = std::max(ep.sim.parts[1].c[ep.sim.index01].x, ep.sim.parts[2].c[ep.sim.index01].x) / 16384.0f;
                if (lead > ep.best_x + 1.0f) {
                    ep.best_x = lead;
                    ep.idle = 0;
                } else if (++ep.idle > 750) {
                    ep.active = false;
                    continue;
                }
                size_t i = idx[j];
                ep.sim.extract_v3_f16(reinterpret_cast<_Float16*>(&p16[i * PATCH]), reinterpret_cast<_Float16*>(&b16[i * BIKE]));
            }
        });
    }
    EvalResult r;
    double tsum = 0;
    int tn = 0, pn = 0;
    for (size_t ei = 0; ei < eps.size(); ++ei) {
        const auto& ep = eps[ei];
        r.prog.push_back(ep.prog);
        r.time_s.push_back(ep.time_s);
        bool fin = ep.time_s >= 0;
        if (ep.campaign) {
            r.camp_prog += ep.prog;
            if (fin) {
                r.camp_fins++;
                r.fins_league[ep.league]++;
                r.fins_level[(ei / 4 % 30) / 10]++;
                tsum += ep.time_s;
                tn++;
            }
        } else {
            r.proc_prog += ep.prog;
            pn++;
            if (fin) r.proc_fins++;
        }
    }
    r.camp_prog /= double(world.n_campaign * 4);
    r.proc_prog /= std::max(1, pn);
    r.mean_time = tn ? tsum / tn : 0;
    r.score = r.camp_fins + 0.25 * r.proc_fins + 2.0 * r.camp_prog;
    return r;
}

void print_eval(const char* tag, const EvalResult& r, size_t n_camp, size_t n_proc) {
    std::printf("[eval %s] campaign %d/%zu (E %d M %d P %d /80; 100cc %d, 175cc %d, 220cc %d, 325cc %d) prog %.1f%% | mean finish %.1fs | procedural %d/%zu prog %.1f%% | score %.2f\n",
                tag, r.camp_fins, n_camp * 4, r.fins_level[0], r.fins_level[1], r.fins_level[2], r.fins_league[0], r.fins_league[1], r.fins_league[2], r.fins_league[3],
                r.camp_prog * 100, r.mean_time, r.proc_fins, n_proc, r.proc_prog * 100, r.score);
    std::fflush(stdout);
}

void append_eval_json(const std::string& path, const std::string& ckpt, double elapsed_s, uint64_t steps, const EvalResult& r) {
    FILE* f = std::fopen(path.c_str(), "a");
    if (!f) return;
    std::fprintf(f, "{\"ckpt\":\"%s\",\"elapsed_s\":%.0f,\"steps\":%llu,\"camp_fins\":%d,\"proc_fins\":%d,\"camp_prog\":%.4f,\"mean_time\":%.2f,\"score\":%.3f,\"fins_league\":[%d,%d,%d,%d],\"prog\":[",
                 ckpt.c_str(), elapsed_s, (unsigned long long)steps, r.camp_fins, r.proc_fins, r.camp_prog, r.mean_time, r.score,
                 r.fins_league[0], r.fins_league[1], r.fins_league[2], r.fins_league[3]);
    for (size_t i = 0; i < r.prog.size(); ++i) std::fprintf(f, "%s%.3f", i ? "," : "", r.prog[i]);
    std::fprintf(f, "],\"time\":[");
    for (size_t i = 0; i < r.time_s.size(); ++i) std::fprintf(f, "%s%.2f", i ? "," : "", r.time_s[i]);
    std::fprintf(f, "]}\n");
    std::fclose(f);
}

// ---------------------------------------------------------------- training

struct Config {
    double mins = 60;
    std::string out_dir = "runs/v3";
    std::string init;
    std::string pack0 = "src/assets/levels.mrg", pack1 = "src/assets/alt-career.mrg";
    size_t envs = 2048, T = 64;
    size_t c1 = 48, h1 = 512, h2 = 384;
    size_t mb = 8192;
    int epochs = 3;
    float lr = 3e-4f, lr_final = 3e-5f;
    float ent = 0.01f, ent_final = 0.002f;
    float gamma = 0.995f, lam = 0.95f, clip = 0.2f, vf_coef = 0.5f, target_kl = 0.03f;
    float proc_frac = 0.15f, snap_frac = 0.4f;
    // Campaign sampling weight per pair = league weight * level weight * (solved_floor + failure rate).
    float level_w[3] = {1.0f, 1.0f, 1.0f};
    float solved_floor = 0.15f;
    float frontier_p = 0.0f; // share of snapshot spawns taken from the 3 furthest archive buckets
    double eval_every_s = 600;
    std::string backend = "auto";
    uint32_t seed = 1;
};

struct Env {
    BikeSim sim;
    int task = 0, league = 0, steps = 0, idle = 0;
    float best_x = 0, prev_prog = 0;
    bool from_start = true;
    uint32_t rng = 1, episode = 0;
    float ep_return = 0;
    BikeSim pending;
    bool has_pending = false;
    uint32_t pending_ep = 0;
    float pending_prog = 0;
};

struct Stats {
    std::atomic<uint64_t> episodes{0}, finishes{0}, crashes{0}, stuck{0}, start_eps{0}, start_fins{0};
    std::atomic<int64_t> ret_milli{0};
};

class Trainer {
public:
    Trainer(const Config& cfg, World& world) : cfg_(cfg), world_(world), pool_(8) { g_pool = &pool_; }
    ~Trainer() { g_pool = nullptr; }

    void run() {
        ::mkdir(cfg_.out_dir.c_str(), 0755);
        const size_t N = cfg_.envs, half = N / 2;
        w_.allocate_and_init(make_spec(cfg_.c1, cfg_.h1, cfg_.h2, half), cfg_.seed * 7919u + 17u);
        adam_.init(w_);
        bool resumed = load_state();
        if (!resumed && !cfg_.init.empty()) {
            auto tiers = load_ane2(cfg_.init);
            w_ = tiers.back();
            adam_.init(w_);
            std::printf("[train] initialized from %s (c1=%zu h1=%zu h2=%zu)\n", cfg_.init.c_str(), w_.spec.conv_out_ch, w_.spec.h1, w_.spec.h2);
        }
        w_.spec.batch = half;
        w_.sync_f16();
        g_ = w_;
        pair_fr_.resize(world_.n_campaign * 4, 0.0f);
        if (!resumed_fr_.empty() && resumed_fr_.size() == pair_fr_.size()) pair_fr_ = resumed_fr_;
        pair_starts_ = std::make_unique<std::atomic<uint32_t>[]>(pair_fr_.size());
        pair_fins_ = std::make_unique<std::atomic<uint32_t>[]>(pair_fr_.size());
        archive_.assign(world_.n_campaign * 4, std::vector<std::vector<BikeSim>>(NB));
        rebuild_sampler();

        choose_backend(half);
        std::printf("[train] params=%zu envs=%zu T=%zu backend=%s tasks=%zu campaign + %zu procedural, out=%s%s\n",
                    w_.param_count(), N, cfg_.T, ane_ ? "ane-native" : "Accelerate", world_.n_campaign,
                    world_.tasks.size() - world_.n_campaign, cfg_.out_dir.c_str(), resumed ? " (resumed)" : "");
        std::fflush(stdout);

        envs_.resize(N);
        pat_.assign(N * PATCH, 0);
        bik_.assign(N * BIKE, 0);
        out_.assign(N * 10, 0);
        std::mt19937 seeder(cfg_.seed * 2654435761u + uint32_t(iter_));
        for (size_t n = 0; n < N; ++n) envs_[n].rng = seeder() | 1u;
        pool_.parallel_for(N, [&](size_t s, size_t e) {
            for (size_t n = s; n < e; ++n) {
                spawn(envs_[n]);
                extract(n);
            }
        });

        const size_t S = cfg_.T * N;
        tp_.resize(S * PATCH);
        tb_.resize(S * BIKE);
        ta_.resize(S);
        tr_.resize(S);
        td_.resize(S);
        logp_.resize(S);
        val_.resize(S);
        adv_.resize(S);
        ret_.resize(S);

        const double budget = cfg_.mins * 60.0;
        auto t0 = Clock::now();
        double t_last_log = 0, t_last_eval = elapsed_base_;
        double rollout_s = 0, update_s = 0;
        float kl_acc = 0, clipfrac_acc = 0, ent_acc = 0, vloss_acc = 0;
        int upd_n = 0, epochs_acc = 0;
        uint64_t steps_at_log = total_steps_;
        if (elapsed_base_ == 0) do_eval(0.0, "init");

        while (!g_stop) {
            const double el = elapsed_base_ + std::chrono::duration<double>(Clock::now() - t0).count();
            if (el >= budget) break;
            const double frac = std::min(1.0, el / std::max(1.0, budget));
            const float lr = cfg_.lr + (cfg_.lr_final - cfg_.lr) * float(std::max(0.0, (frac - 0.5) / 0.5));
            const float ent = cfg_.ent + (cfg_.ent_final - cfg_.ent) * float(frac);

            auto ta = Clock::now();
            rollout();
            commit_archive();
            update_pair_stats();
            auto tb = Clock::now();
            UpdStats us = update(lr, ent);
            auto tc = Clock::now();
            rollout_s += std::chrono::duration<double>(tb - ta).count();
            update_s += std::chrono::duration<double>(tc - tb).count();
            kl_acc += us.kl;
            clipfrac_acc += us.clipfrac;
            ent_acc += us.entropy;
            vloss_acc += us.vloss;
            epochs_acc += us.epochs;
            upd_n++;
            total_steps_ += S;
            ++iter_;

            const double el2 = elapsed_base_ + std::chrono::duration<double>(Clock::now() - t0).count();
            if (el2 - t_last_log >= 60.0) {
                const uint64_t eps = stats_.episodes.exchange(0), fins = stats_.finishes.exchange(0);
                const uint64_t crashes = stats_.crashes.exchange(0), stuck = stats_.stuck.exchange(0);
                const uint64_t se = stats_.start_eps.exchange(0), sf = stats_.start_fins.exchange(0);
                const double ret = stats_.ret_milli.exchange(0) / 1000.0;
                double solved = 0, lvl[3] = {0, 0, 0};
                for (size_t k = 0; k < pair_fr_.size(); ++k) {
                    solved += pair_fr_[k];
                    lvl[level_of_task(k / 4)] += pair_fr_[k];
                }
                std::printf("[%6.1fm it %5d] %.0fk steps/s (roll %.0f%%) | eps %llu fin %.1f%% crash %.1f%% stuck %.1f%% | start-fin %.1f%% | ret %.2f | kl %.4f clip %.3f ent %.3f vloss %.3f ep %.1f | lr %.1e | train-fr %.1f/%zu (E %.0f M %.0f P %.0f /80)\n",
                            el2 / 60.0, iter_, double(total_steps_ - steps_at_log) / std::max(1e-3, el2 - t_last_log) / 1e3,
                            100.0 * rollout_s / std::max(1e-9, rollout_s + update_s),
                            (unsigned long long)eps, 100.0 * fins / std::max<uint64_t>(1, eps), 100.0 * crashes / std::max<uint64_t>(1, eps),
                            100.0 * stuck / std::max<uint64_t>(1, eps), 100.0 * sf / std::max<uint64_t>(1, se), ret / std::max<uint64_t>(1, eps),
                            kl_acc / upd_n, clipfrac_acc / upd_n, ent_acc / upd_n, vloss_acc / upd_n, double(epochs_acc) / upd_n, lr,
                            solved, pair_fr_.size(), lvl[0], lvl[1], lvl[2]);
                std::fflush(stdout);
                t_last_log = el2;
                steps_at_log = total_steps_;
                rollout_s = update_s = 0;
                kl_acc = clipfrac_acc = ent_acc = vloss_acc = 0;
                upd_n = epochs_acc = 0;
            }
            if (el2 - t_last_eval >= cfg_.eval_every_s) {
                t_last_eval = el2;
                do_eval(el2, nullptr);
            }
        }
        const double el = elapsed_base_ + std::chrono::duration<double>(Clock::now() - t0).count();
        do_eval(el, "final");
    }

private:
    struct UpdStats {
        float kl = 0, clipfrac = 0, entropy = 0, vloss = 0;
        double recompute_s = 0;
        int epochs = 0;
    };

    const Config& cfg_;
    World& world_;
    ThreadPool pool_;
    PolicyWeights w_, g_;
    Adam adam_;
    std::unique_ptr<AnePolicySession> ane_;
    std::unique_ptr<CpuPolicyRunner> cpu_;
    std::vector<Env> envs_;
    std::vector<uint16_t> pat_, bik_, out_;
    std::vector<uint16_t> tp_, tb_;
    std::vector<uint8_t> ta_, td_;
    std::vector<float> tr_, logp_, val_, adv_, ret_;
    std::vector<float> pair_fr_, resumed_fr_;
    std::unique_ptr<std::atomic<uint32_t>[]> pair_starts_, pair_fins_;
    std::vector<double> camp_cum_;
    std::vector<std::vector<std::vector<BikeSim>>> archive_;
    Stats stats_;
    int iter_ = 0;
    uint64_t total_steps_ = 0;
    double elapsed_base_ = 0, best_score_ = -1;
    std::mt19937 rng_{12345};

    void choose_backend(size_t half) {
        if (cfg_.backend == "accelerate") {
            cpu_ = std::make_unique<CpuPolicyRunner>(w_, BackendKind::Accelerate);
            return;
        }
        auto ane = std::make_unique<AnePolicySession>(w_.spec, &w_);
        if (cfg_.backend == "ane") {
            ane_ = std::move(ane);
            return;
        }
        auto cpu = std::make_unique<CpuPolicyRunner>(w_, BackendKind::Accelerate);
        std::vector<uint16_t> p(half * PATCH, 0), b(half * BIKE, 0), o(half * 10);
        for (size_t i = 0; i < p.size(); ++i) {
            _Float16 h = _Float16(std::sin(float(i) * 0.37f));
            std::memcpy(&p[i], &h, 2);
        }
        auto bench = [&](auto&& fn) {
            fn();
            auto t = Clock::now();
            for (int r = 0; r < 12; ++r) fn();
            return std::chrono::duration<double>(Clock::now() - t).count() / 12;
        };
        double ta = bench([&] { ane->eval_conv_f16(p.data(), b.data(), o.data(), half); });
        double tc = bench([&] { cpu->eval_conv_f16(p.data(), b.data(), o.data(), half); });
        std::printf("[train] inference %zu obs: ANE %.2f ms, Accelerate %.2f ms\n", half, ta * 1e3, tc * 1e3);
        // ANE overlaps with the physics threads; Accelerate competes with them, so ANE wins ties.
        if (ta <= tc * 1.3) ane_ = std::move(ane);
        else cpu_ = std::move(cpu);
    }

    // Campaign tasks are ordered pack-major then level then track, 10 tracks per level.
    static int level_of_task(size_t task) { return int((task % 30) / 10); }

    void rebuild_sampler() {
        camp_cum_.resize(pair_fr_.size());
        double acc = 0;
        for (size_t k = 0; k < pair_fr_.size(); ++k) {
            acc += LEAGUE_W[k % 4] * cfg_.level_w[level_of_task(k / 4)] * (cfg_.solved_floor + (1.0 - pair_fr_[k]));
            camp_cum_[k] = acc;
        }
    }

    int sample_league(uint32_t& r) {
        float u = u01(r);
        for (int l = 0; l < 3; ++l) {
            if (u < LEAGUE_W[l]) return l;
            u -= float(LEAGUE_W[l]);
        }
        return 3;
    }

    void spawn(Env& e) {
        uint32_t& r = e.rng;
        e.from_start = true;
        if (u01(r) < cfg_.proc_frac) {
            const size_t np = world_.tasks.size() - world_.n_campaign;
            e.task = int(world_.n_campaign + xs32(r) % np);
            e.league = sample_league(r);
        } else {
            double u = u01(r) * camp_cum_.back();
            size_t k = size_t(std::lower_bound(camp_cum_.begin(), camp_cum_.end(), u) - camp_cum_.begin());
            k = std::min(k, camp_cum_.size() - 1);
            e.task = int(k / 4);
            e.league = int(k % 4);
            // Pairs the policy fails restart mid-track more often, preferably near the frontier.
            const float snap_p = std::min(0.8f, cfg_.snap_frac + (cfg_.frontier_p > 0 ? 0.3f * (1.0f - pair_fr_[k]) : 0.0f));
            if (u01(r) < snap_p) {
                const auto& arch = archive_[k];
                int nonempty[NB];
                int ne = 0;
                for (int b = 0; b < NB; ++b)
                    if (!arch[b].empty()) nonempty[ne++] = b;
                if (ne > 0) {
                    const int pick = (u01(r) < cfg_.frontier_p) ? nonempty[ne - 1 - int(xs32(r) % uint32_t(std::min(ne, 3)))]
                                                               : nonempty[xs32(r) % ne];
                    const auto& bucket = arch[pick];
                    e.sim = bucket[xs32(r) % bucket.size()];
                    e.from_start = false;
                }
            }
        }
        if (e.from_start) {
            uint16_t sp[PATCH], sb[BIKE];
            spawn_from_start(e.sim, world_.tasks[e.task].td, e.league, sp, sb);
            if (e.task < int(world_.n_campaign)) pair_starts_[e.task * 4 + e.league]++;
        }
        e.steps = 0;
        e.idle = 0;
        e.prev_prog = sim_progress(e.sim);
        e.best_x = lead_x(e.sim);
        e.ep_return = 0;
        e.episode++;
    }

    static float lead_x(const BikeSim& s) {
        return std::max(s.parts[1].c[s.index01].x, s.parts[2].c[s.index01].x) / 16384.0f;
    }

    void extract(size_t n) {
        envs_[n].sim.extract_v3_f16(reinterpret_cast<_Float16*>(&pat_[n * PATCH]), reinterpret_cast<_Float16*>(&bik_[n * BIKE]));
    }

    void eval_group(size_t g) {
        const size_t half = cfg_.envs / 2, o = g * half;
        if (ane_) ane_->eval_conv_f16(&pat_[o * PATCH], &bik_[o * BIKE], &out_[o * 10], half);
        else cpu_->eval_conv_f16(&pat_[o * PATCH], &bik_[o * BIKE], &out_[o * 10], half);
    }

    void step_env(size_t n, size_t t) {
        Env& e = envs_[n];
        const size_t N = cfg_.envs;
        const size_t slot = t * N + n;
        float lg[NA], mx = -1e30f;
        for (int j = 0; j < NA; ++j) {
            lg[j] = h2f(out_[n * 10 + j]);
            mx = std::max(mx, lg[j]);
        }
        float sum = 0;
        for (int j = 0; j < NA; ++j) {
            lg[j] = std::exp(std::max(-30.0f, lg[j] - mx));
            sum += lg[j];
        }
        float u = u01(e.rng) * sum;
        int a = NA - 1;
        for (int j = 0; j < NA; ++j) {
            u -= lg[j];
            if (u <= 0) { a = j; break; }
        }
        std::memcpy(&tp_[slot * PATCH], &pat_[n * PATCH], PATCH * 2);
        std::memcpy(&tb_[slot * BIKE], &bik_[n * BIKE], BIKE * 2);
        ta_[slot] = uint8_t(a);

        BikeSim& sim = e.sim;
        sim.prev_throttle = float(kActions[a][0]);
        sim.prev_lean = float(kActions[a][1]);
        sim.set_input(kActions[a][0], kActions[a][1]);
        const int res = sim.update_physics();
        e.steps++;
        const float prog = sim_progress(sim);
        const Task& task = world_.tasks[e.task];
        float r = 0.01f * float((prog - e.prev_prog) * task.len) - 0.001f;
        e.prev_prog = prog;
        bool done = false;
        const bool camp = e.task < int(world_.n_campaign);
        if (res == 1 || res == 2) {
            r += 3.0f;
            done = true;
            stats_.finishes++;
            if (e.from_start) {
                stats_.start_fins++;
                if (camp) pair_fins_[e.task * 4 + e.league]++;
            }
        } else if (res == 3 || res == 5) {
            r -= 1.0f + 2.0f * prog;
            done = true;
            stats_.crashes++;
        } else {
            const float lx = lead_x(sim);
            if (lx > e.best_x + 1.0f) {
                e.best_x = lx;
                e.idle = 0;
            } else if (++e.idle > IDLE_LIMIT) {
                r -= 1.0f;
                done = true;
                stats_.stuck++;
            }
            if (e.steps >= MAX_EP_STEPS) done = true;
        }
        tr_[slot] = r;
        td_[slot] = done ? 1 : 0;
        e.ep_return += r;
        if (done) {
            stats_.episodes++;
            if (e.from_start) stats_.start_eps++;
            stats_.ret_milli += int64_t(e.ep_return * 1000.0f);
            spawn(e);
        }
        extract(n);
    }

    void rollout() {
        const size_t half = cfg_.envs / 2;
        eval_group(0);
        for (size_t t = 0; t < cfg_.T; ++t) {
            std::function<void(size_t, size_t)> fa = [&](size_t s, size_t e) {
                for (size_t i = s; i < e; ++i) step_env(i, t);
            };
            pool_.dispatch_async(half, fa);
            eval_group(1);
            pool_.wait_done();
            std::function<void(size_t, size_t)> fb = [&](size_t s, size_t e) {
                for (size_t i = s; i < e; ++i) step_env(half + i, t);
            };
            pool_.dispatch_async(half, fb);
            if (t + 1 < cfg_.T) eval_group(0);
            pool_.wait_done();
        }
    }

    // States an env reached 64+ ticks ago in an episode that is still alive go into the archive.
    void commit_archive() {
        for (auto& e : envs_) {
            if (e.has_pending && e.pending_ep == e.episode && e.task < int(world_.n_campaign)) {
                const size_t k = size_t(e.task) * 4 + size_t(e.league);
                const int b = std::max(0, std::min(NB - 1, int(e.pending_prog * NB)));
                auto& bucket = archive_[k][b];
                if (bucket.size() < SNAPS_PER_BUCKET) bucket.push_back(e.pending);
                else if ((rng_() & 3u) == 0u) bucket[rng_() % SNAPS_PER_BUCKET] = e.pending;
            }
            e.has_pending = !e.sim.is_crashed && !e.sim.is_rider_down && e.steps > 0;
            if (e.has_pending) {
                e.pending = e.sim;
                e.pending_ep = e.episode;
                e.pending_prog = sim_progress(e.sim);
            }
        }
    }

    void update_pair_stats() {
        for (size_t k = 0; k < pair_fr_.size(); ++k) {
            uint32_t s = pair_starts_[k].load(), f = pair_fins_[k].load();
            if (s >= 8) {
                float rate = std::min(1.0f, float(f) / float(s));
                pair_fr_[k] = 0.7f * pair_fr_[k] + 0.3f * rate;
                pair_starts_[k] = 0;
                pair_fins_[k] = 0;
            }
        }
        rebuild_sampler();
    }

    void to_f32(const uint16_t* src, float* dst, size_t n) {
        for (size_t i = 0; i < n; ++i) dst[i] = h2f(src[i]);
    }

    UpdStats update(float lr, float ent_coef) {
        const size_t N = cfg_.envs, T = cfg_.T, S = T * N, O = w_.spec.out_dim;
        const size_t CH = 8192;
        const auto t_upd0 = Clock::now();
        std::vector<float> P(CH * PATCH), X(CH * BIKE);
        Acts acts;
        // fp32 recompute of behaviour log-probs and values (+ bootstrap values for the final obs)
        auto eval_chunk = [&](const uint16_t* pp, const uint16_t* bb, size_t n) {
            pool_.parallel_for(n, [&](size_t s, size_t e) {
                to_f32(pp + s * PATCH, P.data() + s * PATCH, (e - s) * PATCH);
                to_f32(bb + s * BIKE, X.data() + s * BIKE, (e - s) * BIKE);
            });
            forward(w_, P.data(), X.data(), n, acts);
        };
        for (size_t s0 = 0; s0 < S; s0 += CH) {
            const size_t n = std::min(CH, S - s0);
            eval_chunk(&tp_[s0 * PATCH], &tb_[s0 * BIKE], n);
            for (size_t j = 0; j < n; ++j) {
                const float* lo = acts.out.data() + j * O;
                float mx = lo[0];
                for (int k = 1; k < NA; ++k) mx = std::max(mx, lo[k]);
                float sum = 0;
                for (int k = 0; k < NA; ++k) sum += std::exp(lo[k] - mx);
                logp_[s0 + j] = lo[ta_[s0 + j]] - mx - std::log(sum);
                val_[s0 + j] = lo[9];
            }
        }
        std::vector<float> last_v(N);
        for (size_t s0 = 0; s0 < N; s0 += CH) {
            const size_t n = std::min(CH, N - s0);
            eval_chunk(&pat_[s0 * PATCH], &bik_[s0 * BIKE], n);
            for (size_t j = 0; j < n; ++j) last_v[s0 + j] = acts.out[j * O + 9];
        }
        // GAE
        for (size_t n = 0; n < N; ++n) {
            float gae = 0, next_v = last_v[n];
            for (size_t t = T; t-- > 0;) {
                const size_t i = t * N + n;
                const float nt = td_[i] ? 0.0f : 1.0f;
                const float delta = tr_[i] + cfg_.gamma * next_v * nt - val_[i];
                gae = delta + cfg_.gamma * cfg_.lam * nt * gae;
                adv_[i] = gae;
                ret_[i] = gae + val_[i];
                next_v = val_[i];
            }
        }
        // PPO epochs
        UpdStats us;
        us.recompute_s = std::chrono::duration<double>(Clock::now() - t_upd0).count();
        std::vector<uint32_t> order(S);
        for (size_t i = 0; i < S; ++i) order[i] = uint32_t(i);
        const size_t mb = std::min(cfg_.mb, S);
        std::vector<float> Pm(mb * PATCH), Xm(mb * BIKE), dOut(mb * O);
        int n_mb = 0;
        float kl_sum = 0, cf_sum = 0, ent_sum = 0, vl_sum = 0;
        for (int ep = 0; ep < cfg_.epochs; ++ep) {
            std::shuffle(order.begin(), order.end(), rng_);
            float ep_kl = 0;
            int ep_n = 0;
            for (size_t b0 = 0; b0 + mb <= S; b0 += mb) {
                pool_.parallel_for(mb, [&](size_t s, size_t e) {
                    for (size_t j = s; j < e; ++j) {
                        const size_t i = order[b0 + j];
                        to_f32(&tp_[i * PATCH], &Pm[j * PATCH], PATCH);
                        to_f32(&tb_[i * BIKE], &Xm[j * BIKE], BIKE);
                    }
                });
                double am = 0, as = 0;
                for (size_t j = 0; j < mb; ++j) am += adv_[order[b0 + j]];
                am /= double(mb);
                for (size_t j = 0; j < mb; ++j) {
                    double d = adv_[order[b0 + j]] - am;
                    as += d * d;
                }
                const float astd = float(std::sqrt(as / double(mb))) + 1e-6f;
                forward(w_, Pm.data(), Xm.data(), mb, acts);
                float kl = 0, cf = 0, en = 0, vl = 0;
                const float inv = 1.0f / float(mb);
                for (size_t j = 0; j < mb; ++j) {
                    const size_t i = order[b0 + j];
                    const float* lo = acts.out.data() + j * O;
                    float* d = dOut.data() + j * O;
                    float mx = lo[0];
                    for (int k = 1; k < NA; ++k) mx = std::max(mx, lo[k]);
                    float p[NA], lp[NA], sum = 0, H = 0;
                    for (int k = 0; k < NA; ++k) {
                        p[k] = std::exp(lo[k] - mx);
                        sum += p[k];
                    }
                    const float lsum = std::log(sum);
                    for (int k = 0; k < NA; ++k) {
                        p[k] /= sum;
                        lp[k] = lo[k] - mx - lsum;
                        H -= p[k] * lp[k];
                    }
                    const int a = ta_[i];
                    const float A = (adv_[i] - float(am)) / astd;
                    const float logr = std::max(-20.0f, std::min(20.0f, lp[a] - logp_[i]));
                    const float ratio = std::exp(logr);
                    kl += (ratio - 1.0f) - logr;
                    const bool clipped = (A >= 0 && ratio > 1 + cfg_.clip) || (A < 0 && ratio < 1 - cfg_.clip);
                    if (clipped) cf += 1;
                    const float coef = clipped ? 0.0f : -A * ratio;
                    for (int k = 0; k < NA; ++k) {
                        const float pg = coef * ((k == a ? 1.0f : 0.0f) - p[k]);
                        const float eg = ent_coef * p[k] * (lp[k] + H);
                        d[k] = (pg + eg) * inv;
                    }
                    const float dv = lo[9] - ret_[i];
                    vl += dv * dv;
                    d[9] = cfg_.vf_coef * std::max(-2.0f, std::min(2.0f, dv)) * inv;
                    en += H;
                }
                zero_grads(g_);
                backward(w_, Pm.data(), mb, acts, dOut.data(), g_);
                adam_.apply(w_, g_, lr, 0.5f);
                kl_sum += kl * inv;
                cf_sum += cf * inv;
                ent_sum += en * inv;
                vl_sum += vl * inv;
                ep_kl += kl * inv;
                ep_n++;
                n_mb++;
            }
            us.epochs = ep + 1;
            if (ep_n > 0 && ep_kl / ep_n > cfg_.target_kl) break;
        }
        us.kl = kl_sum / std::max(1, n_mb);
        us.clipfrac = cf_sum / std::max(1, n_mb);
        us.entropy = ent_sum / std::max(1, n_mb);
        us.vloss = vl_sum / std::max(1, n_mb);
        w_.sync_f16();
        if (ane_) ane_->update_weights(w_);
        return us;
    }

    void do_eval(double elapsed, const char* tag) {
        auto t = Clock::now();
        EvalResult r = evaluate(w_, world_, pool_);
        char name[64];
        std::snprintf(name, sizeof(name), "ckpt_%05d.bin", iter_);
        const std::string ck = cfg_.out_dir + "/" + name;
        save_ane2(ck, {&w_});
        bool best = r.score > best_score_;
        if (best) {
            best_score_ = r.score;
            save_ane2(cfg_.out_dir + "/best.bin", {&w_});
        }
        char label[96];
        std::snprintf(label, sizeof(label), "%s %.0fm it%d%s", tag ? tag : "", elapsed / 60.0, iter_, best ? " *best*" : "");
        print_eval(label, r, world_.n_campaign, world_.proc_eval.size());
        std::printf("        (%.1fs eval) -> %s\n", std::chrono::duration<double>(Clock::now() - t).count(), ck.c_str());
        std::fflush(stdout);
        append_eval_json(cfg_.out_dir + "/evals.jsonl", name, elapsed, total_steps_, r);
        save_state(elapsed);
    }

    // state.bin: weights + Adam moments + counters + per-pair finish rates, for --resume after an interruption.
    void save_state(double elapsed) {
        const std::string path = cfg_.out_dir + "/state.bin", tmp = path + ".tmp";
        FILE* f = std::fopen(tmp.c_str(), "wb");
        if (!f) return;
        uint32_t hdr[9] = {ANE2_MAGIC, 3, uint32_t(W), uint32_t(CIN), uint32_t(w_.spec.conv_out_ch), uint32_t(POOL), uint32_t(BIKE), 10, 1};
        uint32_t magic = STATE_MAGIC;
        std::fwrite(&magic, 4, 1, f);
        std::fwrite(hdr, 4, 9, f);
        write_tier(f, w_);
        for (int i = 0; i < 8; ++i) {
            std::fwrite(adam_.m[i].data(), 4, adam_.m[i].size(), f);
            std::fwrite(adam_.v[i].data(), 4, adam_.v[i].size(), f);
        }
        uint64_t meta[3] = {adam_.step, total_steps_, uint64_t(iter_)};
        std::fwrite(meta, 8, 3, f);
        std::fwrite(&elapsed, 8, 1, f);
        std::fwrite(&best_score_, 8, 1, f);
        uint32_t np = uint32_t(pair_fr_.size());
        std::fwrite(&np, 4, 1, f);
        std::fwrite(pair_fr_.data(), 4, np, f);
        std::fclose(f);
        std::rename(tmp.c_str(), path.c_str());
    }

    bool load_state() {
        const std::string path = cfg_.out_dir + "/state.bin";
        FILE* f = std::fopen(path.c_str(), "rb");
        if (!f) return false;
        uint32_t magic = 0, hdr[9]{};
        bool ok = std::fread(&magic, 4, 1, f) == 1 && magic == STATE_MAGIC && std::fread(hdr, 4, 9, f) == 9;
        PolicyWeights w;
        ok = ok && read_tier(f, hdr, w);
        Adam ad;
        if (ok) {
            ad.init(w);
            for (int i = 0; i < 8 && ok; ++i) {
                ok = std::fread(ad.m[i].data(), 4, ad.m[i].size(), f) == ad.m[i].size() &&
                     std::fread(ad.v[i].data(), 4, ad.v[i].size(), f) == ad.v[i].size();
            }
        }
        uint64_t meta[3]{};
        double el = 0, bs = -1;
        uint32_t np = 0;
        ok = ok && std::fread(meta, 8, 3, f) == 3 && std::fread(&el, 8, 1, f) == 1 && std::fread(&bs, 8, 1, f) == 1 &&
             std::fread(&np, 4, 1, f) == 1;
        std::vector<float> fr(np);
        ok = ok && std::fread(fr.data(), 4, np, f) == np;
        std::fclose(f);
        if (!ok) {
            std::printf("[train] ignoring unreadable %s\n", path.c_str());
            return false;
        }
        w_ = std::move(w);
        adam_ = std::move(ad);
        adam_.step = meta[0];
        total_steps_ = meta[1];
        iter_ = int(meta[2]);
        elapsed_base_ = el;
        best_score_ = bs;
        resumed_fr_ = std::move(fr);
        std::printf("[train] resumed %s: iter %d, %.1f min, %.2fB steps, best score %.2f\n", path.c_str(), iter_, el / 60.0, total_steps_ / 1e9, bs);
        return true;
    }
};

int cmd_eval(const std::string& path, int tier, const World& world) {
    auto tiers = load_ane2(path);
    ThreadPool pool(8);
    for (size_t t = 0; t < tiers.size(); ++t) {
        if (tier >= 0 && int(t) != tier) continue;
        EvalResult r = evaluate(tiers[t], world, pool);
        char tag[32];
        std::snprintf(tag, sizeof(tag), "tier %zu", t);
        print_eval(tag, r, world.n_campaign, world.proc_eval.size());
        for (size_t k = 0; k < world.n_campaign; ++k) {
            std::printf("    %-34s", world.tasks[k].name.substr(0, 34).c_str());
            for (int l = 0; l < 4; ++l) {
                const size_t i = k * 4 + size_t(l);
                if (r.time_s[i] >= 0) std::printf("  %6.2fs", r.time_s[i]);
                else std::printf("  %5.0f%% ", r.prog[i] * 100);
            }
            std::printf("\n");
        }
    }
    return 0;
}

int cmd_build_tiers(const std::string& out, const std::vector<std::string>& inputs) {
    std::vector<PolicyWeights> tiers;
    for (const auto& in : inputs) tiers.push_back(load_ane2(in).back());
    std::vector<const PolicyWeights*> ptrs;
    for (const auto& t : tiers) ptrs.push_back(&t);
    save_ane2(out, ptrs, FMT_F16);
    std::printf("[tiers] wrote %zu tiers (fp16) -> %s\n", tiers.size(), out.c_str());
    return 0;
}

// Checks the fp32 trainer forward pass against the CpuPolicyRunner inference graph.
void self_test() {
    PolicyWeights w;
    w.allocate_and_init(make_spec(16, 64, 32, 8), 99);
    std::vector<uint16_t> p(8 * PATCH), b(8 * BIKE), o(8 * 10);
    std::vector<float> P(8 * PATCH), X(8 * BIKE);
    for (size_t i = 0; i < p.size(); ++i) {
        _Float16 h = _Float16(std::sin(float(i) * 0.71f) * 2.0f);
        std::memcpy(&p[i], &h, 2);
        P[i] = float(h);
    }
    for (size_t i = 0; i < b.size(); ++i) {
        _Float16 h = _Float16(std::cos(float(i) * 0.31f));
        std::memcpy(&b[i], &h, 2);
        X[i] = float(h);
    }
    CpuPolicyRunner cpu(w, BackendKind::Accelerate);
    cpu.eval_conv_f16(p.data(), b.data(), o.data(), 8);
    Acts a;
    forward(w, P.data(), X.data(), 8, a);
    float err = 0;
    for (size_t i = 0; i < o.size(); ++i) err = std::max(err, std::fabs(h2f(o[i]) - a.out[i]));
    if (err > 0.02f) throw std::runtime_error("trainer forward disagrees with CpuPolicyRunner: " + std::to_string(err));

    // Finite-difference check of backward() on L = sum(out * R).
    std::vector<float> R(8 * 10);
    for (size_t i = 0; i < R.size(); ++i) R[i] = std::sin(float(i) * 1.3f);
    PolicyWeights g = w;
    zero_grads(g);
    backward(w, P.data(), 8, a, R.data(), g);
    auto loss = [&](const PolicyWeights& ww) {
        Acts aa;
        forward(ww, P.data(), X.data(), 8, aa);
        double L = 0;
        for (size_t i = 0; i < R.size(); ++i) L += double(aa.out[i]) * R[i];
        return L;
    };
    auto ws = tensors(w);
    auto gs = tensors(g);
    int bad = 0;
    for (int t = 0; t < 8; ++t) {
        for (int k = 0; k < 6; ++k) {
            const size_t idx = (size_t(k) * 7919u + size_t(t) * 104729u) % ws[t]->size();
            const float orig = (*ws[t])[idx];
            const float h = 2e-3f;
            (*ws[t])[idx] = orig + h;
            const double lp = loss(w);
            (*ws[t])[idx] = orig - h;
            const double lm = loss(w);
            (*ws[t])[idx] = orig;
            const double num = (lp - lm) / (2 * h), ana = (*gs[t])[idx];
            const double rel = std::fabs(num - ana) / std::max(0.05, std::fabs(num) + std::fabs(ana));
            if (std::getenv("GD_GRADCHECK")) std::printf("gradcheck t=%d idx=%zu num=%.5f ana=%.5f rel=%.3f\n", t, idx, num, ana, rel);
            if (rel > 0.05) bad++;
        }
    }
    // A few probes may straddle a max-pool/leaky-ReLU kink; a broken backward fails most of them.
    if (bad > 4) throw std::runtime_error("backward() fails finite-difference check on " + std::to_string(bad) + "/48 probes");
}

} // namespace

int main(int argc, char** argv) try {
    std::signal(SIGINT, on_signal);
    std::signal(SIGTERM, on_signal);
    Config cfg;
    std::string eval_path, build_out;
    std::vector<std::string> build_in;
    int eval_tier = -1;
    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        auto next = [&]() -> std::string {
            if (i + 1 >= argc) throw std::runtime_error("missing value for " + a);
            return argv[++i];
        };
        if (a == "--mins") cfg.mins = std::stod(next());
        else if (a == "--out") cfg.out_dir = next();
        else if (a == "--init") cfg.init = next();
        else if (a == "--envs") cfg.envs = std::stoul(next());
        else if (a == "--T") cfg.T = std::stoul(next());
        else if (a == "--arch") {
            std::string s = next();
            if (std::sscanf(s.c_str(), "%zu,%zu,%zu", &cfg.c1, &cfg.h1, &cfg.h2) != 3) throw std::runtime_error("--arch c1,h1,h2");
        } else if (a == "--mb") cfg.mb = std::stoul(next());
        else if (a == "--epochs") cfg.epochs = std::stoi(next());
        else if (a == "--lr") cfg.lr = std::stof(next());
        else if (a == "--lr-final") cfg.lr_final = std::stof(next());
        else if (a == "--ent") cfg.ent = std::stof(next());
        else if (a == "--ent-final") cfg.ent_final = std::stof(next());
        else if (a == "--gamma") cfg.gamma = std::stof(next());
        else if (a == "--proc-frac") cfg.proc_frac = std::stof(next());
        else if (a == "--snap-frac") cfg.snap_frac = std::stof(next());
        else if (a == "--level-weights") {
            std::string v = next();
            if (std::sscanf(v.c_str(), "%f,%f,%f", &cfg.level_w[0], &cfg.level_w[1], &cfg.level_w[2]) != 3) throw std::runtime_error("--level-weights E,M,P");
        } else if (a == "--solved-floor") cfg.solved_floor = std::stof(next());
        else if (a == "--frontier") cfg.frontier_p = std::stof(next());
        else if (a == "--eval-every") cfg.eval_every_s = std::stod(next()) * 60.0;
        else if (a == "--backend") cfg.backend = next();
        else if (a == "--seed") cfg.seed = uint32_t(std::stoul(next()));
        else if (a == "--eval") eval_path = next();
        else if (a == "--tier") eval_tier = std::stoi(next());
        else if (a == "--build-tiers") {
            build_out = next();
            while (i + 1 < argc && argv[i + 1][0] != '-') build_in.push_back(argv[++i]);
        } else throw std::runtime_error("unknown argument " + a);
    }
    if (!build_out.empty()) return cmd_build_tiers(build_out, build_in);
    self_test();
    World world;
    world.load(cfg.pack0, cfg.pack1, 4242u);
    if (!eval_path.empty()) return cmd_eval(eval_path, eval_tier, world);
    if (cfg.envs % 2 != 0) throw std::runtime_error("--envs must be even");
    Trainer tr(cfg, world);
    tr.run();
    std::printf("[train] done\n");
    return 0;
} catch (const std::exception& e) {
    std::fprintf(stderr, "FATAL: %s\n", e.what());
    return 1;
}
