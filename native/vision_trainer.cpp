// PPO trainer for the vision neural bots (`ANEV` weights, see gd_vision.hpp): the policy sees a
// rendered 4x32x64 image of its surroundings (terrain + the bike over its last 8 ticks) plus a
// body-sense vector, and runs on the Apple Neural Engine as a frozen-weight conv net that is
// recompiled (~25 ms) after every PPO update. Training (backprop) runs in fp32 on Accelerate.
//
//   vision_trainer --mins 720 --out runs/vision                       train (resumes from <out>/state.bin)
//   vision_trainer --flavors --grow-from apex.bin --human h.bin ...   train flavor bots (see below)
//   vision_trainer --eval weights.bin [--tier k]                      greedy evaluation of one or all tiers
//   vision_trainer --build-tiers out.bin a.bin b.bin ...              stack the last tier of each file (fp16)
//
// Episodes start like a live bot spawn (30 zero-input settle ticks with the observation tracker
// running) or from a Go-Explore snapshot of a state the policy survived 64+ ticks past.
// Campaign (track, league) pairs are sampled by level weight x failure rate, and failing pairs
// restart near their frontier more often, which focuses training on the Medium and Pro tracks.
//
// Flavors (--flavors): one net with 4 output heads (speed, safe, stunt, human), mixed by a
// per-episode personality that is also an input, plus an 8-way style code input. Each flavor has
// its own reward; the episode's reward is the personality-weighted mix. The style code is made
// recognisable from how the bike moves by a small discriminator (DIAYN-style intrinsic reward),
// so the codes become distinct riding styles. The human head also imitates verified human runs
// (scripts/human_runs.mjs), with that gradient held to a fraction of the RL gradient.
#include "ane_rollout_engine.hpp"
#include "gd_physics.hpp"
#include "gd_procedural.hpp"
#include "gd_vision.hpp"
#include <sys/stat.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <csignal>
#include <cstdio>
#include <cstring>
#include <memory>
#include <random>
#include <string>
#include <vector>

using namespace gd;
namespace V = gd::vision;
using Clock = std::chrono::steady_clock;

namespace {

volatile std::sig_atomic_t g_stop = 0;
void on_signal(int) { g_stop = 1; }

constexpr uint32_t STATE_MAGIC = 0x35544447u; // "GDT5"
constexpr int NA = 9;
constexpr int SETTLE_STEPS = 30;
constexpr int MAX_EP_STEPS = 6000;
constexpr int IDLE_LIMIT = 400;
constexpr int NB = 40;
constexpr int SNAPS_PER_BUCKET = 4;
constexpr double LEAGUE_W[4] = {0.24, 0.26, 0.28, 0.22};
constexpr size_t ANE_B = 512; // images per ANE evaluation
constexpr int W2 = V::WIRE_COND; // stored wire: 112 observation floats + personality + style
constexpr const char* FLAVOR_NAMES[4] = {"speed", "safe", "stunt", "human"};

inline float h2f(uint16_t h) {
    _Float16 v;
    std::memcpy(&v, &h, 2);
    return float(v);
}
inline uint16_t f2h(float f) {
    _Float16 v = _Float16(f);
    uint16_t h;
    std::memcpy(&h, &v, 2);
    return h;
}
inline uint32_t xs32(uint32_t& s) {
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    return s;
}
inline float u01(uint32_t& s) { return (xs32(s) >> 8) * (1.0f / 16777216.0f); }

ThreadPool* g_pool = nullptr;
// Splits [0, n) into 128 contiguous blocks; the pool hands each worker 16 consecutive blocks, so
// every thread gets one contiguous 1/8 of the range (no interleaved slices sharing cache lines).
const V::ParFor PAR = [](size_t n, const std::function<void(size_t, size_t)>& fn) {
    if (!g_pool || n < 64) {
        fn(0, n);
        return;
    }
    const size_t blocks = 128;
    std::function<void(size_t, size_t)> run = [&](size_t b0, size_t b1) { fn(b0 * n / blocks, b1 * n / blocks); };
    g_pool->dispatch_async(blocks, run);
    g_pool->wait_done();
};

// Personality (4 head weights) + style one-hot, written into a wire's conditioning slots.
struct Cond {
    float pers[V::NP] = {1, 0, 0, 0};
    int style = 0;
    void write(float* wire) const {
        for (int k = 0; k < V::NP; ++k) wire[V::COND_OFF + k] = pers[k];
        for (int k = 0; k < V::NZ; ++k) wire[V::COND_OFF + V::NP + k] = (k == style) ? 1.0f : 0.0f;
    }
    static Cond pure(int flavor, int style = 0) {
        Cond c;
        for (int k = 0; k < V::NP; ++k) c.pers[k] = (k == flavor) ? 1.0f : 0.0f;
        c.style = style;
        return c;
    }
};

// ---------------------------------------------------------------- tracks

struct Task {
    const TrackData* td = nullptr;
    std::string name;
    double len = 1.0;
    int level = 0; // campaign level 0..2 (procedural: -1)
};

double track_len(const TrackData& td) {
    return std::max(1.0, (td.points[td.finish_flag_point].x - td.points[td.start_flag_point].x) / 8192.0);
}

struct World {
    LevelPack packs[2];
    std::vector<TrackData> proc_train, proc_eval;
    std::vector<Task> tasks; // campaign (pack, level, track) then procedural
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
                    tasks.push_back({&td, std::string(pid[p]) + ":" + "EMP"[lv] + std::to_string(t) + " " + td.name, track_len(td), lv});
                }
        n_campaign = tasks.size();
        for (const auto& td : proc_train) tasks.push_back({&td, td.name, track_len(td), -1});
    }
};

void spawn_from_start(BikeSim& sim, const TrackData* td, int league) {
    sim.domain_rand.enabled = false;
    sim.bind(td, league);
    float wire[V::WIRE];
    for (int s = 0; s < SETTLE_STEPS; ++s) {
        sim.extract_wire(wire);
        sim.prev_throttle = 0;
        sim.prev_lean = 0;
        sim.set_input(0, 0);
        sim.update_physics();
    }
}

inline float sim_progress(const BikeSim& sim) { return sim.progress_f16() / 65536.0f; }
inline float lead_x(const BikeSim& s) { return std::max(s.parts[1].c[s.index01].x, s.parts[2].c[s.index01].x) / 16384.0f; }

// Renders one wire into fp16 image + vector rows (vec floats per row).
void wire_to_input(const TrackData& td, const float* wire, int vec, uint16_t* img16, uint16_t* vec16) {
    float img[V::IMG], v[V::VEC + V::COND];
    V::render_view(td, wire, img);
    for (int i = 0; i < V::IMG; ++i) img16[i] = f2h(img[i]);
    V::vec_from_wire(wire, vec, v);
    for (int i = 0; i < vec; ++i) vec16[i] = f2h(v[i]);
}

// Batched ANE inference over n rows, then the heads mixed by each row's personality into OUT floats.
void ane_eval(V::AneNet& net, const V::Arch& a, const uint16_t* img, const uint16_t* vec, const float* wires, size_t wire_stride,
              float* out10, size_t n, std::vector<uint16_t>& scratch) {
    scratch.resize(n * size_t(a.out()));
    for (size_t o = 0; o < n; o += net.batch()) {
        const size_t m = std::min(net.batch(), n - o);
        net.eval(img + o * V::IMG, vec + o * size_t(a.vec), scratch.data() + o * size_t(a.out()), m);
    }
    float heads[4 * V::OUT];
    for (size_t i = 0; i < n; ++i) {
        for (int j = 0; j < a.out(); ++j) heads[j] = h2f(scratch[i * size_t(a.out()) + j]);
        V::mix_heads(heads, a.heads, wires + i * wire_stride + V::COND_OFF, out10 + i * V::OUT);
    }
}

// ---------------------------------------------------------------- greedy evaluation (on the ANE, like live bots)

struct EvalResult {
    std::vector<float> prog, time_s;
    int fins_league[4]{}, fins_level[3]{};
    int camp_fins = 0, proc_fins = 0;
    double camp_prog = 0, proc_prog = 0, mean_time = 0, score = 0;
    double stunt_pts = 0; // mean stunt points per campaign episode
};

EvalResult evaluate(V::AneNet& net, const V::Arch& arch, const World& world, ThreadPool& pool, const Cond& cond) {
    struct Ep {
        BikeSim sim;
        const TrackData* td = nullptr;
        int league = 0;
        bool campaign = true;
        bool active = true;
        int steps = 0, idle = 0;
        float best_x = -1e9f, prog = 0, time_s = -1;
        StuntDetector det;
        int stunt = 0;
    };
    std::vector<Ep> eps;
    auto add = [&](const TrackData* td, int league, bool campaign) {
        Ep e;
        e.td = td;
        e.league = league;
        e.campaign = campaign;
        eps.push_back(e);
    };
    for (size_t t = 0; t < world.n_campaign; ++t)
        for (int l = 0; l < 4; ++l) add(world.tasks[t].td, l, true);
    for (size_t k = 0; k < world.proc_eval.size(); ++k) add(&world.proc_eval[k], int(k % 4), false);
    const size_t N = eps.size();
    std::vector<float> wires(N * W2), out10(N * V::OUT), act_wires(N * W2);
    std::vector<uint16_t> img(N * V::IMG), vec(N * size_t(arch.vec)), scratch;
    std::vector<size_t> idx;
    pool.parallel_for(N, [&](size_t s, size_t e) {
        for (size_t i = s; i < e; ++i) {
            spawn_from_start(eps[i].sim, eps[i].td, eps[i].league);
            eps[i].sim.extract_wire(&wires[i * W2]);
            cond.write(&wires[i * W2]);
        }
    });
    for (int step = 0; step < MAX_EP_STEPS; ++step) {
        idx.clear();
        for (size_t i = 0; i < N; ++i)
            if (eps[i].active) idx.push_back(i);
        if (idx.empty()) break;
        const size_t M = idx.size();
        pool.parallel_for(M, [&](size_t s, size_t e) {
            for (size_t j = s; j < e; ++j) {
                std::memcpy(&act_wires[j * W2], &wires[idx[j] * W2], W2 * sizeof(float));
                wire_to_input(*eps[idx[j]].td, &wires[idx[j] * W2], arch.vec, &img[j * V::IMG], &vec[j * size_t(arch.vec)]);
            }
        });
        ane_eval(net, arch, img.data(), vec.data(), act_wires.data(), W2, out10.data(), M, scratch);
        pool.parallel_for(M, [&](size_t s, size_t e) {
            for (size_t j = s; j < e; ++j) {
                Ep& ep = eps[idx[j]];
                const float* o = &out10[j * V::OUT];
                int a = 0;
                for (int k = 1; k < NA; ++k)
                    if (o[k] > o[a]) a = k;
                ep.sim.prev_throttle = float(kActions[a][0]);
                ep.sim.prev_lean = float(kActions[a][1]);
                ep.sim.set_input(kActions[a][0], kActions[a][1]);
                const int res = ep.sim.update_physics();
                ep.steps++;
                if (cond.pers[V::STUNT] > 0) ep.stunt += ep.det.step(ep.sim);
                ep.prog = std::max(ep.prog, sim_progress(ep.sim));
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
                const float lx = lead_x(ep.sim);
                if (lx > ep.best_x + 1.0f) {
                    ep.best_x = lx;
                    ep.idle = 0;
                } else if (++ep.idle > 750) {
                    ep.active = false;
                    continue;
                }
                ep.sim.extract_wire(&wires[idx[j] * W2]);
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
        const bool fin = ep.time_s >= 0;
        if (ep.campaign) {
            r.camp_prog += ep.prog;
            r.stunt_pts += ep.stunt;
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
    r.stunt_pts /= double(world.n_campaign * 4);
    r.proc_prog /= std::max(1, pn);
    r.mean_time = tn ? tsum / tn : 0;
    r.score = r.camp_fins + 0.25 * r.proc_fins + 2.0 * r.camp_prog;
    return r;
}

void print_eval(const char* tag, const EvalResult& r, size_t n_camp, size_t n_proc) {
    std::printf("[eval %s] campaign %d/%zu (E %d M %d P %d /80; 100cc %d, 175cc %d, 220cc %d, 325cc %d) prog %.1f%% | mean finish %.1fs | procedural %d/%zu prog %.1f%% | stunts %.1f pts/run | score %.2f\n",
                tag, r.camp_fins, n_camp * 4, r.fins_level[0], r.fins_level[1], r.fins_level[2], r.fins_league[0], r.fins_league[1],
                r.fins_league[2], r.fins_league[3], r.camp_prog * 100, r.mean_time, r.proc_fins, n_proc, r.proc_prog * 100, r.stunt_pts, r.score);
    std::fflush(stdout);
}

void append_eval_json(const std::string& path, const std::string& ckpt, const char* flavor, double elapsed_s, uint64_t steps, const EvalResult& r) {
    FILE* f = std::fopen(path.c_str(), "a");
    if (!f) return;
    std::fprintf(f, "{\"ckpt\":\"%s\",\"flavor\":\"%s\",\"elapsed_s\":%.0f,\"steps\":%llu,\"camp_fins\":%d,\"proc_fins\":%d,\"camp_prog\":%.4f,\"mean_time\":%.2f,\"stunt_pts\":%.2f,\"score\":%.3f,\"fins_league\":[%d,%d,%d,%d],\"fins_level\":[%d,%d,%d],\"prog\":[",
                 ckpt.c_str(), flavor, elapsed_s, (unsigned long long)steps, r.camp_fins, r.proc_fins, r.camp_prog, r.mean_time, r.stunt_pts, r.score,
                 r.fins_league[0], r.fins_league[1], r.fins_league[2], r.fins_league[3], r.fins_level[0], r.fins_level[1], r.fins_level[2]);
    for (size_t i = 0; i < r.prog.size(); ++i) std::fprintf(f, "%s%.3f", i ? "," : "", r.prog[i]);
    std::fprintf(f, "],\"time\":[");
    for (size_t i = 0; i < r.time_s.size(); ++i) std::fprintf(f, "%s%.2f", i ? "," : "", r.time_s[i]);
    std::fprintf(f, "]}\n");
    std::fclose(f);
}

// ---------------------------------------------------------------- optimizer

struct Adam {
    std::vector<std::vector<float>> m, v;
    uint64_t step = 0;
    template <typename Tensors>
    void init(const Tensors& ts) {
        m.clear();
        v.clear();
        for (auto* t : ts) {
            m.emplace_back(t->size(), 0.0f);
            v.emplace_back(t->size(), 0.0f);
        }
        step = 0;
    }
    template <typename Tensors>
    void apply(const Tensors& ws, const Tensors& gs, float lr, float max_norm, float wd_all = 1e-5f) {
        double sq = 0;
        for (auto* t : gs)
            for (float x : *t) sq += double(x) * double(x);
        const float norm = float(std::sqrt(sq));
        float scale = norm > max_norm ? max_norm / norm : 1.0f;
        if (!std::isfinite(norm)) scale = 0.0f;
        ++step;
        const float b1 = 0.9f, b2 = 0.999f, eps = 1e-8f;
        const float slr = lr * std::sqrt(1.0f - std::pow(b2, float(step))) / (1.0f - std::pow(b1, float(step)));
        for (size_t i = 0; i < ws.size(); ++i) {
            auto& p = *ws[i];
            auto& gr = *gs[i];
            auto& mi = m[i];
            auto& vi = v[i];
            const float wd = (i % 2 == 0) ? wd_all : 0.0f;
            PAR(p.size() / 1024 + 1, [&](size_t c0, size_t c1) {
                const size_t e = std::min(p.size(), c1 * 1024);
                for (size_t k = c0 * 1024; k < e; ++k) {
                    const float gk = gr[k] * scale;
                    mi[k] = b1 * mi[k] + (1 - b1) * gk;
                    vi[k] = b2 * vi[k] + (1 - b2) * gk * gk;
                    p[k] = std::max(-16.0f, std::min(16.0f, p[k] - slr * (mi[k] / (std::sqrt(vi[k]) + eps) + wd * p[k])));
                }
            });
        }
    }
    void write(FILE* f) const {
        for (size_t i = 0; i < m.size(); ++i) {
            std::fwrite(m[i].data(), 4, m[i].size(), f);
            std::fwrite(v[i].data(), 4, v[i].size(), f);
        }
        std::fwrite(&step, 8, 1, f);
    }
    bool read(FILE* f) {
        for (size_t i = 0; i < m.size(); ++i)
            if (std::fread(m[i].data(), 4, m[i].size(), f) != m[i].size() || std::fread(v[i].data(), 4, v[i].size(), f) != v[i].size()) return false;
        return std::fread(&step, 8, 1, f) == 1;
    }
};

void zero(V::Weights& g) {
    for (auto* t : g.tensors()) std::fill(t->begin(), t->end(), 0.0f);
}
double sq_norm(const V::Weights& g) {
    double s = 0;
    for (auto* t : g.tensors())
        for (float x : *t) s += double(x) * double(x);
    return s;
}

// ---------------------------------------------------------------- style discriminator

// Predicts the style code from how the bike moves (the current and previous frame of the body
// features: pitch, spin, speed, suspension, clearances, air). Its log-likelihood of the true code is
// the intrinsic reward that makes styles distinct. It never sees the action: with actions as input,
// the easiest way to be recognisable is to press different buttons whatever the track needs.
struct Disc {
    static constexpr int IN = 2 * 13, H = 64;
    std::vector<float> w1, b1, w2, b2;
    Adam opt;
    void init(uint32_t seed) {
        std::mt19937 rng(seed);
        std::uniform_real_distribution<float> u(-1, 1);
        w1.resize(IN * H);
        b1.assign(H, 0);
        w2.resize(H * V::NZ);
        b2.assign(V::NZ, 0);
        for (auto& x : w1) x = u(rng) * std::sqrt(3.0f / IN);
        for (auto& x : w2) x = u(rng) * std::sqrt(3.0f / H) * 0.1f;
        opt.init(tensors());
    }
    std::vector<std::vector<float>*> tensors() { return {&w1, &b1, &w2, &b2}; }
    // Body frame features 0..12 (frames are 16 floats; 13..15 are posture and the last action).
    static void features(const float* wire, int /*action*/, float* f) {
        for (int i = 0; i < 13; ++i) {
            f[i] = wire[V::VEC_OFF + 48 + i];
            f[13 + i] = wire[V::VEC_OFF + 32 + i];
        }
    }
    // log q(z | f) for each row's z; X [n][IN]
    void log_probs(const float* X, size_t n, std::vector<float>& h, std::vector<float>& lp) const {
        h.resize(n * H);
        lp.resize(n * V::NZ);
        V::gemm(false, false, n, H, IN, X, w1.data(), h.data(), 0);
        for (size_t i = 0; i < n; ++i)
            for (int j = 0; j < H; ++j) {
                float v = h[i * H + j] + b1[j];
                h[i * H + j] = v > 0 ? v : 0.1f * v;
            }
        V::gemm(false, false, n, V::NZ, H, h.data(), w2.data(), lp.data(), 0);
        for (size_t i = 0; i < n; ++i) {
            float* r = &lp[i * V::NZ];
            float mx = -1e30f;
            for (int k = 0; k < V::NZ; ++k) mx = std::max(mx, r[k] += b2[k]);
            float s = 0;
            for (int k = 0; k < V::NZ; ++k) s += std::exp(r[k] - mx);
            const float ls = mx + std::log(s);
            for (int k = 0; k < V::NZ; ++k) r[k] -= ls;
        }
    }
    // One cross-entropy step; returns accuracy.
    float train(const float* X, const int* z, size_t n, float lr) {
        std::vector<float> h, lp;
        log_probs(X, n, h, lp);
        std::vector<float> d(n * V::NZ), dh(n * H), g1(w1.size(), 0), gb1(H, 0), g2(w2.size(), 0), gb2(V::NZ, 0);
        int correct = 0;
        for (size_t i = 0; i < n; ++i) {
            int best = 0;
            for (int k = 0; k < V::NZ; ++k) {
                d[i * V::NZ + k] = (std::exp(lp[i * V::NZ + k]) - (k == z[i] ? 1.0f : 0.0f)) / float(n);
                if (lp[i * V::NZ + k] > lp[i * V::NZ + best]) best = k;
            }
            correct += best == z[i];
        }
        V::gemm(true, false, H, V::NZ, n, h.data(), d.data(), g2.data(), 0);
        for (size_t i = 0; i < n; ++i)
            for (int k = 0; k < V::NZ; ++k) gb2[k] += d[i * V::NZ + k];
        V::gemm(false, true, n, H, V::NZ, d.data(), w2.data(), dh.data(), 0);
        for (size_t i = 0; i < n * H; ++i)
            if (h[i] < 0) dh[i] *= 0.1f;
        V::gemm(true, false, IN, H, n, X, dh.data(), g1.data(), 0);
        for (size_t i = 0; i < n; ++i)
            for (int j = 0; j < H; ++j) gb1[j] += dh[i * H + j];
        std::vector<std::vector<float>*> gs = {&g1, &gb1, &g2, &gb2};
        opt.apply(tensors(), gs, lr, 1.0f, 0.0f);
        return float(correct) / float(n);
    }
};

// ---------------------------------------------------------------- trainer

struct Config {
    double mins = 60;
    std::string out_dir = "runs/vision", init, grow_from;
    std::string pack0 = "src/assets/levels.mrg", pack1 = "src/assets/alt-career.mrg";
    size_t envs = 2048, T = 64, mb = 4096, chunk = 512;
    int epochs = 3;
    V::Arch arch;
    bool flavors = false;
    float lr = 3e-4f, lr_final = 3e-5f, ent = 0.01f, ent_final = 0.002f;
    float gamma = 0.995f, lam = 0.95f, clip = 0.2f, vf_coef = 0.5f, target_kl = 0.03f;
    float proc_frac = 0.08f, snap_frac = 0.4f;
    float level_w[3] = {0.35f, 1.5f, 2.5f};
    float solved_floor = 0.08f, frontier_p = 0.6f;
    double eval_every_s = 600;
    uint32_t seed = 1;
    float ema = 0.99f;          // per-iteration decay of the evaluated/checkpointed weight average
    float style_alpha = 0.005f; // intrinsic style reward scale
    float style_kick = 0.0f;    // one-time random weights on the style inputs (breaks the symmetry between codes)
    // Human runs (scripts/human_runs.mjs): imitation on the human head only.
    std::vector<std::string> human;
    float bc = 0.5f;          // imitation loss weight
    float bc_budget = 0.3f;   // imitation gradient norm held to this fraction of the RL gradient norm
    size_t bc_chunk = 512;
    float record_bonus = 3.0f; // speed/human flavors: finish bonus x (best human time / own time)
    int copy_head_from = -1, copy_head_to = -1; // one-time head copy at start (e.g. reset a damaged head)
};

// Verified human (or planner) runs replayed in C++: imitation samples for the human head.
struct DemoSet {
    std::vector<float> wires; // W2 floats each (personality = pure human)
    std::vector<uint16_t> tasks;
    std::vector<uint8_t> actions;
    size_t runs = 0, rejected = 0;
    std::vector<double> best_time; // per campaign pair: fastest verified run (s), 0 if none
};

DemoSet load_demos(const std::vector<std::string>& files, const World& world) {
    DemoSet d;
    d.best_time.assign(world.n_campaign * 4, 0);
    const Cond human = Cond::pure(V::HUMAN);
    for (const auto& path : files) {
        FILE* f = std::fopen(path.c_str(), "rb");
        if (!f) throw std::runtime_error("Cannot open demos " + path);
        int32_t h[5];
        while (std::fread(h, 4, 5, f) == 5) {
            std::vector<uint8_t> acts(size_t(std::max(0, h[4])));
            float time_s = 0;
            if (std::fread(acts.data(), 1, acts.size(), f) != acts.size() || std::fread(&time_s, 4, 1, f) != 1) break;
            const size_t task = size_t(h[0]) * 30 + size_t(h[1]) * 10 + size_t(h[2]);
            if (task >= world.n_campaign || h[3] < 0 || h[3] > 3) continue;
            BikeSim sim;
            sim.bind(world.tasks[task].td, h[3]);
            std::vector<float> wires;
            std::vector<uint8_t> as;
            float wire[W2];
            int res = 0;
            size_t i = 0;
            bool started = false; // human records often hold still at the start line; imitate the riding only
            for (; i < acts.size(); ++i) {
                sim.extract_wire(wire);
                if (acts[i] < NA && kActions[acts[i]][0] > 0) started = true;
                if (started && i >= size_t(SETTLE_STEPS)) {
                    human.write(wire);
                    wires.insert(wires.end(), wire, wire + W2);
                    as.push_back(acts[i]);
                }
                const int a = acts[i] < NA ? acts[i] : 4;
                sim.prev_throttle = float(kActions[a][0]);
                sim.prev_lean = float(kActions[a][1]);
                sim.set_input(kActions[a][0], kActions[a][1]);
                res = sim.update_physics();
                if (res == 1 || res == 2 || res == 3 || res == 5) break;
            }
            if (res != 1 && res != 2) {
                d.rejected++;
                continue;
            }
            d.runs++;
            const size_t k = task * 4 + size_t(h[3]);
            const double t = double(i + 1) * 0.02;
            if (d.best_time[k] == 0 || t < d.best_time[k]) d.best_time[k] = t;
            d.wires.insert(d.wires.end(), wires.begin(), wires.end());
            d.tasks.insert(d.tasks.end(), as.size(), uint16_t(task));
            d.actions.insert(d.actions.end(), as.begin(), as.end());
        }
        std::fclose(f);
    }
    return d;
}

struct Env {
    BikeSim sim;
    int task = 0, league = 0, steps = 0, idle = 0;
    float best_x = 0, prev_prog = 0, ep_return = 0;
    bool from_start = true;
    uint32_t rng = 1, episode = 0;
    Cond cond;
    StuntDetector det;
    BikeSim pending;
    bool has_pending = false;
    uint32_t pending_ep = 0;
    float pending_prog = 0;
};

struct Stats {
    std::atomic<uint64_t> episodes{0}, finishes{0}, crashes{0}, stuck{0}, start_eps{0}, start_fins{0}, stunt_pts{0};
    std::atomic<int64_t> ret_milli{0};
};

class Trainer {
public:
    Trainer(const Config& cfg, World& world) : cfg_(cfg), world_(world), pool_(8) {
        g_pool = &pool_;
        if (!cfg_.human.empty()) {
            demos_ = load_demos(cfg_.human, world_);
            size_t pairs = 0;
            for (double t : demos_.best_time) pairs += t > 0;
            std::printf("[vision] human runs: %zu verified by replay (%zu rejected), %zu track/league pairs, %zu imitation samples\n",
                        demos_.runs, demos_.rejected, pairs, demos_.actions.size());
        }
    }
    ~Trainer() { g_pool = nullptr; }

    void run() {
        ::mkdir(cfg_.out_dir.c_str(), 0755);
        const size_t N = cfg_.envs;
        w_.init(cfg_.arch, cfg_.seed * 7919u + 17u);
        disc_.init(cfg_.seed * 31u + 5u);
        const bool resumed = load_state();
        if (!resumed && !cfg_.grow_from.empty()) {
            const V::Weights src = V::load(cfg_.grow_from).back();
            w_ = V::grow(src, cfg_.arch, cfg_.seed * 7919u + 17u);
            std::printf("[vision] grew %s (fc %d-%d, vec %d, %d head) into fc %d-%d, vec %d, %d heads\n", cfg_.grow_from.c_str(), src.a.h1, src.a.h2,
                        src.a.vec, src.a.heads, w_.a.h1, w_.a.h2, w_.a.vec, w_.a.heads);
        } else if (!resumed && !cfg_.init.empty()) {
            w_ = V::load(cfg_.init).back();
            std::printf("[vision] initialized from %s\n", cfg_.init.c_str());
        }
        if (!resumed) {
            adam_.init(w_.tensors());
            ema_ = w_;
        }
        flavors_ = w_.a.heads > 1;
        if (flavors_ && cfg_.style_kick > 0) kick_styles();
        if (flavors_ && cfg_.copy_head_from >= 0 && cfg_.copy_head_to >= 0) copy_head(cfg_.copy_head_from, cfg_.copy_head_to);
        g_ = w_;
        gb_ = w_;
        pair_fr_.assign(world_.n_campaign * 4, 0.0f);
        if (resumed_fr_.size() == pair_fr_.size()) pair_fr_ = resumed_fr_;
        pair_starts_ = std::make_unique<std::atomic<uint32_t>[]>(pair_fr_.size());
        pair_fins_ = std::make_unique<std::atomic<uint32_t>[]>(pair_fr_.size());
        archive_.assign(pair_fr_.size(), std::vector<std::vector<BikeSim>>(NB));
        rebuild_sampler();
        compile();
        std::printf("[vision] params=%zu (conv %d-%d-%d, fc %d-%d, vec %d, %d heads) envs=%zu T=%zu mb=%zu, levels E/M/P x%.2f/%.2f/%.2f, %s, out=%s%s\n",
                    w_.params(), w_.a.c1, w_.a.c2, w_.a.c3, w_.a.h1, w_.a.h2, w_.a.vec, w_.a.heads, N, cfg_.T, cfg_.mb, cfg_.level_w[0],
                    cfg_.level_w[1], cfg_.level_w[2], flavors_ ? "flavors + styles" : "single policy", cfg_.out_dir.c_str(), resumed ? " (resumed)" : "");
        std::fflush(stdout);

        envs_.resize(N);
        wire_.assign(N * W2, 0);
        img_.assign(N * V::IMG, 0);
        vec_.assign(N * size_t(w_.a.vec), 0);
        out_.assign(N * V::OUT, 0);
        std::mt19937 seeder(cfg_.seed * 2654435761u + uint32_t(iter_));
        for (auto& e : envs_) e.rng = seeder() | 1u;
        pool_.parallel_for(N, [&](size_t s, size_t e) {
            for (size_t n = s; n < e; ++n) {
                spawn(envs_[n]);
                observe(n);
            }
        });
        const size_t S = cfg_.T * N;
        tw_.resize(S * W2);
        ttask_.resize(S);
        ta_.resize(S);
        td_.resize(S);
        tr_.resize(S);
        logp_.resize(S);
        val_.resize(S);
        adv_.resize(S);
        ret_.resize(S);

        const double budget = cfg_.mins * 60.0;
        const auto t0 = Clock::now();
        double t_last_log = elapsed_base_, t_last_eval = elapsed_base_;
        double roll_s = 0, upd_s = 0;
        float kl = 0, cf = 0, en = 0, vl = 0, sacc = 0;
        int nu = 0;
        uint64_t steps_at_log = total_steps_;
        if (elapsed_base_ == 0) do_eval(0.0, "init");
        while (!g_stop) {
            const double el = elapsed_base_ + std::chrono::duration<double>(Clock::now() - t0).count();
            if (el >= budget) break;
            const double frac = std::min(1.0, el / budget);
            const float lr = cfg_.lr + (cfg_.lr_final - cfg_.lr) * float(std::max(0.0, (frac - 0.5) / 0.5));
            const float ent = cfg_.ent + (cfg_.ent_final - cfg_.ent) * float(frac);
            const auto ta = Clock::now();
            rollout();
            commit_archive();
            update_pair_stats();
            const auto tb = Clock::now();
            if (flavors_) sacc += style_rewards();
            const auto us = update(lr, ent);
            for (size_t i = 0; i < ema_.tensors().size(); ++i) {
                auto& e = *ema_.tensors()[i];
                const auto& w = *w_.tensors()[i];
                for (size_t k = 0; k < e.size(); ++k) e[k] = cfg_.ema * e[k] + (1 - cfg_.ema) * w[k];
            }
            compile();
            const auto tc = Clock::now();
            roll_s += std::chrono::duration<double>(tb - ta).count();
            upd_s += std::chrono::duration<double>(tc - tb).count();
            kl += us[0];
            cf += us[1];
            en += us[2];
            vl += us[3];
            nu++;
            total_steps_ += S;
            ++iter_;
            const double el2 = elapsed_base_ + std::chrono::duration<double>(Clock::now() - t0).count();
            if (el2 - t_last_log >= 60.0) {
                const uint64_t eps = stats_.episodes.exchange(0), fins = stats_.finishes.exchange(0), crashes = stats_.crashes.exchange(0);
                const uint64_t stuck = stats_.stuck.exchange(0), se = stats_.start_eps.exchange(0), sf = stats_.start_fins.exchange(0);
                const double ret = stats_.ret_milli.exchange(0) / 1000.0;
                const uint64_t spts = stats_.stunt_pts.exchange(0);
                double lvl[3] = {0, 0, 0};
                for (size_t k = 0; k < pair_fr_.size(); ++k) lvl[world_.tasks[k / 4].level] += pair_fr_[k];
                std::printf("[%6.1fm it %5d] %.0fk steps/s (roll %.0f%%) | eps %llu fin %.1f%% crash %.1f%% stuck %.1f%% | start-fin %.1f%% | ret %.2f | kl %.4f clip %.3f ent %.3f vloss %.3f | lr %.1e | train-fr E %.0f M %.0f P %.0f /80 | stunts %.1f/ep | style-acc %.0f%% | human-agree %.0f%%\n",
                            el2 / 60.0, iter_, double(total_steps_ - steps_at_log) / std::max(1e-3, el2 - t_last_log) / 1e3,
                            100.0 * roll_s / std::max(1e-9, roll_s + upd_s), (unsigned long long)eps, 100.0 * fins / std::max<uint64_t>(1, eps),
                            100.0 * crashes / std::max<uint64_t>(1, eps), 100.0 * stuck / std::max<uint64_t>(1, eps),
                            100.0 * sf / std::max<uint64_t>(1, se), ret / std::max<uint64_t>(1, eps), kl / nu, cf / nu, en / nu, vl / nu, lr,
                            lvl[0], lvl[1], lvl[2], double(spts) / std::max<uint64_t>(1, eps), 100.0 * sacc / nu,
                            bc_seen_ ? 100.0 * double(bc_match_) / double(bc_seen_) : 0.0);
                bc_match_ = bc_seen_ = 0;
                std::fflush(stdout);
                t_last_log = el2;
                steps_at_log = total_steps_;
                roll_s = upd_s = 0;
                kl = cf = en = vl = sacc = 0;
                nu = 0;
            }
            if (el2 - t_last_eval >= cfg_.eval_every_s) {
                t_last_eval = el2;
                do_eval(el2, nullptr);
            }
        }
        do_eval(elapsed_base_ + std::chrono::duration<double>(Clock::now() - t0).count(), "final");
    }

private:
    const Config& cfg_;
    World& world_;
    ThreadPool pool_;
    V::Weights w_, g_, gb_, ema_;
    Adam adam_;
    Disc disc_;
    bool flavors_ = false;
    std::unique_ptr<V::AneNet> net_;
    std::vector<Env> envs_;
    std::vector<float> wire_, out_;
    std::vector<uint16_t> img_, vec_;
    std::vector<float> tw_, tr_, logp_, val_, adv_, ret_;
    std::vector<uint16_t> ttask_;
    std::vector<uint8_t> ta_, td_;
    std::vector<float> pair_fr_, resumed_fr_;
    std::unique_ptr<std::atomic<uint32_t>[]> pair_starts_, pair_fins_;
    std::vector<double> camp_cum_;
    std::vector<std::vector<std::vector<BikeSim>>> archive_;
    DemoSet demos_;
    Stats stats_;
    int iter_ = 0;
    uint64_t bc_match_ = 0, bc_seen_ = 0;
    uint64_t total_steps_ = 0;
    double elapsed_base_ = 0;
    double best_score_[4] = {-1, -1, -1, -1};
    std::mt19937 rng_{12345};

    // Style codes start out identical (their input weights are zero after grow()), so the
    // discriminator has nothing to tell apart and the style reward never varies. A small random
    // push per code on the first hidden layer gives each a slightly different ride to amplify.
    void kick_styles() {
        std::mt19937 rng(cfg_.seed * 977u + 3u);
        std::normal_distribution<float> nd(0.0f, cfg_.style_kick);
        const int first = w_.a.flat() + V::VEC + V::NP;
        for (int r = first; r < first + V::NZ; ++r)
            for (int c = 0; c < w_.a.h1; ++c) {
                const float d = nd(rng);
                w_.w1[size_t(r) * w_.a.h1 + c] += d;
                ema_.w1[size_t(r) * w_.a.h1 + c] += d;
            }
        std::printf("[vision] style kick: N(0, %.2f) added to the %d style-code input rows\n", cfg_.style_kick, V::NZ);
    }

    void copy_head(int from, int to) {
        for (V::Weights* w : {&w_, &ema_}) {
            const int O = w->a.out();
            for (int r = 0; r < w->a.h2; ++r)
                for (int j = 0; j < V::OUT; ++j) w->wo[size_t(r) * O + to * V::OUT + j] = w->wo[size_t(r) * O + from * V::OUT + j];
            for (int j = 0; j < V::OUT; ++j) w->bo[to * V::OUT + j] = w->bo[from * V::OUT + j];
        }
        std::printf("[vision] copied head %s into head %s\n", FLAVOR_NAMES[from], FLAVOR_NAMES[to]);
    }

    void compile() {
        net_.reset();
        net_ = std::make_unique<V::AneNet>(w_, ANE_B);
    }

    void rebuild_sampler() {
        camp_cum_.resize(pair_fr_.size());
        double acc = 0;
        for (size_t k = 0; k < pair_fr_.size(); ++k) {
            acc += LEAGUE_W[k % 4] * cfg_.level_w[world_.tasks[k / 4].level] * (cfg_.solved_floor + (1.0 - pair_fr_[k]));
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

    // Half the episodes ride one pure flavor, the rest a random mix (uniform on the simplex).
    Cond sample_cond(uint32_t& r) {
        if (!flavors_) return Cond{};
        const int nf = demos_.runs > 0 ? V::NP : V::NP - 1;
        Cond c;
        if (u01(r) < 0.5f) {
            c = Cond::pure(int(xs32(r) % uint32_t(nf)));
        } else {
            float s = 0;
            for (int k = 0; k < V::NP; ++k) {
                c.pers[k] = k < nf ? -std::log(std::max(1e-6f, u01(r))) : 0.0f;
                s += c.pers[k];
            }
            for (int k = 0; k < V::NP; ++k) c.pers[k] /= s;
        }
        c.style = int(xs32(r) % V::NZ);
        return c;
    }

    void spawn(Env& e) {
        uint32_t& r = e.rng;
        e.from_start = true;
        if (u01(r) < cfg_.proc_frac) {
            e.task = int(world_.n_campaign + xs32(r) % (world_.tasks.size() - world_.n_campaign));
            e.league = sample_league(r);
        } else {
            const double u = u01(r) * camp_cum_.back();
            const size_t k = std::min(camp_cum_.size() - 1, size_t(std::lower_bound(camp_cum_.begin(), camp_cum_.end(), u) - camp_cum_.begin()));
            e.task = int(k / 4);
            e.league = int(k % 4);
            const float snap_p = std::min(0.8f, cfg_.snap_frac + 0.3f * (1.0f - pair_fr_[k]));
            if (u01(r) < snap_p) {
                const auto& arch = archive_[k];
                int ne = 0, nonempty[NB];
                for (int b = 0; b < NB; ++b)
                    if (!arch[b].empty()) nonempty[ne++] = b;
                if (ne > 0) {
                    const int pick = u01(r) < cfg_.frontier_p ? nonempty[ne - 1 - int(xs32(r) % uint32_t(std::min(ne, 3)))] : nonempty[xs32(r) % ne];
                    const auto& bucket = arch[pick];
                    e.sim = bucket[xs32(r) % bucket.size()];
                    e.from_start = false;
                }
            }
        }
        if (e.from_start) {
            spawn_from_start(e.sim, world_.tasks[e.task].td, e.league);
            if (e.task < int(world_.n_campaign)) pair_starts_[e.task * 4 + e.league]++;
        }
        e.cond = sample_cond(r);
        e.det.reset();
        e.steps = 0;
        e.idle = 0;
        e.prev_prog = sim_progress(e.sim);
        e.best_x = lead_x(e.sim);
        e.ep_return = 0;
        e.episode++;
    }

    void observe(size_t n) {
        float* w = &wire_[n * W2];
        envs_[n].sim.extract_wire(w);
        envs_[n].cond.write(w);
        wire_to_input(*world_.tasks[envs_[n].task].td, w, w_.a.vec, &img_[n * V::IMG], &vec_[n * size_t(w_.a.vec)]);
    }

    void eval_group(size_t g) {
        const size_t half = cfg_.envs / 2, o = g * half;
        ane_eval(*net_, w_.a, &img_[o * V::IMG], &vec_[o * size_t(w_.a.vec)], &wire_[o * W2], W2, &out_[o * V::OUT], half, scratch_g_[g]);
    }
    std::vector<uint16_t> scratch_g_[2];

    // Per-flavor rewards for one step; the episode's reward is their personality-weighted mix.
    float reward(const Env& e, float dx, float prog, bool fin, bool crash, bool stuck, int stunt, float record) const {
        if (!flavors_) return 0.01f * dx - 0.001f + (fin ? 3.0f : 0.0f) - (crash ? 1.0f + 2.0f * prog : 0.0f) - (stuck ? 1.0f : 0.0f);
        const float st = stuck ? 1.0f : 0.0f;
        const float speed = 0.01f * dx - 0.004f + (fin ? 3.0f : 0.0f) - (crash ? 1.0f + 2.0f * prog : 0.0f) - st;
        const float chase = speed + record; // the human head chases the best verified human time
        const float safe = 0.01f * dx - 0.0005f + (fin ? 3.0f : 0.0f) - (crash ? 3.0f + 6.0f * prog : 0.0f) - st;
        const float stunt_r = 0.005f * dx - 0.001f + (fin ? 2.0f : 0.0f) - (crash ? 1.0f + 2.0f * prog : 0.0f) - st + 0.02f * float(stunt);
        const float* p = e.cond.pers;
        return p[V::SPEED] * (speed + 0.5f * record) + p[V::SAFE] * safe + p[V::STUNT] * stunt_r + p[V::HUMAN] * chase;
    }

    void step_env(size_t n, size_t t) {
        Env& e = envs_[n];
        const size_t slot = t * cfg_.envs + n;
        const float* o = &out_[n * V::OUT];
        float p[NA], mx = -1e30f;
        for (int j = 0; j < NA; ++j) mx = std::max(mx, o[j]);
        float sum = 0;
        for (int j = 0; j < NA; ++j) sum += (p[j] = std::exp(std::max(-30.0f, o[j] - mx)));
        float u = u01(e.rng) * sum;
        int a = NA - 1;
        for (int j = 0; j < NA; ++j) {
            u -= p[j];
            if (u <= 0) { a = j; break; }
        }
        std::memcpy(&tw_[slot * W2], &wire_[n * W2], W2 * sizeof(float));
        ttask_[slot] = uint16_t(e.task);
        ta_[slot] = uint8_t(a);
        logp_[slot] = std::log(std::max(1e-12f, p[a] / sum));
        val_[slot] = o[9];

        BikeSim& sim = e.sim;
        sim.prev_throttle = float(kActions[a][0]);
        sim.prev_lean = float(kActions[a][1]);
        sim.set_input(kActions[a][0], kActions[a][1]);
        const int res = sim.update_physics();
        e.steps++;
        const int stunt = (flavors_ && e.cond.pers[V::STUNT] > 0) ? e.det.step(sim) : 0;
        if (stunt) stats_.stunt_pts += uint64_t(stunt);
        const float prog = sim_progress(sim);
        const float dx = float((prog - e.prev_prog) * world_.tasks[e.task].len);
        e.prev_prog = prog;
        bool done = false, fin = false, crash = false, stuck = false;
        const bool camp = e.task < int(world_.n_campaign);
        if (res == 1 || res == 2) {
            fin = done = true;
            stats_.finishes++;
            if (e.from_start) {
                stats_.start_fins++;
                if (camp) pair_fins_[e.task * 4 + e.league]++;
            }
        } else if (res == 3 || res == 5) {
            crash = done = true;
            stats_.crashes++;
        } else {
            const float lx = lead_x(sim);
            if (lx > e.best_x + 1.0f) {
                e.best_x = lx;
                e.idle = 0;
            } else if (++e.idle > IDLE_LIMIT) {
                stuck = done = true;
                stats_.stuck++;
            }
            if (e.steps >= MAX_EP_STEPS) done = true;
        }
        // Finishing from the start line near the best human time on this track and league pays extra.
        float record = 0.0f;
        if (fin && e.from_start && camp && !demos_.best_time.empty()) {
            const double best = demos_.best_time[size_t(e.task) * 4 + size_t(e.league)];
            if (best > 0) record = cfg_.record_bonus * float(std::min(1.0, best / (double(e.steps + SETTLE_STEPS) * 0.02)));
        }
        const float r = reward(e, dx, prog, fin, crash, stuck, stunt, record);
        tr_[slot] = r;
        td_[slot] = done ? 1 : 0;
        e.ep_return += r;
        if (done) {
            stats_.episodes++;
            if (e.from_start) stats_.start_eps++;
            stats_.ret_milli += int64_t(e.ep_return * 1000.0f);
            spawn(e);
        }
        observe(n);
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
            eval_group(0); // the last one doubles as the bootstrap values for group 0
            pool_.wait_done();
        }
        eval_group(1);
    }

    void commit_archive() {
        for (auto& e : envs_) {
            if (e.has_pending && e.pending_ep == e.episode && e.task < int(world_.n_campaign)) {
                const size_t k = size_t(e.task) * 4 + size_t(e.league);
                auto& bucket = archive_[k][std::max(0, std::min(NB - 1, int(e.pending_prog * NB)))];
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
            const uint32_t s = pair_starts_[k].load(), f = pair_fins_[k].load();
            if (s >= 8) {
                pair_fr_[k] = 0.7f * pair_fr_[k] + 0.3f * std::min(1.0f, float(f) / float(s));
                pair_starts_[k] = 0;
                pair_fins_[k] = 0;
            }
        }
        rebuild_sampler();
    }

    // Trains the style discriminator on this rollout and adds the intrinsic reward
    // alpha * (log q(z | movement) + log NZ) to every transition. Returns discriminator accuracy.
    float style_rewards() {
        const size_t S = cfg_.T * cfg_.envs;
        const size_t n_train = std::min<size_t>(16384, S), mbd = 4096;
        std::vector<float> X(mbd * Disc::IN);
        std::vector<int> Z(mbd);
        float acc = 0;
        int nacc = 0;
        for (size_t b0 = 0; b0 + mbd <= n_train; b0 += mbd) {
            for (size_t j = 0; j < mbd; ++j) {
                const size_t i = rng_() % S;
                Disc::features(&tw_[i * W2], ta_[i], &X[j * Disc::IN]);
                Z[j] = style_of(&tw_[i * W2]);
            }
            acc += disc_.train(X.data(), Z.data(), mbd, 1e-3f);
            nacc++;
        }
        const float bonus0 = std::log(float(V::NZ));
        const size_t C = 8192;
        std::vector<float> Xc(C * Disc::IN), h, lp;
        for (size_t s0 = 0; s0 < S; s0 += C) {
            const size_t n = std::min(C, S - s0);
            for (size_t j = 0; j < n; ++j) Disc::features(&tw_[(s0 + j) * W2], ta_[s0 + j], &Xc[j * Disc::IN]);
            disc_.log_probs(Xc.data(), n, h, lp);
            for (size_t j = 0; j < n; ++j) {
                const float l = lp[j * V::NZ + style_of(&tw_[(s0 + j) * W2])];
                tr_[s0 + j] += cfg_.style_alpha * std::max(-3.0f, l + bonus0);
            }
        }
        return nacc ? acc / float(nacc) : 0.0f;
    }
    static int style_of(const float* wire) {
        for (int k = 0; k < V::NZ; ++k)
            if (wire[V::COND_OFF + V::NP + k] > 0.5f) return k;
        return 0;
    }

    void personality_of(const float* wire, float* w) const {
        float s = 0;
        for (int k = 0; k < w_.a.heads; ++k) s += (w[k] = std::max(0.0f, wire[V::COND_OFF + k]));
        for (int k = 0; k < w_.a.heads; ++k) w[k] = s > 0 ? w[k] / s : 1.0f / float(w_.a.heads);
        if (w_.a.heads == 1) w[0] = 1;
    }

    // Returns {kl, clipfrac, entropy, value loss}.
    std::array<float, 4> update(float lr, float ent_coef) {
        const size_t N = cfg_.envs, T = cfg_.T, S = T * N;
        const int H = w_.a.heads, O = w_.a.out(), VD = w_.a.vec;
        for (size_t n = 0; n < N; ++n) {
            float gae = 0, next_v = out_[n * V::OUT + 9];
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
        std::vector<uint32_t> order(S);
        for (size_t i = 0; i < S; ++i) order[i] = uint32_t(i);
        const size_t mb = std::min(cfg_.mb, S), C = std::min(cfg_.chunk, mb);
        std::vector<float> img(C * V::IMG), vec(C * size_t(VD)), dOut(C * size_t(O));
        V::Acts acts;
        double kl_s = 0, cf_s = 0, en_s = 0, vl_s = 0;
        int n_mb = 0;
        const bool do_bc = flavors_ && !demos_.actions.empty() && cfg_.bc > 0;
        for (int ep = 0; ep < cfg_.epochs; ++ep) {
            std::shuffle(order.begin(), order.end(), rng_);
            double ep_kl = 0;
            int ep_n = 0;
            for (size_t b0 = 0; b0 + mb <= S; b0 += mb) {
                double am = 0, as = 0;
                for (size_t j = 0; j < mb; ++j) am += adv_[order[b0 + j]];
                am /= double(mb);
                for (size_t j = 0; j < mb; ++j) {
                    const double d = adv_[order[b0 + j]] - am;
                    as += d * d;
                }
                const float astd = float(std::sqrt(as / double(mb))) + 1e-6f;
                zero(g_);
                double kl = 0, cf = 0, en = 0, vl = 0;
                const float inv = 1.0f / float(mb);
                for (size_t c0 = 0; c0 < mb; c0 += C) {
                    pool_.parallel_for(C, [&](size_t s, size_t e) {
                        for (size_t j = s; j < e; ++j) {
                            const size_t i = order[b0 + c0 + j];
                            const float* wire = &tw_[i * W2];
                            V::render_view(*world_.tasks[ttask_[i]].td, wire, &img[j * V::IMG]);
                            V::vec_from_wire(wire, VD, &vec[j * size_t(VD)]);
                        }
                    });
                    V::forward(w_, img.data(), vec.data(), C, acts, PAR);
                    for (size_t j = 0; j < C; ++j) {
                        const size_t i = order[b0 + c0 + j];
                        float wk[4];
                        personality_of(&tw_[i * W2], wk);
                        float lo[V::OUT] = {0};
                        for (int k = 0; k < H; ++k)
                            for (int q = 0; q < V::OUT; ++q) lo[q] += wk[k] * acts.out[j * size_t(O) + size_t(k) * V::OUT + q];
                        float mx = lo[0];
                        for (int k = 1; k < NA; ++k) mx = std::max(mx, lo[k]);
                        float p[NA], lp[NA], sum = 0, Hn = 0;
                        for (int k = 0; k < NA; ++k) sum += (p[k] = std::exp(lo[k] - mx));
                        const float lsum = std::log(sum);
                        for (int k = 0; k < NA; ++k) {
                            p[k] /= sum;
                            lp[k] = lo[k] - mx - lsum;
                            Hn -= p[k] * lp[k];
                        }
                        const int a = ta_[i];
                        const float A = (adv_[i] - float(am)) / astd;
                        const float logr = std::max(-20.0f, std::min(20.0f, lp[a] - logp_[i]));
                        const float ratio = std::exp(logr);
                        kl += (ratio - 1.0f) - logr;
                        const bool clipped = (A >= 0 && ratio > 1 + cfg_.clip) || (A < 0 && ratio < 1 - cfg_.clip);
                        if (clipped) cf += 1;
                        const float coef = clipped ? 0.0f : -A * ratio;
                        float dm[V::OUT];
                        for (int k = 0; k < NA; ++k) dm[k] = (coef * ((k == a ? 1.0f : 0.0f) - p[k]) + ent_coef * p[k] * (lp[k] + Hn)) * inv;
                        const float dv = lo[9] - ret_[i];
                        vl += dv * dv;
                        dm[9] = cfg_.vf_coef * std::max(-2.0f, std::min(2.0f, dv)) * inv;
                        en += Hn;
                        for (int k = 0; k < H; ++k)
                            for (int q = 0; q < V::OUT; ++q) dOut[j * size_t(O) + size_t(k) * V::OUT + q] = wk[k] * dm[q];
                    }
                    V::backward(w_, acts, dOut.data(), g_, PAR);
                }
                if (do_bc) add_imitation(img, vec, dOut, acts);
                adam_.apply(w_.tensors(), g_.tensors(), lr, 0.5f);
                kl_s += kl * inv;
                cf_s += cf * inv;
                en_s += en * inv;
                vl_s += vl * inv;
                ep_kl += kl * inv;
                ep_n++;
                n_mb++;
            }
            if (ep_n > 0 && ep_kl / ep_n > cfg_.target_kl) break;
        }
        const float n = float(std::max(1, n_mb));
        return {float(kl_s / n), float(cf_s / n), float(en_s / n), float(vl_s / n)};
    }

    // Imitation of verified human runs on the human head, its gradient norm held to bc_budget of the
    // RL gradient so it can never swamp reinforcement (the failure mode seen with planner demos).
    void add_imitation(std::vector<float>& img, std::vector<float>& vec, std::vector<float>& dOut, V::Acts& acts) {
        const size_t nbc = demos_.actions.size(), Cb = std::min(cfg_.bc_chunk, img.size() / V::IMG);
        const int O = w_.a.out(), VD = w_.a.vec;
        std::vector<uint32_t> pick(Cb);
        for (auto& x : pick) x = uint32_t(rng_() % nbc);
        pool_.parallel_for(Cb, [&](size_t s, size_t e) {
            for (size_t j = s; j < e; ++j) {
                const float* wire = &demos_.wires[size_t(pick[j]) * W2];
                V::render_view(*world_.tasks[demos_.tasks[pick[j]]].td, wire, &img[j * V::IMG]);
                V::vec_from_wire(wire, VD, &vec[j * size_t(VD)]);
            }
        });
        V::forward(w_, img.data(), vec.data(), Cb, acts, PAR);
        std::fill(dOut.begin(), dOut.begin() + Cb * size_t(O), 0.0f);
        const float invb = cfg_.bc / float(Cb);
        for (size_t j = 0; j < Cb; ++j) {
            const float* lo = acts.out.data() + j * size_t(O) + size_t(V::HUMAN) * V::OUT;
            float* d = dOut.data() + j * size_t(O) + size_t(V::HUMAN) * V::OUT;
            float mx = lo[0], sum = 0, p[NA];
            for (int k = 1; k < NA; ++k) mx = std::max(mx, lo[k]);
            for (int k = 0; k < NA; ++k) sum += (p[k] = std::exp(lo[k] - mx));
            const int a = demos_.actions[pick[j]];
            for (int k = 0; k < NA; ++k) d[k] = (p[k] / sum - (k == a ? 1.0f : 0.0f)) * invb;
            bc_match_ += (p[a] >= *std::max_element(p, p + NA)) ? 1 : 0;
            bc_seen_++;
        }
        zero(gb_);
        V::backward(w_, acts, dOut.data(), gb_, PAR);
        const double nrl = std::sqrt(sq_norm(g_)), nbcg = std::sqrt(sq_norm(gb_));
        const float s = nbcg > 0 ? float(std::min(1.0, cfg_.bc_budget * nrl / nbcg)) : 0.0f;
        auto gs = g_.tensors();
        auto bs = gb_.tensors();
        for (size_t t = 0; t < gs.size(); ++t)
            for (size_t k = 0; k < gs[t]->size(); ++k) (*gs[t])[k] += s * (*bs[t])[k];
    }

    void do_eval(double elapsed, const char* tag) {
        const auto t = Clock::now();
        V::AneNet net(ema_, ANE_B);
        char name[64];
        std::snprintf(name, sizeof(name), "ckpt_%05d.bin", iter_);
        V::save(cfg_.out_dir + "/" + name, {&ema_});
        const int nf = flavors_ ? (demos_.runs > 0 ? V::NP : V::NP - 1) : 1;
        for (int f = 0; f < nf; ++f) {
            const EvalResult r = evaluate(net, ema_.a, world_, pool_, Cond::pure(f));
            const double score = f == V::STUNT ? 0.5 * r.camp_fins + r.stunt_pts : r.score;
            const bool best = score > best_score_[f];
            if (best) {
                best_score_[f] = score;
                V::save(cfg_.out_dir + (flavors_ ? std::string("/best_") + FLAVOR_NAMES[f] + ".bin" : std::string("/best.bin")), {&ema_});
            }
            char label[128];
            std::snprintf(label, sizeof(label), "%s%s%s %.0fm it%d%s", tag ? tag : "", tag ? " " : "", flavors_ ? FLAVOR_NAMES[f] : "", elapsed / 60.0, iter_,
                          best ? " *best*" : "");
            print_eval(label, r, world_.n_campaign, world_.proc_eval.size());
            append_eval_json(cfg_.out_dir + "/evals.jsonl", name, flavors_ ? FLAVOR_NAMES[f] : "single", elapsed, total_steps_, r);
        }
        std::printf("        (%.1fs eval, EMA weights) -> %s/%s\n", std::chrono::duration<double>(Clock::now() - t).count(), cfg_.out_dir.c_str(), name);
        std::fflush(stdout);
        save_state(elapsed);
    }

    void save_state(double elapsed) {
        const std::string path = cfg_.out_dir + "/state.bin", tmp = path + ".tmp";
        FILE* f = std::fopen(tmp.c_str(), "wb");
        if (!f) return;
        const uint32_t magic = STATE_MAGIC;
        std::fwrite(&magic, 4, 1, f);
        w_.write(f, V::FMT_F32, true);
        ema_.write(f, V::FMT_F32, true);
        adam_.write(f);
        for (auto* t : disc_.tensors()) std::fwrite(t->data(), 4, t->size(), f);
        disc_.opt.write(f);
        const uint64_t meta[2] = {total_steps_, uint64_t(iter_)};
        std::fwrite(meta, 8, 2, f);
        std::fwrite(&elapsed, 8, 1, f);
        std::fwrite(best_score_, 8, 4, f);
        const uint32_t np = uint32_t(pair_fr_.size());
        std::fwrite(&np, 4, 1, f);
        std::fwrite(pair_fr_.data(), 4, np, f);
        std::fclose(f);
        std::rename(tmp.c_str(), path.c_str());
    }

    bool load_state() {
        const std::string path = cfg_.out_dir + "/state.bin";
        FILE* f = std::fopen(path.c_str(), "rb");
        if (!f) return false;
        uint32_t magic = 0;
        V::Weights w, e;
        bool ok = std::fread(&magic, 4, 1, f) == 1 && magic == STATE_MAGIC && w.read(f, V::FMT_F32, true) && e.read(f, V::FMT_F32, true);
        Adam ad;
        if (ok) {
            ad.init(w.tensors());
            ok = ad.read(f);
        }
        for (auto* t : disc_.tensors()) ok = ok && std::fread(t->data(), 4, t->size(), f) == t->size();
        ok = ok && disc_.opt.read(f);
        uint64_t meta[2]{};
        double el = 0, bs[4];
        uint32_t np = 0;
        ok = ok && std::fread(meta, 8, 2, f) == 2 && std::fread(&el, 8, 1, f) == 1 && std::fread(bs, 8, 4, f) == 4 && std::fread(&np, 4, 1, f) == 1;
        std::vector<float> fr(np);
        ok = ok && std::fread(fr.data(), 4, np, f) == np;
        std::fclose(f);
        if (!ok) {
            std::printf("[vision] ignoring unreadable %s\n", path.c_str());
            return false;
        }
        w_ = std::move(w);
        ema_ = std::move(e);
        adam_ = std::move(ad);
        total_steps_ = meta[0];
        iter_ = int(meta[1]);
        elapsed_base_ = el;
        std::copy(bs, bs + 4, best_score_);
        resumed_fr_ = std::move(fr);
        std::printf("[vision] resumed %s: iter %d, %.1f min, %.2fB steps\n", path.c_str(), iter_, el / 60.0, total_steps_ / 1e9);
        return true;
    }
};

// Checks the CPU forward pass against the ANE model, backward() against finite differences, and
// that grow() preserves the function, for both a plain and a conditioned multi-head net.
void self_test_arch(V::Arch a) {
    a.c1 = 8; a.c2 = 8; a.c3 = 8; a.h1 = 32; a.h2 = 16;
    if (std::getenv("GD_SELFTEST_OVERLAP")) a.l[0] = {4, 2, 1}, a.l[1] = {4, 2, 1}, a.l[2] = {4, 2, 1};
    V::Weights w;
    w.init(a, 77);
    for (auto* t : w.tensors())
        for (size_t i = 0; i < t->size(); ++i) (*t)[i] += 0.02f * std::sin(float(i) * 0.7f); // non-zero biases
    const size_t B = 3, O = size_t(a.out()), VD = size_t(a.vec);
    std::vector<float> img(B * V::IMG), vec(B * VD);
    for (size_t i = 0; i < img.size(); ++i) img[i] = float(_Float16(0.5f + 0.5f * std::sin(float(i) * 0.013f + std::cos(float(i) * 0.002f))));
    for (size_t i = 0; i < vec.size(); ++i) vec[i] = float(_Float16(std::cos(float(i) * 0.31f)));
    V::Acts acts;
    V::forward(w, img.data(), vec.data(), B, acts, V::serial_for);
    {
        V::Weights w16 = w; // the ANE computes with fp16 weights
        for (auto* t : w16.tensors())
            for (float& x : *t) x = float(_Float16(x));
        V::Acts a16;
        V::forward(w16, img.data(), vec.data(), B, a16, V::serial_for);
        V::AneNet net(w, 4);
        std::vector<uint16_t> i16(B * V::IMG), v16(B * VD), o16(B * O);
        for (size_t i = 0; i < i16.size(); ++i) i16[i] = f2h(img[i]);
        for (size_t i = 0; i < v16.size(); ++i) v16[i] = f2h(vec[i]);
        net.eval(i16.data(), v16.data(), o16.data(), B);
        float err = 0, mag = 0;
        for (size_t i = 0; i < o16.size(); ++i) {
            err = std::max(err, std::fabs(h2f(o16[i]) - a16.out[i]));
            mag = std::max(mag, std::fabs(a16.out[i]));
        }
        if (std::getenv("GD_SELFTEST")) std::printf("vec %d heads %d: ANE vs CPU max err %.4f (max |out| %.3f)\n", a.vec, a.heads, err, mag);
        if (err > 0.02f + 0.02f * mag) throw std::runtime_error("ANE vision net disagrees with CPU forward: " + std::to_string(err));
    }
    std::vector<float> R(B * O);
    for (size_t i = 0; i < R.size(); ++i) R[i] = std::sin(float(i) * 1.3f);
    V::Weights g = w;
    zero(g);
    V::backward(w, acts, R.data(), g, V::serial_for);
    auto loss = [&]() {
        V::Acts aa;
        V::forward(w, img.data(), vec.data(), B, aa, V::serial_for);
        double L = 0;
        for (size_t i = 0; i < R.size(); ++i) L += double(aa.out[i]) * R[i];
        return L;
    };
    auto ws = w.tensors();
    auto gs = g.tensors();
    int bad = 0, probes = 0;
    for (int t = 0; t < 12; ++t)
        for (int k = 0; k < 5; ++k) {
            const size_t idx = (size_t(k) * 7919u + size_t(t) * 104729u) % ws[t]->size();
            const float orig = (*ws[t])[idx];
            const float h = 2e-3f;
            (*ws[t])[idx] = orig + h;
            const double lp = loss();
            (*ws[t])[idx] = orig - h;
            const double lm = loss();
            (*ws[t])[idx] = orig;
            const double num = (lp - lm) / (2 * h), ana = (*gs[t])[idx];
            const double rel = std::fabs(num - ana) / std::max(0.05, std::fabs(num) + std::fabs(ana));
            probes++;
            if (rel > 0.05) bad++;
        }
    if (bad > 4) throw std::runtime_error("vision backward() fails finite differences on " + std::to_string(bad) + "/" + std::to_string(probes) + " probes");
}

void self_test() {
    V::Arch plain;
    self_test_arch(plain);
    V::Arch cond;
    cond.vec = V::VEC + V::COND;
    cond.heads = V::NP;
    self_test_arch(cond);
    // grow() keeps the function: a plain net and its grown, conditioned 4-head copy agree for any personality.
    V::Arch small;
    small.h1 = 32;
    small.h2 = 24;
    V::Weights src;
    src.init(small, 9);
    for (auto* t : src.tensors())
        for (size_t i = 0; i < t->size(); ++i) (*t)[i] += 0.03f * std::sin(float(i) * 0.9f);
    V::Arch big = small;
    big.h1 = 48;
    big.h2 = 40;
    big.vec = V::VEC + V::COND;
    big.heads = V::NP;
    const V::Weights grown = V::grow(src, big, 3);
    std::vector<float> img(2 * V::IMG), v72(2 * V::VEC), v84(2 * size_t(big.vec));
    for (size_t i = 0; i < img.size(); ++i) img[i] = 0.5f + 0.5f * std::sin(float(i) * 0.05f);
    for (size_t b = 0; b < 2; ++b)
        for (int i = 0; i < big.vec; ++i) {
            const float x = std::cos(float(b * 100 + size_t(i)) * 0.37f);
            v84[b * size_t(big.vec) + size_t(i)] = x;
            if (i < V::VEC) v72[b * V::VEC + size_t(i)] = x;
        }
    V::Acts a0, a1;
    V::forward(src, img.data(), v72.data(), 2, a0, V::serial_for);
    V::forward(grown, img.data(), v84.data(), 2, a1, V::serial_for);
    float err = 0;
    const float pers[4] = {0.1f, 0.2f, 0.3f, 0.4f};
    for (size_t b = 0; b < 2; ++b) {
        float mixed[V::OUT];
        V::mix_heads(&a1.out[b * size_t(big.out())], big.heads, pers, mixed);
        for (int j = 0; j < V::OUT; ++j) err = std::max(err, std::fabs(mixed[j] - a0.out[b * V::OUT + size_t(j)]));
    }
    if (err > 1e-4f) throw std::runtime_error("grow() changed the network's output: " + std::to_string(err));
}

int cmd_bench(const World& world, size_t C, V::Arch arch) {
    ThreadPool pool(8);
    g_pool = &pool;
    V::Weights w, g;
    w.init(arch, 5);
    g = w;
    const size_t O = size_t(arch.out()), VD = size_t(arch.vec);
    std::vector<float> wires(C * W2), img(C * V::IMG), vec(C * VD), dOut(C * O, 0.001f);
    BikeSim sim;
    spawn_from_start(sim, world.tasks[11].td, 2);
    for (size_t i = 0; i < C; ++i) sim.extract_wire(&wires[i * W2]);
    auto time = [&](const char* name, auto&& fn) {
        fn();
        const auto t = Clock::now();
        for (int r = 0; r < 5; ++r) fn();
        std::printf("  %-10s %8.2f ms\n", name, std::chrono::duration<double, std::milli>(Clock::now() - t).count() / 5);
    };
    V::Acts acts;
    time("render", [&] {
        PAR(C, [&](size_t a, size_t b) {
            for (size_t i = a; i < b; ++i) V::render_view(*world.tasks[11].td, &wires[i * W2], &img[i * V::IMG]);
        });
    });
    time("forward", [&] { V::forward(w, img.data(), vec.data(), C, acts, PAR); });
    time("backward", [&] { zero(g); V::backward(w, acts, dOut.data(), g, PAR); });
    V::AneNet net(w, ANE_B);
    std::vector<uint16_t> i16(ANE_B * V::IMG), v16(ANE_B * VD), o16(ANE_B * O);
    time("ane 512", [&] { net.eval(i16.data(), v16.data(), o16.data(), ANE_B); });
    time("compile", [&] { V::AneNet n2(w, ANE_B); });
    g_pool = nullptr;
    return 0;
}

int cmd_eval(const std::string& path, int tier, const World& world, int flavor) {
    auto tiers = V::load(path);
    ThreadPool pool(8);
    for (size_t t = 0; t < tiers.size(); ++t) {
        if (tier >= 0 && int(t) != tier) continue;
        V::AneNet net(tiers[t], ANE_B);
        const EvalResult r = evaluate(net, tiers[t].a, world, pool, Cond::pure(std::max(0, flavor)));
        char tag[48];
        std::snprintf(tag, sizeof(tag), "tier %zu%s%s", t, tiers[t].a.heads > 1 ? " " : "", tiers[t].a.heads > 1 ? FLAVOR_NAMES[std::max(0, flavor)] : "");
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

} // namespace

int main(int argc, char** argv) try {
    std::signal(SIGINT, on_signal);
    std::signal(SIGTERM, on_signal);
    Config cfg;
    std::string eval_path, build_out;
    std::vector<std::string> build_in;
    int eval_tier = -1, eval_flavor = 0;
    for (int i = 1; i < argc; ++i) {
        const std::string a = argv[i];
        auto next = [&]() -> std::string {
            if (i + 1 >= argc) throw std::runtime_error("missing value for " + a);
            return argv[++i];
        };
        if (a == "--mins") cfg.mins = std::stod(next());
        else if (a == "--convs") {
            int v[9];
            if (std::sscanf(next().c_str(), "%d/%d/%d,%d/%d/%d,%d/%d/%d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], &v[6], &v[7], &v[8]) != 9)
                throw std::runtime_error("--convs k/s/p,k/s/p,k/s/p");
            for (int k = 0; k < 3; ++k) cfg.arch.l[k] = {v[k * 3], v[k * 3 + 1], v[k * 3 + 2]};
        } else if (a == "--out") cfg.out_dir = next();
        else if (a == "--init") cfg.init = next();
        else if (a == "--grow-from") cfg.grow_from = next();
        else if (a == "--flavors") cfg.flavors = true;
        else if (a == "--envs") cfg.envs = std::stoul(next());
        else if (a == "--T") cfg.T = std::stoul(next());
        else if (a == "--mb") cfg.mb = std::stoul(next());
        else if (a == "--chunk") cfg.chunk = std::stoul(next());
        else if (a == "--epochs") cfg.epochs = std::stoi(next());
        else if (a == "--arch") {
            const std::string s = next();
            if (std::sscanf(s.c_str(), "%d,%d,%d,%d,%d", &cfg.arch.c1, &cfg.arch.c2, &cfg.arch.c3, &cfg.arch.h1, &cfg.arch.h2) != 5)
                throw std::runtime_error("--arch c1,c2,c3,h1,h2");
        } else if (a == "--lr") cfg.lr = std::stof(next());
        else if (a == "--lr-final") cfg.lr_final = std::stof(next());
        else if (a == "--ent") cfg.ent = std::stof(next());
        else if (a == "--ent-final") cfg.ent_final = std::stof(next());
        else if (a == "--gamma") cfg.gamma = std::stof(next());
        else if (a == "--proc-frac") cfg.proc_frac = std::stof(next());
        else if (a == "--snap-frac") cfg.snap_frac = std::stof(next());
        else if (a == "--level-weights") {
            if (std::sscanf(next().c_str(), "%f,%f,%f", &cfg.level_w[0], &cfg.level_w[1], &cfg.level_w[2]) != 3) throw std::runtime_error("--level-weights E,M,P");
        } else if (a == "--solved-floor") cfg.solved_floor = std::stof(next());
        else if (a == "--frontier") cfg.frontier_p = std::stof(next());
        else if (a == "--eval-every") cfg.eval_every_s = std::stod(next()) * 60.0;
        else if (a == "--seed") cfg.seed = uint32_t(std::stoul(next()));
        else if (a == "--ema") cfg.ema = std::stof(next());
        else if (a == "--style-alpha") cfg.style_alpha = std::stof(next());
        else if (a == "--style-kick") cfg.style_kick = std::stof(next());
        else if (a == "--human") cfg.human.push_back(next());
        else if (a == "--bc") cfg.bc = std::stof(next());
        else if (a == "--bc-budget") cfg.bc_budget = std::stof(next());
        else if (a == "--record-bonus") cfg.record_bonus = std::stof(next());
        else if (a == "--copy-head") {
            if (std::sscanf(next().c_str(), "%d:%d", &cfg.copy_head_from, &cfg.copy_head_to) != 2) throw std::runtime_error("--copy-head from:to");
        }
        else if (a == "--eval") eval_path = next();
        else if (a == "--tier") eval_tier = std::stoi(next());
        else if (a == "--flavor") {
            const std::string f = next();
            for (int k = 0; k < 4; ++k)
                if (f == FLAVOR_NAMES[k]) eval_flavor = k;
        } else if (a == "--build-tiers") {
            build_out = next();
            while (i + 1 < argc && argv[i + 1][0] != '-') build_in.push_back(argv[++i]);
        } else throw std::runtime_error("unknown argument " + a);
    }
    if (cfg.flavors) {
        cfg.arch.vec = V::VEC + V::COND;
        cfg.arch.heads = V::NP;
    }
    if (!build_out.empty()) {
        std::vector<V::Weights> tiers;
        for (const auto& in : build_in) tiers.push_back(V::load(in).back());
        std::vector<const V::Weights*> ptrs;
        for (const auto& t : tiers) ptrs.push_back(&t);
        V::save(build_out, ptrs, V::FMT_F16);
        std::printf("[tiers] wrote %zu vision tiers (fp16) -> %s\n", tiers.size(), build_out.c_str());
        return 0;
    }
    self_test();
    World world;
    world.load(cfg.pack0, cfg.pack1, 4242u);
    if (!eval_path.empty()) return cmd_eval(eval_path, eval_tier, world, eval_flavor);
    if (std::getenv("GD_BENCH")) return cmd_bench(world, cfg.chunk, cfg.arch);
    Trainer tr(cfg, world);
    tr.run();
    std::printf("[vision] done\n");
    return 0;
} catch (const std::exception& e) {
    std::fprintf(stderr, "FATAL: %s\n", e.what());
    return 1;
}
