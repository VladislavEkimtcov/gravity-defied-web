// ANE-native inference worker for the Gravity Defied AI Track Builder (`ANET` weights).
// Modes:
//   --probe [--weights <path>]
//   --generate <weights.bin> [--level 1] [--segs 64] [--temp 0.9] [--top-p 0.92]
//                            [--roughness 0.55] [--mean-dx 16] [--anchor-y 0] [--target-y 0]
//                            [--max-slope 0] [--seed 42] [--cpu]
//   --serve <weights.bin> [--cpu]
//
// In --serve mode, reads line-delimited JSON commands on stdin and emits one JSON line per reply:
//   {"cmd":"ping","id":1}
//   {"cmd":"gen","id":2,"level":1,"count":64,"anchorY":0,"targetY":0,"temp":0.9,"topP":0.92,
//    "roughness":0.55,"meanDx":16,"maxSlope":0,"seed":42,"seedDeltas":[[16,0],[12,4],...],
//    "difficulty":0.4}   (0..1; only difficulty-trained weights use it, see "difficulty" in the ready line)
//    "guidance":3        (how hard to push toward that difficulty; 1 = the model as trained)
//   {"cmd":"quit","id":3}
#include "ane_track_kernels.hpp"
#include <ane/ane.hpp>
#include <algorithm>
#include <chrono>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <memory>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

using namespace gd::track_ai;
using Clock = std::chrono::steady_clock;

namespace {

// Minimal dependency-free JSON field extractors for the flat --serve RPC protocol.
bool find_key(const std::string& line, const std::string& key, size_t& val_pos) {
    const std::string pat = "\"" + key + "\"";
    size_t p = line.find(pat);
    if (p == std::string::npos) return false;
    p = line.find(':', p + pat.size());
    if (p == std::string::npos) return false;
    ++p;
    while (p < line.size() && std::isspace(static_cast<unsigned char>(line[p]))) ++p;
    val_pos = p;
    return p < line.size();
}

std::string json_str(const std::string& line, const std::string& key, const std::string& fallback = "") {
    size_t p = 0;
    if (!find_key(line, key, p) || line[p] != '"') return fallback;
    ++p;
    std::string out;
    while (p < line.size() && line[p] != '"') {
        if (line[p] == '\\' && p + 1 < line.size()) ++p;
        out.push_back(line[p++]);
    }
    return out;
}

double json_num(const std::string& line, const std::string& key, double fallback) {
    size_t p = 0;
    if (!find_key(line, key, p)) return fallback;
    char* end = nullptr;
    const double v = std::strtod(line.c_str() + p, &end);
    return end == line.c_str() + p ? fallback : v;
}

std::vector<std::pair<int, int>> json_deltas(const std::string& line, const std::string& key) {
    std::vector<std::pair<int, int>> out;
    size_t p = 0;
    if (!find_key(line, key, p) || line[p] != '[') return out;
    ++p;
    while (p < line.size()) {
        while (p < line.size() && (std::isspace(static_cast<unsigned char>(line[p])) || line[p] == ',')) ++p;
        if (p >= line.size() || line[p] == ']') break;
        if (line[p] != '[') break;
        ++p;
        char* end1 = nullptr;
        long dx = std::strtol(line.c_str() + p, &end1, 10);
        if (end1 == line.c_str() + p) break;
        p = size_t(end1 - line.c_str());
        p = line.find(',', p);
        if (p == std::string::npos) break;
        ++p;
        char* end2 = nullptr;
        long dy = std::strtol(line.c_str() + p, &end2, 10);
        if (end2 == line.c_str() + p) break;
        p = size_t(end2 - line.c_str());
        p = line.find(']', p);
        if (p == std::string::npos) break;
        ++p;
        if (dx >= 1) {
            out.emplace_back(int(std::clamp(dx, 1L, 127L)), int(std::clamp(dy, -128L, 127L)));
        }
    }
    return out;
}

void write_gen_json(
    std::ostream& os,
    const std::string& id_raw,
    const std::vector<std::pair<int, int>>& deltas,
    double ms,
    const char* backend,
    int anchor_y
) {
    int cur_y = anchor_y;
    int total_dx = 0;
    os << "{";
    if (!id_raw.empty()) os << "\"id\":" << id_raw << ",";
    os << "\"backend\":\"" << backend << "\",\"ms\":" << ms << ",\"deltas\":[";
    for (size_t i = 0; i < deltas.size(); ++i) {
        if (i) os << ",";
        os << "[" << deltas[i].first << "," << deltas[i].second << "]";
        total_dx += deltas[i].first;
        cur_y += deltas[i].second;
    }
    os << "],\"totalDx\":" << total_dx << ",\"finalY\":" << cur_y << "}\n";
    os.flush();
}

int run_probe(const std::string& weights_path) {
    ane_topology topo{};
    ane_error err{};
    const ane_status st = ane_probe_topology(&topo, &err);
    const bool ane_ok = (st == ANE_OK);
    const bool weights_ok = !weights_path.empty() && is_anet_file(weights_path);
    std::printf("{\"ok\":%s,\"engines\":%u,\"cores\":%u,\"arch\":\"%s\",\"weightsOk\":%s,\"reason\":\"%s\"}\n",
                ane_ok ? "true" : "false",
                topo.engines, topo.cores, topo.architecture,
                weights_ok ? "true" : "false",
                ane_ok ? "" : err.message);
    return ane_ok ? 0 : 1;
}

class TrackBuilderRunner {
public:
    TrackBuilderRunner(const std::string& weights_path, bool force_cpu) : force_cpu_(force_cpu) {
        w_ = load_anet(weights_path);
        if (!force_cpu_) {
            ane_ = std::make_unique<AneTrackFrozenInfer>(w_);
        } else {
            cpu_ = std::make_unique<CpuLinearBackend>(1, w_.a);
        }
    }

    const char* backend_name() const { return ane_ ? "ane" : "cpu"; }
    bool takes_difficulty() const { return w_.a.cont_dim >= CONT_DIM; }

    std::vector<std::pair<int, int>> generate(const std::vector<std::pair<int, int>>& seed_deltas, const GenConfig& cfg) {
        if (ane_) {
            return generate_track_chunk(w_, seed_deltas, cfg, [&](const int* dx, const int* dy, const float* cont, float* h) {
                ane_->run_from_tokens(w_, dx, dy, cont, h);
            });
        }
        return generate_track_chunk(w_, seed_deltas, cfg, [&](const int* dx, const int* dy, const float* cont, float* h) {
            TrackBatch b;
            b.resize(1, w_.a.ctx_len);
            std::copy(dx, dx + w_.a.ctx_len, b.in_dx.begin());
            std::copy(dy, dy + w_.a.ctx_len, b.in_dy.begin());
            std::copy(cont, cont + size_t(w_.a.ctx_len) * CONT_DIM, b.in_cont.begin());
            forward_trunk(w_, b, *cpu_, cache_);
            std::copy(cache_.h_final.begin(), cache_.h_final.end(), h);
        });
    }

private:
    bool force_cpu_ = false;
    TrackWeights w_;
    std::unique_ptr<AneTrackFrozenInfer> ane_;
    std::unique_ptr<CpuLinearBackend> cpu_;
    ForwardCache cache_;
};

} // namespace

int main(int argc, char** argv) {
    try {
        if (argc < 2) {
            std::fprintf(stderr, "Usage: ane_track_builder_worker --probe | --generate <w.bin> ... | --serve <w.bin> [--cpu]\n");
            return 1;
        }
        const std::string mode = argv[1];
        if (mode == "--probe") {
            std::string wp;
            for (int i = 2; i + 1 < argc; ++i) {
                if (std::string(argv[i]) == "--weights") wp = argv[++i];
            }
            return run_probe(wp);
        }

        if (argc < 3) throw std::runtime_error("Missing weights path");
        const std::string weights_path = argv[2];
        bool force_cpu = false;
        GenConfig cfg;
        for (int i = 3; i < argc; ++i) {
            const std::string arg = argv[i];
            auto need = [&]() -> const char* {
                if (i + 1 >= argc) throw std::runtime_error("Missing arg for " + arg);
                return argv[++i];
            };
            if (arg == "--cpu") force_cpu = true;
            else if (arg == "--level") cfg.level = std::clamp(std::atoi(need()), 0, 2);
            else if (arg == "--segs") cfg.count = std::clamp(std::atoi(need()), 1, 2048);
            else if (arg == "--temp") cfg.temp = std::strtof(need(), nullptr);
            else if (arg == "--top-p") cfg.top_p = std::strtof(need(), nullptr);
            else if (arg == "--mean-dx") cfg.mean_dx = std::strtof(need(), nullptr);
            else if (arg == "--roughness") cfg.roughness = std::strtof(need(), nullptr);
            else if (arg == "--anchor-y") cfg.anchor_y = std::atoi(need());
            else if (arg == "--target-y") cfg.target_y = std::atoi(need());
            else if (arg == "--max-slope") cfg.max_slope = std::strtof(need(), nullptr);
            else if (arg == "--seed") cfg.seed = uint32_t(std::strtoul(need(), nullptr, 10));
            else if (arg == "--difficulty") cfg.difficulty = std::strtof(need(), nullptr);
            else if (arg == "--guidance") cfg.guidance = std::strtof(need(), nullptr);
            else throw std::runtime_error("Unknown arg: " + arg);
        }

        TrackBuilderRunner runner(weights_path, force_cpu);

        if (mode == "--generate") {
            const auto t0 = Clock::now();
            const auto deltas = runner.generate({}, cfg);
            const double ms = std::chrono::duration<double, std::milli>(Clock::now() - t0).count();
            write_gen_json(std::cout, "", deltas, ms, runner.backend_name(), cfg.anchor_y);
            return 0;
        }

        if (mode == "--serve") {
            std::printf("{\"ready\":true,\"backend\":\"%s\",\"compiles\":%u,\"difficulty\":%s}\n",
                        runner.backend_name(), AneCompileBudget::used(), runner.takes_difficulty() ? "true" : "false");
            std::fflush(stdout);
            std::string line;
            while (std::getline(std::cin, line)) {
                if (line.empty()) continue;
                const std::string cmd = json_str(line, "cmd");
                const long id_num = long(json_num(line, "id", 0));
                const std::string id_raw = std::to_string(id_num);
                if (cmd == "quit") {
                    std::printf("{\"id\":%s,\"ok\":true}\n", id_raw.c_str());
                    std::fflush(stdout);
                    break;
                }
                if (cmd == "ping") {
                    std::printf("{\"id\":%s,\"ok\":true,\"backend\":\"%s\"}\n", id_raw.c_str(), runner.backend_name());
                    std::fflush(stdout);
                    continue;
                }
                if (cmd == "gen") {
                    GenConfig g = cfg;
                    g.level = std::clamp(int(json_num(line, "level", g.level)), 0, 2);
                    g.count = std::clamp(int(json_num(line, "count", g.count)), 1, 512);
                    g.temp = float(json_num(line, "temp", g.temp));
                    g.top_p = float(json_num(line, "topP", g.top_p));
                    g.mean_dx = float(json_num(line, "meanDx", g.mean_dx));
                    g.roughness = float(json_num(line, "roughness", g.roughness));
                    g.anchor_y = int(json_num(line, "anchorY", g.anchor_y));
                    g.target_y = int(json_num(line, "targetY", g.target_y));
                    g.max_slope = float(json_num(line, "maxSlope", g.max_slope));
                    g.seed = uint32_t(json_num(line, "seed", g.seed));
                    g.difficulty = float(json_num(line, "difficulty", -1.0));
                    g.guidance = float(json_num(line, "guidance", g.guidance));
                    const auto seed_deltas = json_deltas(line, "seedDeltas");
                    const auto t0 = Clock::now();
                    const auto deltas = runner.generate(seed_deltas, g);
                    const double ms = std::chrono::duration<double, std::milli>(Clock::now() - t0).count();
                    write_gen_json(std::cout, id_raw, deltas, ms, runner.backend_name(), g.anchor_y);
                    continue;
                }
                std::printf("{\"id\":%s,\"error\":\"unknown command\"}\n", id_raw.c_str());
                std::fflush(stdout);
            }
            return 0;
        }

        throw std::runtime_error("Unknown mode: " + mode);
    } catch (const std::exception& e) {
        std::fprintf(stderr, "[ane_track_builder_worker] ERROR: %s\n", e.what());
        return 1;
    }
}
