#pragma once
// Shared vocabulary, continuous feature extraction, binary track corpus loader (`GDTK`),
// and model checkpoint I/O (`ANET`) for the Gravity Defied ANE AI Track Builder.
//
// Track geometry matches LevelLoader/GameLevel exactly: strictly increasing file-unit X
// (dx >= 1) and signed integer file-unit Y delta (dy in [-128, 127]). LevelLoader stores
// points in engine units = file_unit * 8192 (<< 13).
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace gd {
namespace track_ai {

constexpr uint32_t GDTK_MAGIC = 0x4B544447u; // "GDTK"
constexpr uint32_t GDTK_VERSION = 1u;

constexpr uint32_t ANET_MAGIC = 0x54454E41u; // "ANET"
constexpr uint32_t ANET_VERSION = 1u;
constexpr uint32_t FMT_F32 = 3u;
constexpr uint32_t FMT_F16 = 4u;

constexpr int DX_BINS = 64;
constexpr int DX_BOS = 64;
constexpr int DX_VOCAB = 65;

constexpr int DY_BINS = 128;
constexpr int DY_BOS = 128;
constexpr int DY_VOCAB = 129;

// Continuous + conditioning features per step. 18 since the difficulty channels (16: difficulty the
// bots measured for the stretch being predicted, 0..1; 17: 1 when that is known). Weights trained
// before them (v1) have 16 and simply read the first 16. Buffers always use the 18-float stride.
constexpr int CONT_DIM = 18;
constexpr int CONT_DIM_V1 = 16;
// Corpus difficulty labels (scripts/label_track_difficulty.ts) cover windows of this many segments.
constexpr int DIFF_WINDOW = 32;
// Per-segment label values: 0..100 = difficulty in percent, IMPASSABLE = the strongest bot
// could not get through (fed as 1.0), UNKNOWN = not labeled.
constexpr uint8_t DIFF_IMPASSABLE = 255;
constexpr uint8_t DIFF_UNKNOWN = 254;
constexpr int DEFAULT_CTX = 64;
constexpr int DEFAULT_D_MODEL = 256;
constexpr int DEFAULT_N_LAYERS = 4;
constexpr int DEFAULT_N_HEADS = 4;
constexpr int DEFAULT_D_FF = 512;
constexpr int DEFAULT_DX_EMB = 32;
constexpr int DEFAULT_DY_EMB = 32;
constexpr int DEFAULT_DY_HIDDEN = 128;

constexpr double PI_D = 3.14159265358979323846;

// Strictly increasing 64-entry dx table covering [1, 127]:
//   [0..31]  : 1..32           (32 exact 1-unit bins: walls, ledges, stairs, sharp lips)
//   [32..47] : 34,36,...,64    (16 bins, step 2)
//   [48..62] : 68,72,...,124   (15 bins, step 4)
//   [63]     : 127             (1 bin)
constexpr std::array<int, DX_BINS> make_dx_table() {
    std::array<int, DX_BINS> t{};
    int idx = 0;
    for (int v = 1; v <= 32; ++v) t[idx++] = v;
    for (int v = 34; v <= 64; v += 2) t[idx++] = v;
    for (int v = 68; v <= 124; v += 4) t[idx++] = v;
    t[idx++] = 127;
    return t;
}

// Strictly increasing 128-entry dy table covering [-128, 127]:
//   [0]        : -128            (1 bin)
//   [1..16]    : -126,-122,...,-66 (16 bins, step 4)
//   [17..31]   : -62,-60,...,-34 (15 bins, step 2)
//   [32..96]   : -32..+32        (65 exact 1-unit bins)
//   [97..111]  : +34,+36,...,+62 (15 bins, step 2)
//   [112..126] : +66,+70,...,+122 (15 bins, step 4)
//   [127]      : +127            (1 bin)
constexpr std::array<int, DY_BINS> make_dy_table() {
    std::array<int, DY_BINS> t{};
    int idx = 0;
    t[idx++] = -128;
    for (int v = -126; v <= -66; v += 4) t[idx++] = v;
    for (int v = -62; v <= -34; v += 2) t[idx++] = v;
    for (int v = -32; v <= 32; ++v) t[idx++] = v;
    for (int v = 34; v <= 62; v += 2) t[idx++] = v;
    for (int v = 66; v <= 122; v += 4) t[idx++] = v;
    t[idx++] = 127;
    return t;
}

inline constexpr std::array<int, DX_BINS> DX_TABLE = make_dx_table();
inline constexpr std::array<int, DY_BINS> DY_TABLE = make_dy_table();

inline int decode_dx(int bin) {
    return DX_TABLE[std::clamp(bin, 0, DX_BINS - 1)];
}

inline int decode_dy(int bin) {
    return DY_TABLE[std::clamp(bin, 0, DY_BINS - 1)];
}

template <size_t N>
inline int nearest_bin(const std::array<int, N>& table, int v) {
    if (v <= table[0]) return 0;
    if (v >= table[N - 1]) return int(N - 1);
    auto it = std::lower_bound(table.begin(), table.end(), v);
    const int hi = int(it - table.begin());
    const int lo = hi - 1;
    const int dlo = std::abs(v - table[lo]);
    const int dhi = std::abs(table[hi] - v);
    if (dlo < dhi) return lo;
    if (dhi < dlo) return hi;
    // Tie-break toward smaller magnitude.
    return std::abs(table[lo]) <= std::abs(table[hi]) ? lo : hi;
}

inline int encode_dx(int dx) {
    return nearest_bin(DX_TABLE, std::clamp(dx, 1, 127));
}

inline int encode_dy(int dy) {
    return nearest_bin(DY_TABLE, std::clamp(dy, -128, 127));
}

inline float wrap_angle_pi(float a) {
    constexpr float PI_F = float(PI_D);
    while (a > PI_F) a -= 2.0f * PI_F;
    while (a < -PI_F) a += 2.0f * PI_F;
    return a;
}

// Writes CONT_DIM continuous + conditioning floats for step t.
// When is_bos is true, (dx, dy, rel_y, prev_angle) are ignored and kinematics are zeroed.
inline void fill_cont_features(
    float* dst,
    bool is_bos,
    int dx,
    int dy,
    float rel_y,
    bool has_prev_angle,
    float prev_angle,
    int level,
    float mean_dx,
    float roughness,
    float vert_bias,
    float& out_angle,
    float difficulty = -1.0f  // 0..1 for the stretch being predicted; < 0 = unknown
) {
    constexpr float HALF_PI = float(0.5 * PI_D);
    constexpr float PI_F = float(PI_D);
    const float ang = is_bos ? 0.0f : std::atan2(float(dy), float(dx));
    out_angle = ang;
    const float curv = (!is_bos && has_prev_angle) ? wrap_angle_pi(ang - prev_angle) : 0.0f;

    dst[0] = is_bos ? 0.0f : float(dx) / 32.0f;
    dst[1] = is_bos ? 0.0f : float(dy) / 32.0f;
    dst[2] = is_bos ? 0.0f : std::log1p(float(std::max(0, dx))) / 5.0f;
    dst[3] = is_bos ? 0.0f : ang / HALF_PI;
    dst[4] = is_bos ? 0.0f : std::hypot(float(dx), float(dy)) / 48.0f;
    dst[5] = is_bos ? 0.0f : std::clamp(rel_y / 256.0f, -4.0f, 4.0f);
    dst[6] = is_bos ? 1.0f : 0.0f;
    dst[7] = (level == 0) ? 1.0f : 0.0f;
    dst[8] = (level == 1) ? 1.0f : 0.0f;
    dst[9] = (level == 2) ? 1.0f : 0.0f;
    dst[10] = std::clamp(mean_dx / 32.0f, 0.0f, 4.0f);
    dst[11] = std::clamp(roughness / 4.0f, 0.0f, 2.0f);
    dst[12] = std::clamp(vert_bias, -1.0f, 1.0f);
    dst[13] = std::clamp(curv / PI_F, -1.0f, 1.0f);
    dst[14] = std::abs(dst[13]);
    dst[15] = is_bos ? 0.0f : (dy > 0 ? 1.0f : (dy < 0 ? -1.0f : 0.0f));
    dst[16] = difficulty >= 0.0f ? std::min(1.0f, difficulty) : 0.0f;
    dst[17] = difficulty >= 0.0f ? 1.0f : 0.0f;
}

// Per-segment label byte (DIFF_*) to the feature value: < 0 = unknown.
inline float diff_label_value(uint8_t label) {
    if (label == DIFF_UNKNOWN) return -1.0f;
    if (label == DIFF_IMPASSABLE) return 1.0f;
    return float(std::min<uint8_t>(label, 100)) / 100.0f;
}

// ------------------------------------------------------------------ fp16 helpers

inline uint16_t f32_to_f16(float f) {
    _Float16 h = static_cast<_Float16>(f);
    uint16_t bits = 0;
    std::memcpy(&bits, &h, 2);
    return bits;
}

inline float f16_to_f32(uint16_t bits) {
    _Float16 h;
    std::memcpy(&h, &bits, 2);
    return static_cast<float>(h);
}

inline void f32_to_f16_buf(const float* src, uint16_t* dst, size_t n) {
    for (size_t i = 0; i < n; ++i) dst[i] = f32_to_f16(src[i]);
}

inline void f16_to_f32_buf(const uint16_t* src, float* dst, size_t n) {
    for (size_t i = 0; i < n; ++i) dst[i] = f16_to_f32(src[i]);
}

// ------------------------------------------------------------------ GDTK corpus reader

struct CorpusTrack {
    uint64_t seg_offset = 0;
    uint32_t seg_len = 0;
    uint8_t level = 0;  // 0=Easy, 1=Medium, 2=Pro
    uint8_t split = 0;  // 0=train, 1=val
    uint16_t flags = 0;
    float mean_dx = 16.0f;
    float roughness = 0.5f;
};

struct TrackSeg {
    uint8_t dx = 1; // [1..127]
    int8_t dy = 0;  // [-128..127]
};

struct TrackCorpus {
    uint32_t dx_bins = DX_BINS;
    uint32_t dy_bins = DY_BINS;
    std::vector<CorpusTrack> tracks;
    std::vector<TrackSeg> segs;
    std::vector<size_t> train_indices;
    std::vector<size_t> val_indices;
    // Difficulty label per segment (DIFF_* values), parallel to segs; empty without labels.
    std::vector<uint8_t> seg_label;
    // Labeled windows of train-split tracks: (track, window).
    std::vector<std::pair<uint32_t, uint32_t>> labeled_train;

    static uint32_t rd_u32(const uint8_t* p) {
        uint32_t v;
        std::memcpy(&v, p, 4);
        return v;
    }
    static uint64_t rd_u64(const uint8_t* p) {
        uint64_t v;
        std::memcpy(&v, p, 8);
        return v;
    }
    static float rd_f32(const uint8_t* p) {
        float v;
        std::memcpy(&v, p, 4);
        return v;
    }

    static TrackCorpus load(const std::string& path) {
        FILE* f = std::fopen(path.c_str(), "rb");
        if (!f) throw std::runtime_error("Cannot open GDTK corpus: " + path);
        auto close_f = [&]() { std::fclose(f); };

        uint8_t hdr[64]{};
        if (std::fread(hdr, 1, 64, f) != 64) {
            close_f();
            throw std::runtime_error("Truncated GDTK header: " + path);
        }
        const uint32_t magic = rd_u32(hdr + 0);
        const uint32_t version = rd_u32(hdr + 4);
        const uint32_t track_count = rd_u32(hdr + 8);
        // 4 bytes padding or high u32? Layout matches scripts/build_track_corpus.mjs:
        //   0: magic (u32), 4: version (u32), 8: track_count (u32), 12: reserved0 (u32),
        //   16: total_segments (u64), 24: train_count (u32), 28: val_count (u32),
        //   32: dx_bins (u32), 36: dy_bins (u32), 40..63: reserved (6 x u32)
        const uint64_t total_segments = rd_u64(hdr + 16);
        const uint32_t dx_bins = rd_u32(hdr + 32);
        const uint32_t dy_bins = rd_u32(hdr + 36);
        if (magic != GDTK_MAGIC || version != GDTK_VERSION) {
            close_f();
            throw std::runtime_error("Invalid GDTK magic/version in " + path);
        }
        if (dx_bins != DX_BINS || dy_bins != DY_BINS) {
            close_f();
            throw std::runtime_error("GDTK vocab mismatch: expected 64/128 bins");
        }
        if (track_count == 0 || total_segments == 0) {
            close_f();
            throw std::runtime_error("GDTK corpus is empty: " + path);
        }

        TrackCorpus c;
        c.dx_bins = dx_bins;
        c.dy_bins = dy_bins;
        c.tracks.resize(track_count);
        std::vector<uint8_t> entry(24);
        for (uint32_t i = 0; i < track_count; ++i) {
            if (std::fread(entry.data(), 1, 24, f) != 24) {
                close_f();
                throw std::runtime_error("Truncated GDTK track index: " + path);
            }
            CorpusTrack t;
            t.seg_offset = rd_u64(entry.data() + 0);
            t.seg_len = rd_u32(entry.data() + 8);
            t.level = entry[12];
            t.split = entry[13];
            std::memcpy(&t.flags, entry.data() + 14, 2);
            t.mean_dx = rd_f32(entry.data() + 16);
            t.roughness = rd_f32(entry.data() + 20);
            if (t.seg_offset + t.seg_len > total_segments || t.seg_len == 0 || t.level > 2 || t.split > 1) {
                close_f();
                throw std::runtime_error("Corrupt GDTK track entry " + std::to_string(i));
            }
            c.tracks[i] = t;
            if (t.split == 0) c.train_indices.push_back(i);
            else c.val_indices.push_back(i);
        }

        c.segs.resize(total_segments);
        std::vector<uint8_t> raw(total_segments * 2);
        if (std::fread(raw.data(), 1, raw.size(), f) != raw.size()) {
            close_f();
            throw std::runtime_error("Truncated GDTK segments array: " + path);
        }
        for (uint64_t i = 0; i < total_segments; ++i) {
            const uint8_t dx = raw[i * 2];
            const int8_t dy = static_cast<int8_t>(raw[i * 2 + 1]);
            if (dx < 1 || dx > 127) {
                close_f();
                throw std::runtime_error("Invalid GDTK segment dx at index " + std::to_string(i));
            }
            c.segs[i] = {dx, dy};
        }
        close_f();
        return c;
    }

    /**
     * Loads difficulty labels from scripts/label_track_difficulty.ts: text, one "track window label"
     * line per labeled window (label 0..100, or 255 = impassable), '#' lines are comments; the first
     * one must name this corpus's track count. Returns the number of labeled windows.
     */
    size_t load_difficulty(const std::string& path) {
        FILE* f = std::fopen(path.c_str(), "r");
        if (!f) throw std::runtime_error("Cannot open difficulty labels: " + path);
        seg_label.assign(segs.size(), DIFF_UNKNOWN);
        labeled_train.clear();
        char line[256];
        size_t windows = 0;
        bool header_ok = false;
        while (std::fgets(line, sizeof line, f)) {
            if (line[0] == '#') {
                unsigned long tracks_in_file = 0;
                const char* at = std::strstr(line, "tracks=");
                if (at && std::sscanf(at, "tracks=%lu", &tracks_in_file) == 1) {
                    if (tracks_in_file != tracks.size()) {
                        std::fclose(f);
                        throw std::runtime_error("Difficulty labels are for a corpus with " + std::to_string(tracks_in_file) +
                                                 " tracks, this one has " + std::to_string(tracks.size()) + ": relabel it");
                    }
                    header_ok = true;
                }
                continue;
            }
            unsigned long t = 0, w = 0, label = 0;
            if (std::sscanf(line, "%lu %lu %lu", &t, &w, &label) != 3) continue;
            if (t >= tracks.size() || (label > 100 && label != DIFF_IMPASSABLE)) continue;
            const CorpusTrack& tr = tracks[t];
            const uint64_t from = uint64_t(w) * DIFF_WINDOW;
            if (from >= tr.seg_len) continue;
            const uint64_t to = std::min<uint64_t>(tr.seg_len, from + DIFF_WINDOW);
            for (uint64_t i = from; i < to; ++i) seg_label[tr.seg_offset + i] = uint8_t(label);
            if (tr.split == 0) labeled_train.emplace_back(uint32_t(t), uint32_t(w));
            ++windows;
        }
        std::fclose(f);
        if (!header_ok) throw std::runtime_error("Difficulty labels have no '# ... tracks=N' header: " + path);
        return windows;
    }
};

// ------------------------------------------------------------------ ANET architecture & weights

struct TrackArch {
    int ctx_len = DEFAULT_CTX;       // S
    int d_model = DEFAULT_D_MODEL;   // D
    int n_layers = DEFAULT_N_LAYERS; // L
    int n_heads = DEFAULT_N_HEADS;   // H
    int d_ff = DEFAULT_D_FF;         // FFN hidden
    int dx_bins = DX_BINS;           // 64
    int dy_bins = DY_BINS;           // 128
    int dx_emb = DEFAULT_DX_EMB;     // 32
    int dy_emb = DEFAULT_DY_EMB;     // 32
    int cont_dim = CONT_DIM;         // 18 (16 in v1 weights)
    int dy_hidden = DEFAULT_DY_HIDDEN; // 128

    int head_dim() const { return d_model / n_heads; }
    int in_dim() const { return dx_emb + dy_emb + cont_dim; }
    int dx_vocab() const { return dx_bins + 1; }
    int dy_vocab() const { return dy_bins + 1; }

    void validate() const {
        if (ctx_len < 2 || ctx_len > 512) throw std::runtime_error("ctx_len must be in [2, 512]");
        if (d_model < 16 || n_heads < 1 || d_model % n_heads != 0) throw std::runtime_error("d_model must be divisible by n_heads");
        if (n_layers < 1 || n_layers > 24) throw std::runtime_error("n_layers must be in [1, 24]");
        if (d_ff < d_model) throw std::runtime_error("d_ff must be >= d_model");
        if (dx_bins != DX_BINS || dy_bins != DY_BINS || (cont_dim != CONT_DIM && cont_dim != CONT_DIM_V1))
            throw std::runtime_error("Unsupported vocab/cont_dim in TrackArch");
    }
};

struct LayerWeights {
    std::vector<float> ln1_g;  // [D]
    std::vector<float> w_qkv;  // [D, 3D]
    std::vector<float> w_o;    // [D, D]
    std::vector<float> ln2_g;  // [D]
    std::vector<float> w1;     // [D, F]
    std::vector<float> w2;     // [F, D]
};

struct TensorRef {
    std::string name;
    std::vector<float>* data;
    bool weight_decay;
};

struct ConstTensorRef {
    std::string name;
    const std::vector<float>* data;
};

struct TrackWeights {
    TrackArch a;
    std::vector<float> dx_emb;    // [DX_VOCAB, dx_emb]
    std::vector<float> dy_emb;    // [DY_VOCAB, dy_emb]
    std::vector<float> w_in;      // [in_dim, D]
    std::vector<float> b_in;      // [D]
    std::vector<float> pos_emb;   // [S, D]
    std::vector<LayerWeights> layers;
    std::vector<float> ln_f_g;    // [D]
    std::vector<float> w_dx;      // [D, DX_BINS]
    std::vector<float> b_dx;      // [DX_BINS]
    std::vector<float> dx_out_emb;// [DX_BINS, dx_emb]
    std::vector<float> w_dy_h;    // [D, dy_hidden]
    std::vector<float> w_dy_dx;   // [dx_emb, dy_hidden]
    std::vector<float> b_dy_h;    // [dy_hidden]
    std::vector<float> w_dy_o;    // [dy_hidden, DY_BINS]
    std::vector<float> b_dy_o;    // [DY_BINS]

    void allocate(const TrackArch& arch) {
        arch.validate();
        a = arch;
        const size_t D = size_t(a.d_model), F = size_t(a.d_ff), S = size_t(a.ctx_len);
        const size_t E = size_t(a.dx_emb), EY = size_t(a.dy_emb), DH = size_t(a.dy_hidden);
        dx_emb.assign(size_t(a.dx_vocab()) * E, 0.0f);
        dy_emb.assign(size_t(a.dy_vocab()) * EY, 0.0f);
        w_in.assign(size_t(a.in_dim()) * D, 0.0f);
        b_in.assign(D, 0.0f);
        pos_emb.assign(S * D, 0.0f);
        layers.resize(size_t(a.n_layers));
        for (auto& lw : layers) {
            lw.ln1_g.assign(D, 1.0f);
            lw.w_qkv.assign(D * 3 * D, 0.0f);
            lw.w_o.assign(D * D, 0.0f);
            lw.ln2_g.assign(D, 1.0f);
            lw.w1.assign(D * F, 0.0f);
            lw.w2.assign(F * D, 0.0f);
        }
        ln_f_g.assign(D, 1.0f);
        w_dx.assign(D * size_t(a.dx_bins), 0.0f);
        b_dx.assign(size_t(a.dx_bins), 0.0f);
        dx_out_emb.assign(size_t(a.dx_bins) * E, 0.0f);
        w_dy_h.assign(D * DH, 0.0f);
        w_dy_dx.assign(E * DH, 0.0f);
        b_dy_h.assign(DH, 0.0f);
        w_dy_o.assign(DH * size_t(a.dy_bins), 0.0f);
        b_dy_o.assign(size_t(a.dy_bins), 0.0f);
    }

    void zero() {
        for (auto& ref : tensor_refs()) {
            std::fill(ref.data->begin(), ref.data->end(), 0.0f);
        }
    }

    std::vector<TensorRef> tensor_refs() {
        std::vector<TensorRef> r;
        r.push_back({"dx_emb", &dx_emb, false});
        r.push_back({"dy_emb", &dy_emb, false});
        r.push_back({"w_in", &w_in, true});
        r.push_back({"b_in", &b_in, false});
        r.push_back({"pos_emb", &pos_emb, false});
        for (size_t l = 0; l < layers.size(); ++l) {
            const std::string p = "L" + std::to_string(l) + ".";
            r.push_back({p + "ln1_g", &layers[l].ln1_g, false});
            r.push_back({p + "w_qkv", &layers[l].w_qkv, true});
            r.push_back({p + "w_o", &layers[l].w_o, true});
            r.push_back({p + "ln2_g", &layers[l].ln2_g, false});
            r.push_back({p + "w1", &layers[l].w1, true});
            r.push_back({p + "w2", &layers[l].w2, true});
        }
        r.push_back({"ln_f_g", &ln_f_g, false});
        r.push_back({"w_dx", &w_dx, true});
        r.push_back({"b_dx", &b_dx, false});
        r.push_back({"dx_out_emb", &dx_out_emb, false});
        r.push_back({"w_dy_h", &w_dy_h, true});
        r.push_back({"w_dy_dx", &w_dy_dx, true});
        r.push_back({"b_dy_h", &b_dy_h, false});
        r.push_back({"w_dy_o", &w_dy_o, true});
        r.push_back({"b_dy_o", &b_dy_o, false});
        return r;
    }

    std::vector<ConstTensorRef> const_tensor_refs() const {
        std::vector<ConstTensorRef> r;
        r.push_back({"dx_emb", &dx_emb});
        r.push_back({"dy_emb", &dy_emb});
        r.push_back({"w_in", &w_in});
        r.push_back({"b_in", &b_in});
        r.push_back({"pos_emb", &pos_emb});
        for (size_t l = 0; l < layers.size(); ++l) {
            const std::string p = "L" + std::to_string(l) + ".";
            r.push_back({p + "ln1_g", &layers[l].ln1_g});
            r.push_back({p + "w_qkv", &layers[l].w_qkv});
            r.push_back({p + "w_o", &layers[l].w_o});
            r.push_back({p + "ln2_g", &layers[l].ln2_g});
            r.push_back({p + "w1", &layers[l].w1});
            r.push_back({p + "w2", &layers[l].w2});
        }
        r.push_back({"ln_f_g", &ln_f_g});
        r.push_back({"w_dx", &w_dx});
        r.push_back({"b_dx", &b_dx});
        r.push_back({"dx_out_emb", &dx_out_emb});
        r.push_back({"w_dy_h", &w_dy_h});
        r.push_back({"w_dy_dx", &w_dy_dx});
        r.push_back({"b_dy_h", &b_dy_h});
        r.push_back({"w_dy_o", &w_dy_o});
        r.push_back({"b_dy_o", &b_dy_o});
        return r;
    }

    size_t param_count() const {
        size_t n = 0;
        for (const auto& ref : const_tensor_refs()) n += ref.data->size();
        return n;
    }

    void init(const TrackArch& arch, uint32_t seed) {
        allocate(arch);
        uint32_t st = seed ? seed : 1u;
        auto next_f = [&]() {
            // Box-Muller approximate Gaussian via uniform sum (fast, deterministic, bounded)
            float sum = 0.0f;
            for (int i = 0; i < 6; ++i) {
                st ^= st << 13;
                st ^= st >> 17;
                st ^= st << 5;
                sum += (float(st >> 8) * (1.0f / 16777216.0f)) - 0.5f;
            }
            return sum * std::sqrt(2.0f); // approx N(0, 1)
        };
        auto fill_std = [&](std::vector<float>& v, float std_dev) {
            for (float& x : v) x = next_f() * std_dev;
        };
        const float resid_scale = 1.0f / std::sqrt(2.0f * float(a.n_layers));
        fill_std(dx_emb, 0.02f);
        fill_std(dy_emb, 0.02f);
        fill_std(w_in, 1.0f / std::sqrt(float(a.in_dim())));
        fill_std(pos_emb, 0.02f);
        for (auto& lw : layers) {
            std::fill(lw.ln1_g.begin(), lw.ln1_g.end(), 1.0f);
            fill_std(lw.w_qkv, 1.0f / std::sqrt(float(a.d_model)));
            fill_std(lw.w_o, resid_scale / std::sqrt(float(a.d_model)));
            std::fill(lw.ln2_g.begin(), lw.ln2_g.end(), 1.0f);
            fill_std(lw.w1, 1.0f / std::sqrt(float(a.d_model)));
            fill_std(lw.w2, resid_scale / std::sqrt(float(a.d_ff)));
        }
        std::fill(ln_f_g.begin(), ln_f_g.end(), 1.0f);
        fill_std(w_dx, 0.02f);
        fill_std(dx_out_emb, 0.02f);
        fill_std(w_dy_h, 1.0f / std::sqrt(float(a.d_model)));
        fill_std(w_dy_dx, 1.0f / std::sqrt(float(a.dx_emb)));
        fill_std(w_dy_o, 0.02f);
    }

    bool all_finite() const {
        for (const auto& ref : const_tensor_refs()) {
            for (float v : *ref.data) {
                if (!std::isfinite(v)) return false;
            }
        }
        return true;
    }
};

// ------------------------------------------------------------------ ANET checkpoint I/O

inline void write_tensor_stream(FILE* f, const std::vector<float>& t, uint32_t fmt) {
    if (fmt == FMT_F16) {
        std::vector<uint16_t> h(t.size());
        f32_to_f16_buf(t.data(), h.data(), t.size());
        if (std::fwrite(h.data(), 2, h.size(), f) != h.size())
            throw std::runtime_error("ANET write failed (fp16 tensor)");
    } else {
        if (std::fwrite(t.data(), 4, t.size(), f) != t.size())
            throw std::runtime_error("ANET write failed (fp32 tensor)");
    }
}

inline void read_tensor_stream(FILE* f, std::vector<float>& t, uint32_t fmt) {
    if (fmt == FMT_F16) {
        std::vector<uint16_t> h(t.size());
        if (std::fread(h.data(), 2, h.size(), f) != h.size())
            throw std::runtime_error("ANET truncated (fp16 tensor)");
        f16_to_f32_buf(h.data(), t.data(), t.size());
    } else {
        if (std::fread(t.data(), 4, t.size(), f) != t.size())
            throw std::runtime_error("ANET truncated (fp32 tensor)");
    }
}

inline void save_anet(const std::string& path, const TrackWeights& w, uint32_t fmt = FMT_F32) {
    const std::string tmp = path + ".tmp";
    FILE* f = std::fopen(tmp.c_str(), "wb");
    if (!f) throw std::runtime_error("Cannot write ANET file: " + tmp);
    const TrackArch& a = w.a;
    const uint32_t hdr[14] = {
        ANET_MAGIC, ANET_VERSION, fmt,
        uint32_t(a.ctx_len), uint32_t(a.d_model), uint32_t(a.n_layers),
        uint32_t(a.n_heads), uint32_t(a.d_ff), uint32_t(a.dx_bins),
        uint32_t(a.dy_bins), uint32_t(a.dx_emb), uint32_t(a.dy_emb),
        uint32_t(a.cont_dim), uint32_t(a.dy_hidden),
    };
    try {
        if (std::fwrite(hdr, 4, 14, f) != 14) throw std::runtime_error("ANET header write failed");
        for (const auto& ref : w.const_tensor_refs()) {
            write_tensor_stream(f, *ref.data, fmt);
        }
    } catch (...) {
        std::fclose(f);
        std::remove(tmp.c_str());
        throw;
    }
    if (std::fclose(f) != 0) {
        std::remove(tmp.c_str());
        throw std::runtime_error("ANET close failed: " + tmp);
    }
    if (std::rename(tmp.c_str(), path.c_str()) != 0)
        throw std::runtime_error("ANET rename failed: " + path);
}

inline TrackWeights load_anet(const std::string& path, uint32_t* out_fmt = nullptr) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) throw std::runtime_error("Cannot open ANET file: " + path);
    uint32_t hdr[14]{};
    if (std::fread(hdr, 4, 14, f) != 14 || hdr[0] != ANET_MAGIC || hdr[1] != ANET_VERSION) {
        std::fclose(f);
        throw std::runtime_error("Invalid ANET header: " + path);
    }
    const uint32_t fmt = hdr[2];
    if (fmt != FMT_F32 && fmt != FMT_F16) {
        std::fclose(f);
        throw std::runtime_error("Unsupported ANET fmt: " + std::to_string(fmt));
    }
    if (out_fmt) *out_fmt = fmt;
    TrackArch a;
    a.ctx_len = int(hdr[3]);
    a.d_model = int(hdr[4]);
    a.n_layers = int(hdr[5]);
    a.n_heads = int(hdr[6]);
    a.d_ff = int(hdr[7]);
    a.dx_bins = int(hdr[8]);
    a.dy_bins = int(hdr[9]);
    a.dx_emb = int(hdr[10]);
    a.dy_emb = int(hdr[11]);
    a.cont_dim = int(hdr[12]);
    a.dy_hidden = int(hdr[13]);
    TrackWeights w;
    try {
        w.allocate(a);
        for (auto& ref : w.tensor_refs()) {
            read_tensor_stream(f, *ref.data, fmt);
        }
    } catch (...) {
        std::fclose(f);
        throw;
    }
    std::fclose(f);
    return w;
}

inline bool is_anet_file(const std::string& path) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    uint32_t hdr[2]{};
    const bool ok = std::fread(hdr, 4, 2, f) == 2 && hdr[0] == ANET_MAGIC && hdr[1] == ANET_VERSION;
    std::fclose(f);
    return ok;
}

} // namespace track_ai
} // namespace gd
