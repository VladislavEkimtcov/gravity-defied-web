// PPO trainer for the vision neural bots (`ANEV` weights, see gd_vision.hpp): the policy sees a
// rendered 4x32x64 image of its surroundings (terrain + the bike over its last 8 ticks) plus the
// 72-float body-sense vector, and runs on the Apple Neural Engine as a frozen-weight conv net that
// is recompiled (~25 ms) after every PPO update. Training (backprop) runs in fp32 on Accelerate.
//
//   vision_trainer --mins 720 --out runs/vision          train (resumes from <out>/state.bin)
//   vision_trainer --eval weights.bin [--tier k]         greedy evaluation of one or all tiers
//   vision_trainer --build-tiers out.bin a.bin b.bin ... stack the last tier of each file (fp16)
//
// Episodes start like a live bot spawn (30 zero-input settle ticks with the observation tracker
// running) or from a Go-Explore snapshot of a state the policy survived 64+ ticks past.
// Campaign (track, league) pairs are sampled by level weight x failure rate, and failing pairs
// restart near their frontier more often, which focuses training on the Medium and Pro tracks.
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

constexpr uint32_t STATE_MAGIC = 0x34544447u; // "GDT4"
constexpr int NA = 9;
constexpr int SETTLE_STEPS = 30;
constexpr int MAX_EP_STEPS = 6000;
constexpr int IDLE_LIMIT = 400;
constexpr int NB = 40;
constexpr int SNAPS_PER_BUCKET = 4;
constexpr double LEAGUE_W[4] = {0.24, 0.26, 0.28, 0.22};
constexpr size_t ANE_B = 512; // images per ANE evaluation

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

// Renders one wire into fp16 image + vector rows.
void wire_to_input(const TrackData& td, const float* wire, uint16_t* img16, uint16_t* vec16) {
    float img[V::IMG];
    V::render_view(td, wire, img);
    for (int i = 0; i < V::IMG; ++i) img16[i] = f2h(img[i]);
    for (int i = 0; i < V::VEC; ++i) vec16[i] = f2h(wire[V::VEC_OFF + i]);
}

// Batched ANE inference over n rows using a model compiled for ANE_B.
void ane_eval(V::AneNet& net, const uint16_t* img, const uint16_t* vec, uint16_t* out, size_t n) {
    for (size_t o = 0; o < n; o += net.batch()) {
        const size_t m = std::min(net.batch(), n - o);
        net.eval(img + o * V::IMG, vec + o * V::VEC, out + o * V::OUT, m);
    }
}

// ---------------------------------------------------------------- greedy evaluation (on the ANE, like live bots)

struct EvalResult {
    std::vector<float> prog, time_s;
    int fins_league[4]{}, fins_level[3]{};
    int camp_fins = 0, proc_fins = 0;
    double camp_prog = 0, proc_prog = 0, mean_time = 0, score = 0;
};

EvalResult evaluate(V::AneNet& net, const World& world, ThreadPool& pool) {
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
    std::vector<float> wires(N * V::WIRE);
    std::vector<uint16_t> img(N * V::IMG), vec(N * V::VEC), out(N * V::OUT);
    std::vector<size_t> idx;
    pool.parallel_for(N, [&](size_t s, size_t e) {
        for (size_t i = s; i < e; ++i) {
            spawn_from_start(eps[i].sim, eps[i].td, eps[i].league);
            eps[i].sim.extract_wire(&wires[i * V::WIRE]);
        }
    });
    for (int step = 0; step < MAX_EP_STEPS; ++step) {
        idx.clear();
        for (size_t i = 0; i < N; ++i)
            if (eps[i].active) idx.push_back(i);
        if (idx.empty()) break;
        const size_t M = idx.size();
        pool.parallel_for(M, [&](size_t s, size_t e) {
            for (size_t j = s; j < e; ++j)
                wire_to_input(*eps[idx[j]].td, &wires[idx[j] * V::WIRE], &img[j * V::IMG], &vec[j * V::VEC]);
        });
        ane_eval(net, img.data(), vec.data(), out.data(), M);
        pool.parallel_for(M, [&](size_t s, size_t e) {
            for (size_t j = s; j < e; ++j) {
                Ep& ep = eps[idx[j]];
                int a = 0;
                float best = h2f(out[j * V::OUT]);
                for (int k = 1; k < NA; ++k) {
                    float v = h2f(out[j * V::OUT + k]);
                    if (v > best) { best = v; a = k; }
                }
                ep.sim.prev_throttle = float(kActions[a][0]);
                ep.sim.prev_lean = float(kActions[a][1]);
                ep.sim.set_input(kActions[a][0], kActions[a][1]);
                const int res = ep.sim.update_physics();
                ep.steps++;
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
                ep.sim.extract_wire(&wires[idx[j] * V::WIRE]);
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
                tag, r.camp_fins, n_camp * 4, r.fins_level[0], r.fins_level[1], r.fins_level[2], r.fins_league[0], r.fins_league[1],
                r.fins_league[2], r.fins_league[3], r.camp_prog * 100, r.mean_time, r.proc_fins, n_proc, r.proc_prog * 100, r.score);
    std::fflush(stdout);
}

void append_eval_json(const std::string& path, const std::string& ckpt, double elapsed_s, uint64_t steps, const EvalResult& r) {
    FILE* f = std::fopen(path.c_str(), "a");
    if (!f) return;
    std::fprintf(f, "{\"ckpt\":\"%s\",\"elapsed_s\":%.0f,\"steps\":%llu,\"camp_fins\":%d,\"proc_fins\":%d,\"camp_prog\":%.4f,\"mean_time\":%.2f,\"score\":%.3f,\"fins_league\":[%d,%d,%d,%d],\"fins_level\":[%d,%d,%d],\"prog\":[",
                 ckpt.c_str(), elapsed_s, (unsigned long long)steps, r.camp_fins, r.proc_fins, r.camp_prog, r.mean_time, r.score,
                 r.fins_league[0], r.fins_league[1], r.fins_league[2], r.fins_league[3], r.fins_level[0], r.fins_level[1], r.fins_level[2]);
    for (size_t i = 0; i < r.prog.size(); ++i) std::fprintf(f, "%s%.3f", i ? "," : "", r.prog[i]);
    std::fprintf(f, "],\"time\":[");
    for (size_t i = 0; i < r.time_s.size(); ++i) std::fprintf(f, "%s%.2f", i ? "," : "", r.time_s[i]);
    std::fprintf(f, "]}\n");
    std::fclose(f);
}

// ---------------------------------------------------------------- optimizer

struct Adam {
    std::array<std::vector<float>, 12> m, v;
    uint64_t step = 0;
    void init(const V::Weights& w) {
        auto ts = w.tensors();
        for (int i = 0; i < 12; ++i) {
            m[i].assign(ts[i]->size(), 0.0f);
            v[i].assign(ts[i]->size(), 0.0f);
        }
        step = 0;
    }
    void apply(V::Weights& w, V::Weights& g, float lr, float max_norm) {
        auto ws = w.tensors();
        auto gs = g.tensors();
        double sq = 0;
        for (auto* t : gs)
            for (float x : *t) sq += double(x) * double(x);
        const float norm = float(std::sqrt(sq));
        float scale = norm > max_norm ? max_norm / norm : 1.0f;
        if (!std::isfinite(norm)) scale = 0.0f;
        ++step;
        const float b1 = 0.9f, b2 = 0.999f, eps = 1e-8f;
        const float slr = lr * std::sqrt(1.0f - std::pow(b2, float(step))) / (1.0f - std::pow(b1, float(step)));
        for (int i = 0; i < 12; ++i) {
            auto& p = *ws[i];
            auto& gr = *gs[i];
            const float wd = (i % 2 == 0) ? 1e-5f : 0.0f;
            PAR(p.size() / 1024 + 1, [&](size_t c0, size_t c1) {
                const size_t e = std::min(p.size(), c1 * 1024);
                for (size_t k = c0 * 1024; k < e; ++k) {
                    const float gk = gr[k] * scale;
                    m[i][k] = b1 * m[i][k] + (1 - b1) * gk;
                    v[i][k] = b2 * v[i][k] + (1 - b2) * gk * gk;
                    p[k] = std::max(-16.0f, std::min(16.0f, p[k] - slr * (m[i][k] / (std::sqrt(v[i][k]) + eps) + wd * p[k])));
                }
            });
        }
    }
};

void zero(V::Weights& g) {
    for (auto* t : g.tensors()) std::fill(t->begin(), t->end(), 0.0f);
}

// ---------------------------------------------------------------- trainer

struct Config {
    double mins = 60;
    std::string out_dir = "runs/vision", init;
    std::string pack0 = "src/assets/levels.mrg", pack1 = "src/assets/alt-career.mrg";
    size_t envs = 2048, T = 64, mb = 4096, chunk = 512;
    int epochs = 3;
    V::Arch arch;
    float lr = 3e-4f, lr_final = 3e-5f, ent = 0.01f, ent_final = 0.002f;
    float gamma = 0.995f, lam = 0.95f, clip = 0.2f, vf_coef = 0.5f, target_kl = 0.03f;
    float proc_frac = 0.08f, snap_frac = 0.4f;
    float level_w[3] = {0.35f, 1.5f, 2.5f};
    float solved_floor = 0.08f, frontier_p = 0.6f;
    double eval_every_s = 600;
    uint32_t seed = 1;
    // Planner demonstrations (scripts/planner_demos.mjs): restart states + imitation loss.
    std::vector<std::string> demos;
    float demo_spawn = 0.35f;            // share of a demo pair's snapshot spawns taken from demo states
    float bc = 1.0f, bc_final = 0.1f;    // imitation loss weight, annealed linearly over the run
    size_t bc_chunk = 512;               // imitation samples per minibatch
};

// One planner finishing run replayed in C++: the states along it and the planner's actions.
struct DemoSet {
    std::vector<std::vector<BikeSim>> states; // per campaign pair (task * 4 + league)
    std::vector<float> wires;                  // imitation samples: wire, task, action
    std::vector<uint16_t> tasks;
    std::vector<uint8_t> actions;
    size_t runs = 0, rejected = 0;
};

struct Env {
    BikeSim sim;
    int task = 0, league = 0, steps = 0, idle = 0;
    float best_x = 0, prev_prog = 0, ep_return = 0;
    bool from_start = true;
    uint32_t rng = 1, episode = 0;
    BikeSim pending;
    bool has_pending = false;
    uint32_t pending_ep = 0;
    float pending_prog = 0;
};

struct Stats {
    std::atomic<uint64_t> episodes{0}, finishes{0}, crashes{0}, stuck{0}, start_eps{0}, start_fins{0};
    std::atomic<int64_t> ret_milli{0};
};

// Replays every recorded planner run bit-exactly; runs that do not finish in C++ are rejected.
DemoSet load_demos(const std::vector<std::string>& files, const World& world) {
    DemoSet d;
    d.states.resize(world.n_campaign * 4);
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
            const size_t k = task * 4 + size_t(h[3]);
            BikeSim sim;
            sim.bind(world.tasks[task].td, h[3]);
            std::vector<BikeSim> states;
            std::vector<float> wires;
            std::vector<uint8_t> as;
            float wire[V::WIRE];
            int res = 0;
            for (size_t i = 0; i < acts.size(); ++i) {
                sim.extract_wire(wire);
                if (i >= size_t(SETTLE_STEPS)) {
                    wires.insert(wires.end(), wire, wire + V::WIRE);
                    as.push_back(acts[i]);
                    if (i % 8 == 0) states.push_back(sim);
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
            d.states[k].insert(d.states[k].end(), states.begin(), states.end());
            d.wires.insert(d.wires.end(), wires.begin(), wires.end());
            d.tasks.insert(d.tasks.end(), as.size(), uint16_t(task));
            d.actions.insert(d.actions.end(), as.begin(), as.end());
        }
        std::fclose(f);
    }
    return d;
}

class Trainer {
public:
    Trainer(const Config& cfg, World& world) : cfg_(cfg), world_(world), pool_(8) {
        g_pool = &pool_;
        if (!cfg_.demos.empty()) {
            demos_ = load_demos(cfg_.demos, world_);
            size_t pairs = 0;
            for (const auto& st : demos_.states) pairs += st.empty() ? 0 : 1;
            std::printf("[vision] planner demos: %zu finishing runs replayed (%zu rejected), %zu pairs, %zu imitation samples\n",
                        demos_.runs, demos_.rejected, pairs, demos_.actions.size());
        }
    }
    ~Trainer() { g_pool = nullptr; }

    void run() {
        ::mkdir(cfg_.out_dir.c_str(), 0755);
        const size_t N = cfg_.envs;
        w_.init(cfg_.arch, cfg_.seed * 7919u + 17u);
        adam_.init(w_);
        const bool resumed = load_state();
        if (!resumed && !cfg_.init.empty()) {
            w_ = V::load(cfg_.init).back();
            adam_.init(w_);
            std::printf("[vision] initialized from %s\n", cfg_.init.c_str());
        }
        g_ = w_;
        pair_fr_.assign(world_.n_campaign * 4, 0.0f);
        if (resumed_fr_.size() == pair_fr_.size()) pair_fr_ = resumed_fr_;
        pair_starts_ = std::make_unique<std::atomic<uint32_t>[]>(pair_fr_.size());
        pair_fins_ = std::make_unique<std::atomic<uint32_t>[]>(pair_fr_.size());
        archive_.assign(pair_fr_.size(), std::vector<std::vector<BikeSim>>(NB));
        rebuild_sampler();
        compile();
        std::printf("[vision] params=%zu (conv %d-%d-%d, fc %d-%d) envs=%zu T=%zu mb=%zu, levels E/M/P x%.2f/%.2f/%.2f frontier %.2f, out=%s%s\n",
                    w_.params(), w_.a.c1, w_.a.c2, w_.a.c3, w_.a.h1, w_.a.h2, N, cfg_.T, cfg_.mb, cfg_.level_w[0], cfg_.level_w[1],
                    cfg_.level_w[2], cfg_.frontier_p, cfg_.out_dir.c_str(), resumed ? " (resumed)" : "");
        std::fflush(stdout);

        envs_.resize(N);
        wire_.assign(N * V::WIRE, 0);
        img_.assign(N * V::IMG, 0);
        vec_.assign(N * V::VEC, 0);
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
        tw_.resize(S * V::WIRE);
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
        float kl = 0, cf = 0, en = 0, vl = 0;
        int nu = 0;
        uint64_t steps_at_log = total_steps_;
        if (elapsed_base_ == 0) do_eval(0.0, "init");
        while (!g_stop) {
            const double el = elapsed_base_ + std::chrono::duration<double>(Clock::now() - t0).count();
            if (el >= budget) break;
            const double frac = std::min(1.0, el / budget);
            const float lr = cfg_.lr + (cfg_.lr_final - cfg_.lr) * float(std::max(0.0, (frac - 0.5) / 0.5));
            const float ent = cfg_.ent + (cfg_.ent_final - cfg_.ent) * float(frac);
            const float bc_w = cfg_.bc + (cfg_.bc_final - cfg_.bc) * float(frac);
            const auto ta = Clock::now();
            rollout();
            commit_archive();
            update_pair_stats();
            const auto tb = Clock::now();
            const auto us = update(lr, ent, bc_w);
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
                double lvl[3] = {0, 0, 0};
                for (size_t k = 0; k < pair_fr_.size(); ++k) lvl[world_.tasks[k / 4].level] += pair_fr_[k];
                std::printf("[%6.1fm it %5d] %.0fk steps/s (roll %.0f%%) | eps %llu fin %.1f%% crash %.1f%% stuck %.1f%% | start-fin %.1f%% | ret %.2f | kl %.4f clip %.3f ent %.3f vloss %.3f | lr %.1e | train-fr E %.0f M %.0f P %.0f /80 | planner-agree %.0f%%\n",
                            el2 / 60.0, iter_, double(total_steps_ - steps_at_log) / std::max(1e-3, el2 - t_last_log) / 1e3,
                            100.0 * roll_s / std::max(1e-9, roll_s + upd_s), (unsigned long long)eps, 100.0 * fins / std::max<uint64_t>(1, eps),
                            100.0 * crashes / std::max<uint64_t>(1, eps), 100.0 * stuck / std::max<uint64_t>(1, eps),
                            100.0 * sf / std::max<uint64_t>(1, se), ret / std::max<uint64_t>(1, eps), kl / nu, cf / nu, en / nu, vl / nu, lr,
                            lvl[0], lvl[1], lvl[2], bc_seen_ ? 100.0 * double(bc_match_) / double(bc_seen_) : 0.0);
                bc_match_ = bc_seen_ = 0;
                std::fflush(stdout);
                t_last_log = el2;
                steps_at_log = total_steps_;
                roll_s = upd_s = 0;
                kl = cf = en = vl = 0;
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
    V::Weights w_, g_;
    Adam adam_;
    std::unique_ptr<V::AneNet> net_;
    std::vector<Env> envs_;
    std::vector<float> wire_;
    std::vector<uint16_t> img_, vec_, out_;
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
    double elapsed_base_ = 0, best_score_ = -1;
    std::mt19937 rng_{12345};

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
            const auto& dstates = demos_.states.empty() ? archive_[0][0] : demos_.states[k];
            if (!dstates.empty() && u01(r) < snap_p * cfg_.demo_spawn) {
                e.sim = dstates[xs32(r) % dstates.size()];
                e.from_start = false;
            } else if (u01(r) < snap_p) {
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
        e.steps = 0;
        e.idle = 0;
        e.prev_prog = sim_progress(e.sim);
        e.best_x = lead_x(e.sim);
        e.ep_return = 0;
        e.episode++;
    }

    void observe(size_t n) {
        float* w = &wire_[n * V::WIRE];
        envs_[n].sim.extract_wire(w);
        wire_to_input(*world_.tasks[envs_[n].task].td, w, &img_[n * V::IMG], &vec_[n * V::VEC]);
    }

    void eval_group(size_t g) {
        const size_t half = cfg_.envs / 2, o = g * half;
        ane_eval(*net_, &img_[o * V::IMG], &vec_[o * V::VEC], &out_[o * V::OUT], half);
    }

    void step_env(size_t n, size_t t) {
        Env& e = envs_[n];
        const size_t slot = t * cfg_.envs + n;
        float p[NA], mx = -1e30f;
        for (int j = 0; j < NA; ++j) {
            p[j] = h2f(out_[n * V::OUT + j]);
            mx = std::max(mx, p[j]);
        }
        float sum = 0;
        for (int j = 0; j < NA; ++j) {
            p[j] = std::exp(std::max(-30.0f, p[j] - mx));
            sum += p[j];
        }
        float u = u01(e.rng) * sum;
        int a = NA - 1;
        for (int j = 0; j < NA; ++j) {
            u -= p[j];
            if (u <= 0) { a = j; break; }
        }
        std::memcpy(&tw_[slot * V::WIRE], &wire_[n * V::WIRE], V::WIRE * sizeof(float));
        ttask_[slot] = uint16_t(e.task);
        ta_[slot] = uint8_t(a);
        logp_[slot] = std::log(std::max(1e-12f, p[a] / sum));
        val_[slot] = h2f(out_[n * V::OUT + 9]);

        BikeSim& sim = e.sim;
        sim.prev_throttle = float(kActions[a][0]);
        sim.prev_lean = float(kActions[a][1]);
        sim.set_input(kActions[a][0], kActions[a][1]);
        const int res = sim.update_physics();
        e.steps++;
        const float prog = sim_progress(sim);
        float r = 0.01f * float((prog - e.prev_prog) * world_.tasks[e.task].len) - 0.001f;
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

    // Returns {kl, clipfrac, entropy, value loss}.
    std::array<float, 4> update(float lr, float ent_coef, float bc_w) {
        const size_t N = cfg_.envs, T = cfg_.T, S = T * N;
        // GAE; out_ holds the values of the current (bootstrap) observations
        for (size_t n = 0; n < N; ++n) {
            float gae = 0, next_v = h2f(out_[n * V::OUT + 9]);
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
        std::vector<float> img(C * V::IMG), vec(C * V::VEC), dOut(C * V::OUT);
        V::Acts acts;
        double kl_s = 0, cf_s = 0, en_s = 0, vl_s = 0;
        int n_mb = 0;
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
                            const float* wire = &tw_[i * V::WIRE];
                            V::render_view(*world_.tasks[ttask_[i]].td, wire, &img[j * V::IMG]);
                            for (int k = 0; k < V::VEC; ++k) vec[j * V::VEC + k] = wire[V::VEC_OFF + k];
                        }
                    });
                    V::forward(w_, img.data(), vec.data(), C, acts, PAR);
                    for (size_t j = 0; j < C; ++j) {
                        const size_t i = order[b0 + c0 + j];
                        const float* lo = acts.out.data() + j * V::OUT;
                        float* d = dOut.data() + j * V::OUT;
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
                        for (int k = 0; k < NA; ++k) d[k] = (coef * ((k == a ? 1.0f : 0.0f) - p[k]) + ent_coef * p[k] * (lp[k] + H)) * inv;
                        const float dv = lo[9] - ret_[i];
                        vl += dv * dv;
                        d[9] = cfg_.vf_coef * std::max(-2.0f, std::min(2.0f, dv)) * inv;
                        en += H;
                    }
                    V::backward(w_, acts, dOut.data(), g_, PAR);
                }
                // Imitation of the physics-model planner on its own finishing runs.
                const size_t nbc = demos_.actions.size();
                if (nbc > 0 && bc_w > 0) {
                    const size_t Cb = std::min(cfg_.bc_chunk, C);
                    std::vector<uint32_t> pick(Cb);
                    for (auto& x : pick) x = uint32_t(rng_() % nbc);
                    pool_.parallel_for(Cb, [&](size_t s, size_t e) {
                        for (size_t j = s; j < e; ++j) {
                            const float* wire = &demos_.wires[size_t(pick[j]) * V::WIRE];
                            V::render_view(*world_.tasks[demos_.tasks[pick[j]]].td, wire, &img[j * V::IMG]);
                            for (int k = 0; k < V::VEC; ++k) vec[j * V::VEC + k] = wire[V::VEC_OFF + k];
                        }
                    });
                    V::forward(w_, img.data(), vec.data(), Cb, acts, PAR);
                    const float invb = bc_w / float(Cb);
                    for (size_t j = 0; j < Cb; ++j) {
                        const float* lo = acts.out.data() + j * V::OUT;
                        float* d = dOut.data() + j * V::OUT;
                        float mx = lo[0], sum = 0, p[NA];
                        for (int k = 1; k < NA; ++k) mx = std::max(mx, lo[k]);
                        for (int k = 0; k < NA; ++k) sum += (p[k] = std::exp(lo[k] - mx));
                        const int a = demos_.actions[pick[j]];
                        for (int k = 0; k < NA; ++k) d[k] = (p[k] / sum - (k == a ? 1.0f : 0.0f)) * invb;
                        bc_match_ += (p[a] / sum >= *std::max_element(p, p + NA) / sum) ? 1 : 0;
                        bc_seen_++;
                        d[9] = 0;
                    }
                    V::backward(w_, acts, dOut.data(), g_, PAR);
                }
                adam_.apply(w_, g_, lr, 0.5f);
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

    void do_eval(double elapsed, const char* tag) {
        const auto t = Clock::now();
        const EvalResult r = evaluate(*net_, world_, pool_);
        char name[64];
        std::snprintf(name, sizeof(name), "ckpt_%05d.bin", iter_);
        V::save(cfg_.out_dir + "/" + name, {&w_});
        const bool best = r.score > best_score_;
        if (best) {
            best_score_ = r.score;
            V::save(cfg_.out_dir + "/best.bin", {&w_});
        }
        char label[96];
        std::snprintf(label, sizeof(label), "%s %.0fm it%d%s", tag ? tag : "", elapsed / 60.0, iter_, best ? " *best*" : "");
        print_eval(label, r, world_.n_campaign, world_.proc_eval.size());
        std::printf("        (%.1fs eval) -> %s/%s\n", std::chrono::duration<double>(Clock::now() - t).count(), cfg_.out_dir.c_str(), name);
        std::fflush(stdout);
        append_eval_json(cfg_.out_dir + "/evals.jsonl", name, elapsed, total_steps_, r);
        save_state(elapsed);
    }

    void save_state(double elapsed) {
        const std::string path = cfg_.out_dir + "/state.bin", tmp = path + ".tmp";
        FILE* f = std::fopen(tmp.c_str(), "wb");
        if (!f) return;
        const uint32_t magic = STATE_MAGIC;
        std::fwrite(&magic, 4, 1, f);
        w_.write(f, V::FMT_F32);
        for (int i = 0; i < 12; ++i) {
            std::fwrite(adam_.m[i].data(), 4, adam_.m[i].size(), f);
            std::fwrite(adam_.v[i].data(), 4, adam_.v[i].size(), f);
        }
        const uint64_t meta[3] = {adam_.step, total_steps_, uint64_t(iter_)};
        std::fwrite(meta, 8, 3, f);
        std::fwrite(&elapsed, 8, 1, f);
        std::fwrite(&best_score_, 8, 1, f);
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
        V::Weights w;
        bool ok = std::fread(&magic, 4, 1, f) == 1 && magic == STATE_MAGIC && w.read(f, V::FMT_F32);
        Adam ad;
        if (ok) {
            ad.init(w);
            for (int i = 0; i < 12 && ok; ++i)
                ok = std::fread(ad.m[i].data(), 4, ad.m[i].size(), f) == ad.m[i].size() &&
                     std::fread(ad.v[i].data(), 4, ad.v[i].size(), f) == ad.v[i].size();
        }
        uint64_t meta[3]{};
        double el = 0, bs = -1;
        uint32_t np = 0;
        ok = ok && std::fread(meta, 8, 3, f) == 3 && std::fread(&el, 8, 1, f) == 1 && std::fread(&bs, 8, 1, f) == 1 && std::fread(&np, 4, 1, f) == 1;
        std::vector<float> fr(np);
        ok = ok && std::fread(fr.data(), 4, np, f) == np;
        std::fclose(f);
        if (!ok) {
            std::printf("[vision] ignoring unreadable %s\n", path.c_str());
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
        std::printf("[vision] resumed %s: iter %d, %.1f min, %.2fB steps, best score %.2f\n", path.c_str(), iter_, el / 60.0, total_steps_ / 1e9, bs);
        return true;
    }
};

// Checks the CPU forward pass against the ANE model, and backward() against finite differences.
void self_test() {
    V::Arch a;
    a.c1 = 8; a.c2 = 8; a.c3 = 8; a.h1 = 32; a.h2 = 16;
    if (std::getenv("GD_SELFTEST_OVERLAP")) a.l[0] = {4, 2, 1}, a.l[1] = {4, 2, 1}, a.l[2] = {4, 2, 1};
    V::Weights w;
    w.init(a, 77);
    for (auto* t : w.tensors())
        for (size_t i = 0; i < t->size(); ++i) (*t)[i] += 0.02f * std::sin(float(i) * 0.7f); // non-zero biases
    const size_t B = 3;
    std::vector<float> img(B * V::IMG), vec(B * V::VEC);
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
        std::vector<uint16_t> i16(B * V::IMG), v16(B * V::VEC), o16(B * V::OUT);
        for (size_t i = 0; i < i16.size(); ++i) i16[i] = f2h(img[i]);
        for (size_t i = 0; i < v16.size(); ++i) v16[i] = f2h(vec[i]);
        net.eval(i16.data(), v16.data(), o16.data(), B);
        float err = 0, mag = 0;
        for (size_t i = 0; i < o16.size(); ++i) {
            err = std::max(err, std::fabs(h2f(o16[i]) - a16.out[i]));
            mag = std::max(mag, std::fabs(a16.out[i]));
        }
        if (std::getenv("GD_SELFTEST")) std::printf("ANE vs CPU max err %.4f (max |out| %.3f)\n", err, mag);
        if (err > 0.02f + 0.02f * mag) throw std::runtime_error("ANE vision net disagrees with CPU forward: " + std::to_string(err));
    }
    std::vector<float> R(B * V::OUT);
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
            if (std::getenv("GD_SELFTEST")) std::printf("grad t=%d idx=%zu num=%.5f ana=%.5f rel=%.3f\n", t, idx, num, ana, rel);
            probes++;
            if (rel > 0.05) bad++;
        }
    if (bad > 4) throw std::runtime_error("vision backward() fails finite differences on " + std::to_string(bad) + "/" + std::to_string(probes) + " probes");
}

// Times each stage of one training chunk (render, forward, backward) and an ANE rollout batch.
int cmd_bench(const World& world, size_t C) {
    ThreadPool pool(8);
    g_pool = &pool;
    V::Weights w, g;
    w.init(V::Arch{}, 5);
    g = w;
    std::vector<float> wires(C * V::WIRE), img(C * V::IMG), vec(C * V::VEC), dOut(C * V::OUT, 0.001f);
    BikeSim sim;
    spawn_from_start(sim, world.tasks[11].td, 2);
    for (size_t i = 0; i < C; ++i) sim.extract_wire(&wires[i * V::WIRE]);
    auto time = [&](const char* name, auto&& fn) {
        fn();
        const auto t = Clock::now();
        for (int r = 0; r < 5; ++r) fn();
        std::printf("  %-10s %8.2f ms\n", name, std::chrono::duration<double, std::milli>(Clock::now() - t).count() / 5);
    };
    V::Acts acts;
    time("render", [&] {
        PAR(C, [&](size_t a, size_t b) {
            for (size_t i = a; i < b; ++i) V::render_view(*world.tasks[11].td, &wires[i * V::WIRE], &img[i * V::IMG]);
        });
    });
    time("forward", [&] { V::forward(w, img.data(), vec.data(), C, acts, PAR); });
    time("backward", [&] { zero(g); V::backward(w, acts, dOut.data(), g, PAR); });
    V::AneNet net(w, ANE_B);
    std::vector<uint16_t> i16(ANE_B * V::IMG), v16(ANE_B * V::VEC), o16(ANE_B * V::OUT);
    time("ane 512", [&] { net.eval(i16.data(), v16.data(), o16.data(), ANE_B); });
    time("compile", [&] { V::AneNet n2(w, ANE_B); });
    g_pool = nullptr;
    return 0;
}

int cmd_eval(const std::string& path, int tier, const World& world) {
    auto tiers = V::load(path);
    ThreadPool pool(8);
    for (size_t t = 0; t < tiers.size(); ++t) {
        if (tier >= 0 && int(t) != tier) continue;
        V::AneNet net(tiers[t], ANE_B);
        const EvalResult r = evaluate(net, world, pool);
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

} // namespace

int main(int argc, char** argv) try {
    std::signal(SIGINT, on_signal);
    std::signal(SIGTERM, on_signal);
    Config cfg;
    std::string eval_path, build_out;
    std::vector<std::string> build_in;
    int eval_tier = -1;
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
            for (int i = 0; i < 3; ++i) cfg.arch.l[i] = {v[i * 3], v[i * 3 + 1], v[i * 3 + 2]};
        }
        else if (a == "--out") cfg.out_dir = next();
        else if (a == "--init") cfg.init = next();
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
        else if (a == "--demos") cfg.demos.push_back(next());
        else if (a == "--demo-spawn") cfg.demo_spawn = std::stof(next());
        else if (a == "--bc") cfg.bc = std::stof(next());
        else if (a == "--bc-final") cfg.bc_final = std::stof(next());
        else if (a == "--eval") eval_path = next();
        else if (a == "--tier") eval_tier = std::stoi(next());
        else if (a == "--build-tiers") {
            build_out = next();
            while (i + 1 < argc && argv[i + 1][0] != '-') build_in.push_back(argv[++i]);
        } else throw std::runtime_error("unknown argument " + a);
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
    if (!eval_path.empty()) return cmd_eval(eval_path, eval_tier, world);
    if (std::getenv("GD_BENCH")) return cmd_bench(world, cfg.chunk);
    Trainer tr(cfg, world);
    tr.run();
    std::printf("[vision] done\n");
    return 0;
} catch (const std::exception& e) {
    std::fprintf(stderr, "FATAL: %s\n", e.what());
    return 1;
}
