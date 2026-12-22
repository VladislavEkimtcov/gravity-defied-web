// ANE-native trainer for the Gravity Defied AI Track Builder (`ANET` weights).
// Trains a causal Transformer over deduplicated real `.mrg` tracks (`GDTK` corpus built by
// scripts/build_track_corpus.mjs) using persistent dynamic-weight MIL kernels compiled once
// at startup (zero recompilations per step, zero CoreML).
//
// Usage (DO NOT run automatically; review first):
//   track_builder_trainer --selftest [--backend ane|cpu] [--no-ane-attn]
//   track_builder_trainer --corpus runs/track_builder/corpus.bin --out runs/track_builder --mins 60
//   track_builder_trainer --eval runs/track_builder/best.bin --corpus runs/track_builder/corpus.bin
//   track_builder_trainer --export-f16 out_f16.bin in_f32.bin
#include "ane_track_kernels.hpp"
#include <sys/stat.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

using namespace gd::track_ai;
using Clock = std::chrono::steady_clock;

namespace {

volatile std::sig_atomic_t g_stop = 0;
void on_signal(int) { g_stop = 1; }

constexpr uint32_t STATE_MAGIC = 0x31535447u; // "GTS1"

void ensure_dir(const std::string& dir) {
    std::string cur;
    for (size_t i = 0; i < dir.size(); ++i) {
        cur.push_back(dir[i]);
        if (dir[i] == '/' || i + 1 == dir.size()) {
            if (!cur.empty() && cur != "/") ::mkdir(cur.c_str(), 0755);
        }
    }
}

struct TrainConfig {
    std::string corpus_path = "runs/track_builder/corpus.bin";
    std::string out_dir = "runs/track_builder";
    std::string init_from;
    std::string difficulty_path;  // corpus difficulty labels (scripts/label_track_difficulty.ts)
    float label_dropout = 0.25f;
    float labeled_share = 0.0f;
    std::string eval_path;
    std::string export_dst;
    std::string export_src;
    bool selftest = false;
    bool use_ane = true;
    bool use_ane_attn = true;

    int mins = 0;
    uint64_t steps = 0;
    int batch_seq = 16;
    int grad_accum = 4;
    int ctx_len = DEFAULT_CTX;
    int d_model = DEFAULT_D_MODEL;
    int n_layers = DEFAULT_N_LAYERS;
    int n_heads = DEFAULT_N_HEADS;
    int d_ff = DEFAULT_D_FF;

    float lr = 3e-4f;
    float min_lr = 3e-5f;
    uint64_t warmup = 200;
    uint64_t total_steps = 50000;
    float beta1 = 0.9f;
    float beta2 = 0.95f;
    float eps = 1e-8f;
    float weight_decay = 0.01f;
    float clip_norm = 1.0f;
    float ema_decay = 0.995f;
    float loss_scale = 256.0f;
    float bos_prob = 0.25f;

    uint64_t eval_every = 250;
    uint64_t save_every = 500;
    uint64_t log_every = 20;
    int val_batches = 16;
    uint32_t seed = 1337;
};

struct TrainState {
    uint64_t step = 0;
    float loss_scale = 256.0f;
    uint32_t clean_steps = 0;
    float best_val_loss = 1e9f;
    uint32_t rng_state = 1337;
    uint64_t skipped_steps = 0;
};

void save_state(const std::string& path, const TrainState& st, const TrackWeights& w, const TrackWeights& ema, const AdamState& adam) {
    const std::string tmp = path + ".tmp";
    FILE* f = std::fopen(tmp.c_str(), "wb");
    if (!f) throw std::runtime_error("Cannot write trainer state: " + tmp);
    try {
        const uint32_t magic = STATE_MAGIC;
        const uint32_t ver = 1;
        const TrackArch& a = w.a;
        const uint32_t arch_hdr[11] = {
            uint32_t(a.ctx_len), uint32_t(a.d_model), uint32_t(a.n_layers),
            uint32_t(a.n_heads), uint32_t(a.d_ff), uint32_t(a.dx_bins),
            uint32_t(a.dy_bins), uint32_t(a.dx_emb), uint32_t(a.dy_emb),
            uint32_t(a.cont_dim), uint32_t(a.dy_hidden),
        };
        if (std::fwrite(&magic, 4, 1, f) != 1 || std::fwrite(&ver, 4, 1, f) != 1 ||
            std::fwrite(arch_hdr, 4, 11, f) != 11 ||
            std::fwrite(&st, sizeof(TrainState), 1, f) != 1 ||
            std::fwrite(&adam.step, sizeof(uint64_t), 1, f) != 1) {
            throw std::runtime_error("State header write failed");
        }
        auto dump = [&](const TrackWeights& tw) {
            for (const auto& ref : tw.const_tensor_refs()) write_tensor_stream(f, *ref.data, FMT_F32);
        };
        dump(w);
        dump(ema);
        dump(adam.m);
        dump(adam.v);
    } catch (...) {
        std::fclose(f);
        std::remove(tmp.c_str());
        throw;
    }
    if (std::fclose(f) != 0) {
        std::remove(tmp.c_str());
        throw std::runtime_error("State close failed");
    }
    if (std::rename(tmp.c_str(), path.c_str()) != 0)
        throw std::runtime_error("State rename failed");
}

bool load_state(const std::string& path, TrainState& st, TrackWeights& w, TrackWeights& ema, AdamState& adam) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    uint32_t magic = 0, ver = 0, ah[11]{};
    if (std::fread(&magic, 4, 1, f) != 1 || std::fread(&ver, 4, 1, f) != 1 ||
        std::fread(ah, 4, 11, f) != 11 || magic != STATE_MAGIC || ver != 1) {
        std::fclose(f);
        throw std::runtime_error("Corrupt trainer state header: " + path);
    }
    TrackArch a;
    a.ctx_len = int(ah[0]); a.d_model = int(ah[1]); a.n_layers = int(ah[2]);
    a.n_heads = int(ah[3]); a.d_ff = int(ah[4]); a.dx_bins = int(ah[5]);
    a.dy_bins = int(ah[6]); a.dx_emb = int(ah[7]); a.dy_emb = int(ah[8]);
    a.cont_dim = int(ah[9]); a.dy_hidden = int(ah[10]);
    if (std::fread(&st, sizeof(TrainState), 1, f) != 1 ||
        std::fread(&adam.step, sizeof(uint64_t), 1, f) != 1) {
        std::fclose(f);
        throw std::runtime_error("Truncated trainer state body: " + path);
    }
    try {
        w.allocate(a);
        ema.allocate(a);
        adam.m.allocate(a);
        adam.v.allocate(a);
        auto pull = [&](TrackWeights& tw) {
            for (auto& ref : tw.tensor_refs()) read_tensor_stream(f, *ref.data, FMT_F32);
        };
        pull(w);
        pull(ema);
        pull(adam.m);
        pull(adam.v);
    } catch (...) {
        std::fclose(f);
        throw;
    }
    std::fclose(f);
    return true;
}

float cosine_lr(uint64_t step, const TrainConfig& cfg) {
    if (step < cfg.warmup) return cfg.lr * float(step + 1) / float(std::max<uint64_t>(1, cfg.warmup));
    if (cfg.total_steps <= cfg.warmup) return cfg.min_lr;
    const double t = std::min(1.0, double(step - cfg.warmup) / double(cfg.total_steps - cfg.warmup));
    const double c = 0.5 * (1.0 + std::cos(PI_D * t));
    return float(cfg.min_lr + (cfg.lr - cfg.min_lr) * c);
}

LossStats evaluate_split(
    const TrackWeights& w,
    const TrackCorpus& corpus,
    LinearBackend& backend,
    ForwardCache& cache,
    int batch_seq,
    int val_batches,
    float bos_prob
) {
    LossStats acc;
    double sum_dx = 0.0, sum_dy = 0.0;
    int total_tok = 0;
    uint32_t rng = 0xC0FFEE12u;
    TrackBatch batch;
    TrackWeights dummy;
    const auto& split = corpus.val_indices.empty() ? corpus.train_indices : corpus.val_indices;
    for (int i = 0; i < val_batches; ++i) {
        // No difficulty labels at validation: the loss stays comparable with unconditioned (v1) models.
        fill_batch_from_corpus(corpus, split, batch_seq, w.a.ctx_len, bos_prob, rng, batch, 1.0f);
        const LossStats s = forward_backward(w, batch, backend, cache, dummy, 1, 1.0f, false);
        sum_dx += double(s.dx_loss) * double(s.valid_tokens);
        sum_dy += double(s.dy_loss) * double(s.valid_tokens);
        total_tok += s.valid_tokens;
    }
    if (total_tok > 0) {
        acc.dx_loss = float(sum_dx / double(total_tok));
        acc.dy_loss = float(sum_dy / double(total_tok));
        acc.total = acc.dx_loss + acc.dy_loss;
        acc.valid_tokens = total_tok;
    }
    return acc;
}

/**
 * Does the model use the difficulty input? The loss on the labeled segments only (same windows each
 * time) with no difficulty given, with the true one, and with the opposite one (1 - d). A model that
 * learned the input does better with the true one than with none, and worse with the opposite.
 */
void evaluate_labels(const TrackWeights& w, const TrackCorpus& corpus, LinearBackend& backend, int batch_seq, int val_batches, float bos_prob) {
    if (w.a.cont_dim < CONT_DIM) {
        std::printf("[eval-labels] these weights take no difficulty\n");
        return;
    }
    ForwardCache cache;
    TrackBatch batch;
    TrackWeights dummy;
    uint32_t rng = 0xD1FFu;
    const auto& split = corpus.val_indices.empty() ? corpus.train_indices : corpus.val_indices;
    double sum[3] = {0, 0, 0};           // unknown, true, opposite; token-weighted
    std::vector<double> gain[2];         // per batch: unknown - true, opposite - true
    int toks = 0;
    for (int i = 0; i < val_batches; ++i) {
        fill_batch_from_corpus(corpus, split, batch_seq, w.a.ctx_len, bos_prob, rng, batch, 0.0f);
        const size_t n = size_t(batch_seq) * size_t(w.a.ctx_len);
        std::vector<float> d(n, -1.0f);
        int known = 0;
        for (size_t t = 0; t < n; ++t) {
            const float* c = batch.in_cont.data() + t * CONT_DIM;
            if (batch.mask[t] > 0.0f && c[17] > 0.5f) { d[t] = c[16]; ++known; }
            else batch.mask[t] = 0.0f;
        }
        if (known == 0) continue;
        double loss[3];
        for (int m = 0; m < 3; ++m) {
            for (size_t t = 0; t < n; ++t) {
                float* c = batch.in_cont.data() + t * CONT_DIM;
                c[16] = (m == 0 || d[t] < 0.0f) ? 0.0f : (m == 1 ? d[t] : 1.0f - d[t]);
                c[17] = (m == 0 || d[t] < 0.0f) ? 0.0f : 1.0f;
            }
            const LossStats s = forward_backward(w, batch, backend, cache, dummy, 1, 1.0f, false);
            loss[m] = double(s.dx_loss) + double(s.dy_loss);
            sum[m] += loss[m] * known;
        }
        gain[0].push_back(loss[0] - loss[1]);
        gain[1].push_back(loss[2] - loss[1]);
        toks += known;
    }
    if (toks == 0) {
        std::printf("[eval-labels] no labeled segments in the val split\n");
        return;
    }
    double se[2];
    for (int g = 0; g < 2; ++g) {
        double m = 0, v = 0;
        for (double x : gain[g]) m += x;
        m /= double(gain[g].size());
        for (double x : gain[g]) v += (x - m) * (x - m);
        se[g] = gain[g].size() > 1 ? std::sqrt(v / double(gain[g].size() - 1) / double(gain[g].size())) : 0.0;
    }
    std::printf("[eval-labels] %d labeled segments: loss %.4f with no difficulty, %.4f with the true one (gain %.4f +- %.4f), "
                "%.4f with the opposite one (%.4f +- %.4f worse than true)\n",
                toks, sum[0] / toks, sum[1] / toks, (sum[0] - sum[1]) / toks, se[0],
                sum[2] / toks, (sum[2] - sum[1]) / toks, se[1]);
}

std::unique_ptr<LinearBackend> make_backend(const TrainConfig& cfg, const TrackArch& arch) {
    if (cfg.use_ane) {
        return std::make_unique<AneTrackTrainEngine>(cfg.batch_seq, arch, cfg.use_ane_attn);
    }
    return std::make_unique<CpuLinearBackend>(cfg.batch_seq, arch);
}

void print_usage() {
    std::printf(
        "track_builder_trainer options:\n"
        "  --corpus <path>        GDTK corpus path (default: runs/track_builder/corpus.bin)\n"
        "  --out <dir>            Output/checkpoint dir (default: runs/track_builder)\n"
        "  --mins <N>             Target wall minutes (resumes from <out>/state.bin)\n"
        "  --steps <N>            Target optimizer steps (alternative to --mins)\n"
        "  --batch-seq <B>        Sequences per ANE micro-batch (default: 16)\n"
        "  --grad-accum <K>       Micro-batches per optimizer step (default: 4)\n"
        "  --ctx <S>              Context length in segments (default: 64)\n"
        "  --d-model <D>          Model width (default: 256)\n"
        "  --layers <L>           Transformer layers (default: 4)\n"
        "  --heads <H>            Attention heads (default: 4)\n"
        "  --d-ff <F>             FFN width (default: 512)\n"
        "  --lr <float>           Peak learning rate (default: 3e-4)\n"
        "  --min-lr <float>       Cosine floor LR (default: 3e-5)\n"
        "  --warmup <steps>       Linear warmup steps (default: 200)\n"
        "  --total-steps <steps>  Cosine horizon (default: 50000)\n"
        "  --loss-scale <float>   Initial dynamic FP16 loss scale (default: 256)\n"
        "  --bos-prob <float>     Fraction of BOS start-of-track windows (default: 0.25)\n"
        "  --backend ane|cpu      Compute backend (default: ane)\n"
        "  --no-ane-attn          Run causal attention forward in fp32 CPU instead of ANE\n"
        "  --eval-every <steps>   Validation interval (default: 250)\n"
        "  --save-every <steps>   State checkpoint interval (default: 500)\n"
        "  --val-batches <N>      Validation micro-batches (default: 16)\n"
        "  --seed <u32>           PRNG seed (default: 1337)\n"
        "  --init-from <file>     Warm-start weights from ANET file (fresh optimizer)\n"
        "  --difficulty <file>    Bot difficulty labels (scripts/label_track_difficulty.ts) to condition on\n"
        "  --label-dropout <f>    Share of labeled windows fed as unknown (default: 0.25)\n"
        "  --labeled-share <f>    Share of samples placed on labeled windows (default: 0; for sparse labels)\n"
        "  --selftest             Run vocab, finite-diff, and ANE-vs-CPU parity checks\n"
        "  --eval <weights.bin>   Evaluate validation loss of an ANET file and exit\n"
        "  --export-f16 <dst> <src> Convert fp32 ANET checkpoint to compact fp16\n"
    );
}

TrainConfig parse_args(int argc, char** argv) {
    TrainConfig c;
    auto need = [&](int& i, const char* flag) -> const char* {
        if (i + 1 >= argc) throw std::runtime_error(std::string("Missing value for ") + flag);
        return argv[++i];
    };
    for (int i = 1; i < argc; ++i) {
        const std::string arg = argv[i];
        if (arg == "--help" || arg == "-h") { print_usage(); std::exit(0); }
        else if (arg == "--corpus") c.corpus_path = need(i, "--corpus");
        else if (arg == "--out") c.out_dir = need(i, "--out");
        else if (arg == "--mins") c.mins = std::atoi(need(i, "--mins"));
        else if (arg == "--steps") c.steps = uint64_t(std::strtoull(need(i, "--steps"), nullptr, 10));
        else if (arg == "--batch-seq") c.batch_seq = std::atoi(need(i, "--batch-seq"));
        else if (arg == "--grad-accum") c.grad_accum = std::atoi(need(i, "--grad-accum"));
        else if (arg == "--ctx") c.ctx_len = std::atoi(need(i, "--ctx"));
        else if (arg == "--d-model") c.d_model = std::atoi(need(i, "--d-model"));
        else if (arg == "--layers") c.n_layers = std::atoi(need(i, "--layers"));
        else if (arg == "--heads") c.n_heads = std::atoi(need(i, "--heads"));
        else if (arg == "--d-ff") c.d_ff = std::atoi(need(i, "--d-ff"));
        else if (arg == "--lr") c.lr = std::strtof(need(i, "--lr"), nullptr);
        else if (arg == "--min-lr") c.min_lr = std::strtof(need(i, "--min-lr"), nullptr);
        else if (arg == "--warmup") c.warmup = uint64_t(std::strtoull(need(i, "--warmup"), nullptr, 10));
        else if (arg == "--total-steps") c.total_steps = uint64_t(std::strtoull(need(i, "--total-steps"), nullptr, 10));
        else if (arg == "--weight-decay") c.weight_decay = std::strtof(need(i, "--weight-decay"), nullptr);
        else if (arg == "--clip-norm") c.clip_norm = std::strtof(need(i, "--clip-norm"), nullptr);
        else if (arg == "--ema") c.ema_decay = std::strtof(need(i, "--ema"), nullptr);
        else if (arg == "--loss-scale") c.loss_scale = std::strtof(need(i, "--loss-scale"), nullptr);
        else if (arg == "--bos-prob") c.bos_prob = std::strtof(need(i, "--bos-prob"), nullptr);
        else if (arg == "--eval-every") c.eval_every = uint64_t(std::strtoull(need(i, "--eval-every"), nullptr, 10));
        else if (arg == "--save-every") c.save_every = uint64_t(std::strtoull(need(i, "--save-every"), nullptr, 10));
        else if (arg == "--log-every") c.log_every = uint64_t(std::strtoull(need(i, "--log-every"), nullptr, 10));
        else if (arg == "--val-batches") c.val_batches = std::atoi(need(i, "--val-batches"));
        else if (arg == "--seed") c.seed = uint32_t(std::strtoul(need(i, "--seed"), nullptr, 10));
        else if (arg == "--init-from") c.init_from = need(i, "--init-from");
        else if (arg == "--difficulty") c.difficulty_path = need(i, "--difficulty");
        else if (arg == "--labeled-share") c.labeled_share = std::strtof(need(i, "--labeled-share"), nullptr);
        else if (arg == "--label-dropout") c.label_dropout = std::strtof(need(i, "--label-dropout"), nullptr);
        else if (arg == "--eval") c.eval_path = need(i, "--eval");
        else if (arg == "--no-ane-attn") c.use_ane_attn = false;
        else if (arg == "--selftest") c.selftest = true;
        else if (arg == "--backend") {
            const std::string b = need(i, "--backend");
            if (b == "ane") c.use_ane = true;
            else if (b == "cpu") c.use_ane = false;
            else throw std::runtime_error("Unknown --backend: " + b);
        } else if (arg == "--export-f16") {
            c.export_dst = need(i, "--export-f16");
            c.export_src = need(i, "--export-f16 (src)");
        } else {
            throw std::runtime_error("Unknown flag: " + arg);
        }
    }
    if (c.batch_seq < 1 || c.grad_accum < 1) throw std::runtime_error("batch-seq and grad-accum must be >= 1");
    return c;
}

} // namespace

int main(int argc, char** argv) {
    try {
        std::signal(SIGINT, on_signal);
        std::signal(SIGTERM, on_signal);
        const TrainConfig cfg = parse_args(argc, argv);

        if (!cfg.export_dst.empty()) {
            TrackWeights w = load_anet(cfg.export_src);
            save_anet(cfg.export_dst, w, FMT_F16);
            std::printf("[export] Saved fp16 ANET (%zu params) -> %s\n", w.param_count(), cfg.export_dst.c_str());
            return 0;
        }

        if (cfg.selftest) {
            bool ok = vocab_selftest() && finite_diff_grad_check();
            if (ok && cfg.use_ane) {
                TrackArch a;
                a.ctx_len = cfg.ctx_len; a.d_model = cfg.d_model; a.n_layers = cfg.n_layers;
                a.n_heads = cfg.n_heads; a.d_ff = cfg.d_ff;
                a.validate();
                AneTrackTrainEngine ane(cfg.batch_seq, a, cfg.use_ane_attn);
                ok = ane.verify_vs_cpu(a);
            }
            return ok ? 0 : 1;
        }

        TrackCorpus corpus = TrackCorpus::load(cfg.corpus_path);
        std::printf("[corpus] Loaded %zu tracks (%zu train, %zu val), %zu segments from %s\n",
                    corpus.tracks.size(), corpus.train_indices.size(), corpus.val_indices.size(),
                    corpus.segs.size(), cfg.corpus_path.c_str());
        if (!cfg.difficulty_path.empty()) {
            const size_t windows = corpus.load_difficulty(cfg.difficulty_path);
            size_t known = 0, impassable = 0;
            for (uint8_t l : corpus.seg_label) {
                if (l != DIFF_UNKNOWN) ++known;
                if (l == DIFF_IMPASSABLE) ++impassable;
            }
            std::printf("[labels] %zu windows from %s: %.1f%% of segments labeled, %.1f%% of labeled ones impassable\n",
                        windows, cfg.difficulty_path.c_str(), 100.0 * double(known) / double(corpus.segs.size()),
                        known ? 100.0 * double(impassable) / double(known) : 0.0);
        }

        if (!cfg.eval_path.empty()) {
            TrackWeights w = load_anet(cfg.eval_path);
            auto backend = make_backend(cfg, w.a);
            ForwardCache cache;
            const LossStats s = evaluate_split(w, corpus, *backend, cache, cfg.batch_seq, cfg.val_batches, cfg.bos_prob);
            const float bits_per_seg = s.total / float(std::log(2.0));
            std::printf("[eval] %s (%s): total=%.4f (dx=%.4f, dy=%.4f, %.3f bits/seg, %d toks)\n",
                        cfg.eval_path.c_str(), backend->name(), s.total, s.dx_loss, s.dy_loss, bits_per_seg, s.valid_tokens);
            if (!corpus.seg_label.empty()) evaluate_labels(w, corpus, *backend, cfg.batch_seq, cfg.val_batches, cfg.bos_prob);
            return 0;
        }

        ensure_dir(cfg.out_dir);
        const std::string state_path = cfg.out_dir + "/state.bin";
        const std::string best_path = cfg.out_dir + "/best.bin";
        const std::string best_f16_path = cfg.out_dir + "/best_f16.bin";
        const std::string latest_f16_path = cfg.out_dir + "/latest_f16.bin";
        const std::string metrics_path = cfg.out_dir + "/metrics.jsonl";

        TrackWeights w, ema, grads;
        AdamState adam;
        TrainState st;
        st.loss_scale = cfg.use_ane ? cfg.loss_scale : 1.0f;
        st.rng_state = cfg.seed ? cfg.seed : 1u;

        if (load_state(state_path, st, w, ema, adam)) {
            std::printf("[resume] Resumed step=%llu, best_val=%.4f, loss_scale=%.1f from %s\n",
                        (unsigned long long)st.step, st.best_val_loss, st.loss_scale, state_path.c_str());
        } else if (!cfg.init_from.empty()) {
            w = load_anet(cfg.init_from);
            ema = w;
            adam.init(w.a);
            std::printf("[init] Warm-started weights (%zu params) from %s\n", w.param_count(), cfg.init_from.c_str());
        } else {
            TrackArch arch;
            arch.ctx_len = cfg.ctx_len;
            arch.d_model = cfg.d_model;
            arch.n_layers = cfg.n_layers;
            arch.n_heads = cfg.n_heads;
            arch.d_ff = cfg.d_ff;
            w.init(arch, cfg.seed);
            ema = w;
            adam.init(w.a);
            std::printf("[init] Fresh model: S=%d D=%d L=%d H=%d F=%d (%zu params)\n",
                        arch.ctx_len, arch.d_model, arch.n_layers, arch.n_heads, arch.d_ff, w.param_count());
        }
        grads.allocate(w.a);

        // Run startup self-tests before committing to a long training run.
        if (!vocab_selftest() || !finite_diff_grad_check()) {
            throw std::runtime_error("Startup self-test failed");
        }
        auto backend = make_backend(cfg, w.a);
        if (cfg.use_ane) {
            auto* ane = static_cast<AneTrackTrainEngine*>(backend.get());
            if (!ane->verify_vs_cpu(w.a)) {
                throw std::runtime_error("ANE vs CPU parity check failed — aborting before training");
            }
        }

        const auto t_start = Clock::now();
        const double max_secs = cfg.mins > 0 ? double(cfg.mins) * 60.0 : 0.0;
        const uint64_t target_step = cfg.steps > 0 ? cfg.steps : cfg.total_steps;
        std::printf("[train] backend=%s B=%d accum=%d eff_seq=%d target_steps=%llu max_mins=%d\n",
                    backend->name(), cfg.batch_seq, cfg.grad_accum, cfg.batch_seq * cfg.grad_accum,
                    (unsigned long long)target_step, cfg.mins);

        FILE* mf = std::fopen(metrics_path.c_str(), "a");
        ForwardCache cache;
        TrackBatch batch;
        double acc_dx = 0.0, acc_dy = 0.0;
        uint64_t acc_steps = 0;
        uint64_t consecutive_skips = 0;
        uint64_t toks_since_log = 0;
        auto t_log = Clock::now();

        while (!g_stop) {
            const double elapsed_s = std::chrono::duration<double>(Clock::now() - t_start).count();
            if (max_secs > 0.0 && elapsed_s >= max_secs) break;
            if (max_secs == 0.0 && st.step >= target_step) break;

            grads.zero();
            double step_dx = 0.0, step_dy = 0.0;
            int step_toks = 0;
            for (int k = 0; k < cfg.grad_accum; ++k) {
                fill_batch_from_corpus(corpus, corpus.train_indices, cfg.batch_seq, w.a.ctx_len, cfg.bos_prob, st.rng_state, batch, cfg.label_dropout, cfg.labeled_share);
                const LossStats s = forward_backward(w, batch, *backend, cache, grads, cfg.grad_accum, st.loss_scale, true);
                step_dx += double(s.dx_loss);
                step_dy += double(s.dy_loss);
                step_toks += s.valid_tokens;
            }
            step_dx /= double(cfg.grad_accum);
            step_dy /= double(cfg.grad_accum);

            const float lr = cosine_lr(st.step, cfg);
            float gnorm = 0.0f;
            const bool stepped = adamw_step(w, grads, adam, lr, cfg.beta1, cfg.beta2, cfg.eps, cfg.weight_decay, cfg.clip_norm, gnorm);
            if (!stepped) {
                ++st.skipped_steps;
                ++consecutive_skips;
                st.clean_steps = 0;
                st.loss_scale = std::max(1.0f, st.loss_scale * 0.5f);
                std::printf("[warn] step=%llu non-finite grad (%llu consecutive); skipping & lowering loss_scale -> %.1f\n",
                            (unsigned long long)st.step, (unsigned long long)consecutive_skips, st.loss_scale);
                if (consecutive_skips >= 50) {
                    throw std::runtime_error("Aborting after 50 consecutive non-finite gradient steps");
                }
                continue;
            }
            consecutive_skips = 0;
            if (cfg.use_ane) {
                ++st.clean_steps;
                if (st.clean_steps >= 200 && st.loss_scale < 4096.0f) {
                    st.clean_steps = 0;
                    st.loss_scale *= 2.0f;
                }
            }

            ++st.step;
            ema_update(ema, w, cfg.ema_decay);
            acc_dx += step_dx;
            acc_dy += step_dy;
            ++acc_steps;
            toks_since_log += uint64_t(step_toks);

            if (cfg.log_every > 0 && st.step % cfg.log_every == 0) {
                const double dt = std::max(1e-6, std::chrono::duration<double>(Clock::now() - t_log).count());
                const double tps = double(toks_since_log) / dt;
                const double mx = acc_dx / double(acc_steps);
                const double my = acc_dy / double(acc_steps);
                std::printf("[step %6llu] loss=%.4f (dx=%.4f dy=%.4f) gnorm=%.3f lr=%.2e scale=%.0f %.0f tok/s compiles=%u\n",
                            (unsigned long long)st.step, mx + my, mx, my, gnorm, lr, st.loss_scale, tps, AneCompileBudget::used());
                std::fflush(stdout);
                if (mf) {
                    std::fprintf(mf, "{\"step\":%llu,\"elapsed_s\":%.1f,\"tok_s\":%.1f,\"lr\":%.6e,\"scale\":%.1f,\"skip\":%llu,\"dx_loss\":%.5f,\"dy_loss\":%.5f,\"compiles\":%u}\n",
                                 (unsigned long long)st.step, elapsed_s, tps, lr, st.loss_scale,
                                 (unsigned long long)st.skipped_steps, mx, my, AneCompileBudget::used());
                    std::fflush(mf);
                }
                acc_dx = 0.0; acc_dy = 0.0; acc_steps = 0; toks_since_log = 0;
                t_log = Clock::now();
            }

            if (cfg.eval_every > 0 && st.step % cfg.eval_every == 0) {
                const LossStats vs = evaluate_split(ema, corpus, *backend, cache, cfg.batch_seq, cfg.val_batches, cfg.bos_prob);
                const float bps = vs.total / float(std::log(2.0));
                const bool improved = vs.total < st.best_val_loss;
                std::printf("[eval %6llu] val=%.4f (dx=%.4f dy=%.4f, %.3f bits/seg)%s\n",
                            (unsigned long long)st.step, vs.total, vs.dx_loss, vs.dy_loss, bps,
                            improved ? " *BEST*" : "");
                if (improved) {
                    st.best_val_loss = vs.total;
                    save_anet(best_path, ema, FMT_F32);
                    save_anet(best_f16_path, ema, FMT_F16);
                }
                if (mf) {
                    std::fprintf(mf, "{\"eval_step\":%llu,\"val_loss\":%.5f,\"val_dx\":%.5f,\"val_dy\":%.5f,\"val_bps\":%.5f,\"best\":%s}\n",
                                 (unsigned long long)st.step, vs.total, vs.dx_loss, vs.dy_loss, bps, improved ? "true" : "false");
                    std::fflush(mf);
                }
            }

            if (cfg.save_every > 0 && st.step % cfg.save_every == 0) {
                save_state(state_path, st, w, ema, adam);
                save_anet(latest_f16_path, ema, FMT_F16);
            }
        }

        if (mf) std::fclose(mf);
        save_state(state_path, st, w, ema, adam);
        save_anet(latest_f16_path, ema, FMT_F16);
        std::printf("[done] Saved state at step=%llu (best_val=%.4f, compiles=%u/%u)\n",
                    (unsigned long long)st.step, st.best_val_loss, AneCompileBudget::used(), ANE_MAX_PROCESS_COMPILES);
        return 0;
    } catch (const std::exception& e) {
        std::fprintf(stderr, "[track_builder_trainer] ERROR: %s\n", e.what());
        return 1;
    }
}
