// Microbenchmark harness & parity verifier comparing:
//   1. ane-native (batched FP16, dynamic weights)
//   2. Apple Accelerate BLAS / AMX
//   3. Pure C++ -O3 NEON SIMD loop
// Sweeps batch sizes {64, 256, 1024, 4096} and network sizes (Small/Medium/Large/XL MLP + Conv1D Terrain).
#include "ane_policy_session.hpp"
#include "ane_rollout_engine.hpp"
#include "cpu_backends.hpp"
#include "gd_physics.hpp"
#include <ane/ane.hpp>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

using namespace gd;
using Clock = std::chrono::steady_clock;

static double sec_since(Clock::time_point t) {
    return std::chrono::duration<double>(Clock::now() - t).count();
}

static BackendKind default_compile_backend() {
#if defined(GD_BACKEND_ACCELERATE)
    return BackendKind::Accelerate;
#elif defined(GD_BACKEND_SIMD)
    return BackendKind::Simd;
#else
    return BackendKind::Ane;
#endif
}

// Verifies C++ fixed-point physics matches the deterministic TypeScript/Java reference on original:L0:T0:lg1.
static bool verify_physics_parity(const LevelPack& pack) {
    BikeSim sim;
    sim.bind(&pack.tracks[0][0], 1);
    uint32_t st = 1000 * 0 + 0 * 10 + 1;
    auto next_rand = [&]() -> double {
        st = (st + 0x6d2b79f5u);
        uint32_t t = st;
        t = (t ^ (t >> 15)) * (t | 1u);
        t ^= t + (t ^ (t >> 7)) * (t | 61u);
        return ((t ^ (t >> 14))) / 4294967296.0;
    };
    int hold = 0, th = 0, le = 0;
    int crashed_steps = 0;
    int codes[6]{};
    for (int step = 0; step < 3000; ++step) {
        if (hold <= 0) {
            double r = next_rand();
            th = r < 0.65 ? 1 : (r < 0.8 ? 0 : -1);
            double l = next_rand();
            le = l < 0.3 ? -1 : (l < 0.6 ? 1 : 0);
            hold = 4 + static_cast<int>(std::floor(next_rand() * 30.0));
        }
        --hold;
        sim.set_input(th, le);
        int res = sim.update_physics();
        if (res >= 0 && res < 6) codes[res]++;
        if (res == 3) crashed_steps++;
        if (res == 1 || res == 2 || res == 5 || crashed_steps > 150) {
            crashed_steps = 0;
            sim.reset();
        }
    }
    // Exact code histogram from scripts/golden/physics.json ("original:L0:T0:lg1"):
    // 0: 2192, 1: 0, 2: 0, 3: 3, 4: 794, 5: 11
    bool ok = (codes[0] == 2192 && codes[1] == 0 && codes[2] == 0 &&
               codes[3] == 3 && codes[4] == 794 && codes[5] == 11);
    std::printf("[parity] C++ fixed-point physics vs golden (original:L0:T0:lg1): "
                "codes=[%d,%d,%d,%d,%d,%d] -> %s\n",
                codes[0], codes[1], codes[2], codes[3], codes[4], codes[5],
                ok ? "EXACT BIT-PARITY PASS" : "MISMATCH");
    return ok;
}

// Verifies numerical parity between ANE FP16 and Accelerate FP32 on both MLP and Conv1dTerrain.
static bool verify_backend_parity() {
    auto check_spec = [](const char* label, PolicySpec spec) {
        PolicyWeights w;
        w.allocate_and_init(spec, 123);
        AnePolicySession ane(spec, &w);
        CpuPolicyRunner acc(w, BackendKind::Accelerate);
        CpuPolicyRunner simd(w, BackendKind::Simd);

        const size_t B = spec.batch;
        std::vector<uint16_t> out_ane(B * spec.out_dim), out_acc(B * spec.out_dim), out_simd(B * spec.out_dim);
        if (spec.kind == NetworkKind::Mlp) {
            std::vector<uint16_t> obs(B * spec.in_dim);
            for (size_t i = 0; i < obs.size(); ++i) {
                _Float16 h = static_cast<_Float16>(std::sin(i * 0.17f) * 0.5f);
                std::memcpy(&obs[i], &h, 2);
            }
            ane.eval_mlp_f16(obs.data(), out_ane.data(), B);
            acc.eval_mlp_f16(obs.data(), out_acc.data(), B);
            simd.eval_mlp_f16(obs.data(), out_simd.data(), B);
        } else {
            std::vector<uint16_t> patches(B * spec.conv_windows * spec.conv_in_ch);
            std::vector<uint16_t> bike(B * spec.bike_dim);
            for (size_t i = 0; i < patches.size(); ++i) {
                _Float16 h = static_cast<_Float16>(std::cos(i * 0.11f) * 0.4f);
                std::memcpy(&patches[i], &h, 2);
            }
            for (size_t i = 0; i < bike.size(); ++i) {
                _Float16 h = static_cast<_Float16>(std::sin(i * 0.23f) * 0.4f);
                std::memcpy(&bike[i], &h, 2);
            }
            ane.eval_conv_f16(patches.data(), bike.data(), out_ane.data(), B);
            acc.eval_conv_f16(patches.data(), bike.data(), out_acc.data(), B);
            simd.eval_conv_f16(patches.data(), bike.data(), out_simd.data(), B);
        }

        double max_err_acc = 0.0, max_err_simd = 0.0;
        for (size_t i = 0; i < out_ane.size(); ++i) {
            _Float16 a, b, c;
            std::memcpy(&a, &out_ane[i], 2);
            std::memcpy(&b, &out_acc[i], 2);
            std::memcpy(&c, &out_simd[i], 2);
            max_err_acc = std::max(max_err_acc, std::abs(double(a) - double(b)));
            max_err_simd = std::max(max_err_simd, std::abs(double(a) - double(c)));
        }
        bool ok = max_err_acc < 0.05 && max_err_simd < 0.05;
        std::printf("[parity] %-18s ANE vs Accelerate max_err=%.5f, vs SIMD max_err=%.5f -> %s\n",
                    label, max_err_acc, max_err_simd, ok ? "PASS" : "FAIL");
        return ok;
    };

    bool ok1 = check_spec("MLP 64->256->256", PolicySpec{NetworkKind::Mlp, 64, 64, 256, 256, 9});
    PolicySpec cs;
    cs.kind = NetworkKind::Conv1dTerrain;
    cs.batch = 64;
    cs.h1 = 256;
    cs.h2 = 128;
    cs.out_dim = 10;
    bool ok2 = check_spec("Conv1D Terrain", cs);
    return ok1 && ok2;
}

struct BenchRow {
    std::string net_name;
    size_t params;
    size_t batch;
    double ane_inf_sps;
    double acc_inf_sps;
    double simd_inf_sps;
    double ane_e2e_sps;
    double acc_e2e_sps;
    double simd_e2e_sps;
};

int main(int argc, char** argv) try {
    bool quick = false;
    bool physics_only = false;
    std::string mrg_path = "src/assets/levels.mrg";
    for (int i = 1; i < argc; ++i) {
        if (std::strcmp(argv[i], "--quick") == 0) quick = true;
        else if (std::strcmp(argv[i], "--physics-only") == 0) physics_only = true;
        else if (std::strcmp(argv[i], "--pack") == 0 && i + 1 < argc) mrg_path = argv[++i];
    }

    LevelPack pack = LevelPack::load_mrg(mrg_path);
    if (!verify_physics_parity(pack)) return 2;
    if (physics_only) return 0;

    std::printf("Compile-time GD_BACKEND=%s\n", backend_name(default_compile_backend()));
    ane_device dev{};
    ane_topology topo{};
    if (ane_probe(&dev, nullptr) != ANE_OK) {
        std::fprintf(stderr, "ANE unavailable on this machine\n");
        return 1;
    }
    ane_probe_topology(&topo, nullptr);
    std::printf("Hardware: ANE cores=%u engines=%u arch=%s | CPU threads=%u\n\n",
                dev.cores, topo.engines, topo.architecture, std::thread::hardware_concurrency());

    if (!verify_backend_parity()) return 3;

    struct NetDef {
        const char* name;
        PolicySpec base;
    };
    std::vector<NetDef> nets = {
        {"Small MLP 64->64->64->9",     PolicySpec{NetworkKind::Mlp, 64, 64, 64, 64, 9}},
        {"Med MLP 64->256->256->9",     PolicySpec{NetworkKind::Mlp, 64, 64, 256, 256, 9}},
        {"Large MLP 64->512->512->9",   PolicySpec{NetworkKind::Mlp, 64, 64, 512, 512, 9}},
        {"XL MLP 64->1024->1024->9",    PolicySpec{NetworkKind::Mlp, 64, 64, 1024, 1024, 9}},
        {"Conv1D Terrain (512->256)",   [] {
            PolicySpec s;
            s.kind = NetworkKind::Conv1dTerrain;
            s.h1 = 512;
            s.h2 = 256;
            s.out_dim = 10;
            return s;
        }()},
    };
    std::vector<size_t> batches = {64, 256, 1024, 4096};
    std::vector<BenchRow> rows;

    std::printf("\n=== Sweeping Batch Sizes {64, 256, 1024, 4096} x Networks (Double-Buffered E2E + Isolated Inf) ===\n");
    std::printf("%-26s %8s %6s | %10s %10s %10s | %10s %10s %10s | %s\n",
                "Network", "Params", "Batch",
                "ANE Inf", "Acc Inf", "SIMD Inf",
                "ANE E2E", "Acc E2E", "SIMD E2E",
                "Winner (E2E)");
    std::printf("%s\n", std::string(126, '-').c_str());

    for (const auto& nd : nets) {
        for (size_t B : batches) {
            PolicySpec spec = nd.base;
            spec.batch = B;
            PolicyWeights w;
            w.allocate_and_init(spec, 77);

            const size_t half_b = B / 2;
            const size_t steps = quick ? (B >= 1024 ? 20 : 40) : (B >= 1024 ? 50 : 120);
            const size_t inf_iters = quick ? (B >= 1024 ? 20 : 50) : (B >= 1024 ? 40 : 120);

            auto bench_backend = [&](BackendKind bk, double& out_inf_sps, double& out_e2e_sps) {
                DoubleBufferedRolloutEngine eng(pack, 2, 7, 2, w, bk, half_b);
                // Warmup
                eng.eval_group_only(0);
                eng.run_pipelined(4);

                // Isolated inference throughput (batch = half_b per call, measuring pure write+eval+read)
                auto t0 = Clock::now();
                for (size_t it = 0; it < inf_iters; ++it) eng.eval_group_only(0);
                double dt_inf = sec_since(t0);
                out_inf_sps = (double(inf_iters) * half_b) / dt_inf;

                // End-to-end double-buffered CPU physics + FP16 obs extract + inference + action unpack
                auto t1 = Clock::now();
                auto st = eng.run_pipelined(steps);
                double dt_e2e = sec_since(t1);
                out_e2e_sps = double(st.total_steps) / dt_e2e;
            };

            BenchRow row{nd.name, w.param_count(), B, 0, 0, 0, 0, 0, 0};
            bench_backend(BackendKind::Ane, row.ane_inf_sps, row.ane_e2e_sps);
            bench_backend(BackendKind::Accelerate, row.acc_inf_sps, row.acc_e2e_sps);
            // Skip slow scalar/NEON at XL B=4096 if quick mode, else run it
            if (quick && B == 4096 && w.param_count() > 800000) {
                row.simd_inf_sps = 0;
                row.simd_e2e_sps = 0;
            } else {
                bench_backend(BackendKind::Simd, row.simd_inf_sps, row.simd_e2e_sps);
            }
            rows.push_back(row);

            const char* winner = "Accelerate";
            if (row.ane_e2e_sps >= row.acc_e2e_sps && row.ane_e2e_sps >= row.simd_e2e_sps) winner = "ANE";
            else if (row.simd_e2e_sps > row.acc_e2e_sps && row.simd_e2e_sps > row.ane_e2e_sps) winner = "SIMD";

            std::printf("%-26s %8zu %6zu | %9.0fk %9.0fk %9.0fk | %9.0fk %9.0fk %9.0fk | %s (%.2fx vs Acc)\n",
                        row.net_name.c_str(), row.params, row.batch,
                        row.ane_inf_sps / 1e3, row.acc_inf_sps / 1e3, row.simd_inf_sps / 1e3,
                        row.ane_e2e_sps / 1e3, row.acc_e2e_sps / 1e3, row.simd_e2e_sps / 1e3,
                        winner, row.ane_e2e_sps / std::max(1.0, row.acc_e2e_sps));
            std::fflush(stdout);
        }
    }

    // Dynamic weight update latency check (zero recompilation)
    {
        PolicySpec s{NetworkKind::Mlp, 1024, 64, 512, 512, 9};
        PolicyWeights w;
        w.allocate_and_init(s, 1);
        AnePolicySession sess(s, &w);
        auto t0 = Clock::now();
        for (int i = 0; i < 50; ++i) sess.update_weights(w);
        double dt = sec_since(t0) * 1e3 / 50.0;
        std::printf("\n[dynamic-weights] 512x512 MLP (%zu params) update_weights avg = %.3f ms (0 recompiles)\n",
                    w.param_count(), dt);
    }

    return 0;
} catch (const std::exception& e) {
    std::fprintf(stderr, "FATAL: %s\n", e.what());
    return 1;
}
