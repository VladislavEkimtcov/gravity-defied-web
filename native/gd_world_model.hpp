#pragma once
// Lightweight ANE-backed World Model ("mental simulation"):
// Predicts horizon outcome (dx, dy, final pitch, vx, vy, min_clearance, crash_prob, progress_gain)
// given (current 32-dim bike+terrain summary + K-step candidate macro-action sequence).
// Runs in a single batched ANE forward pass across K candidate action sequences for lookahead planning.
#include "ane_policy_session.hpp"
#include "cpu_backends.hpp"
#include "gd_physics.hpp"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

namespace gd {

struct WorldModelSpec {
    static constexpr size_t STATE_DIM = 32;
    static constexpr size_t SEQ_STEPS = 12; // 12 ticks ahead = 240 ms mental lookahead
    static constexpr size_t IN_DIM = STATE_DIM + SEQ_STEPS * 2; // 56
    static constexpr size_t OUT_DIM = 8; // [dx_norm, dy_norm, pitch, vx_norm, vy_norm, min_clear_norm, crash_logit, prog_gain]
    static constexpr size_t H1 = 256;
    static constexpr size_t H2 = 128;
};

// Fixed bank of 16 diverse candidate 12-tick motor-primitive sequences (throttle, lean):
// full commit, wheelie hop, nose-down absorb, coast-stabilize, reverse-rock, air-tuck, etc.
inline void get_candidate_sequences(float out_16x24[16][24]) {
    static constexpr float seqs[16][24] = {
        // 0: full gas + level
        {1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 1: full gas + lean back (wheelie / preload launch)
        {1,-1, 1,-1, 1,-1, 1,-1, 1,-1, 1,-1, 1,-1, 1,-1, 1,0, 1,0, 1,0, 1,0},
        // 2: full gas + lean forward (climb / flatten front)
        {1,1, 1,1, 1,1, 1,1, 1,1, 1,1, 1,1, 1,1, 1,0, 1,0, 1,0, 1,0},
        // 3: bunny-hop timing: compress back -> snap forward
        {1,-1, 1,-1, 1,-1, 1,-1, 1,1, 1,1, 1,1, 1,1, 1,0, 1,0, 1,0, 1,0},
        // 4: dip-and-pop: pitch nose fwd -> yank back into gas
        {1,1, 1,1, 1,1, 1,1, 1,-1, 1,-1, 1,-1, 1,-1, 1,-1, 1,0, 1,0, 1,0},
        // 5: half-gas modulate + forward trim
        {1,1, 0,1, 1,1, 0,1, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 6: half-gas modulate + back trim
        {1,-1, 0,-1, 1,-1, 0,-1, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 7: coast + nose forward (match steep downhill landing)
        {0,1, 0,1, 0,1, 0,1, 0,1, 0,1, 1,1, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 8: coast + nose back (rear-wheel absorption)
        {0,-1, 0,-1, 0,-1, 0,-1, 0,-1, 0,-1, 1,-1, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 9: brake settle -> attack
        {-1,0, -1,0, -1,0, 0,1, 1,1, 1,1, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 10: brake back-lean -> snap
        {-1,-1, -1,-1, -1,-1, 1,-1, 1,-1, 1,1, 1,1, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 11: reverse settle -> punch
        {-1,1, -1,1, -1,0, -1,0, 1,0, 1,1, 1,1, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 12: mid-air whip back then gas
        {0,-1, 0,-1, 0,-1, 1,0, 1,0, 1,1, 1,1, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 13: mid-air whip fwd then gas
        {0,1, 0,1, 0,1, 1,0, 1,0, 1,-1, 1,-1, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 14: gentle clutch feather
        {0,0, 0,0, 1,0, 0,0, 1,0, 0,0, 1,0, 1,0, 1,0, 1,0, 1,0, 1,0},
        // 15: aggressive rock + punch
        {1,-1, 1,-1, 1,1, 1,1, 1,-1, 1,-1, 1,1, 1,1, 1,0, 1,0, 1,0, 1,0},
    };
    std::memcpy(out_16x24, seqs, sizeof(seqs));
}

class WorldModelSession {
public:
    explicit WorldModelSession(size_t batch = 256, BackendKind backend = BackendKind::Ane)
        : backend_(backend), batch_(batch) {
        spec_.kind = NetworkKind::Mlp;
        spec_.batch = batch_;
        spec_.in_dim = WorldModelSpec::IN_DIM;
        spec_.h1 = WorldModelSpec::H1;
        spec_.h2 = WorldModelSpec::H2;
        spec_.out_dim = WorldModelSpec::OUT_DIM;
        weights_.allocate_and_init(spec_, 909);
        if (backend_ == BackendKind::Ane) {
            ane_ = std::make_unique<AnePolicySession>(spec_, &weights_);
        } else {
            cpu_ = std::make_unique<CpuPolicyRunner>(weights_, backend_);
        }
    }

    PolicyWeights& weights() { return weights_; }
    const PolicySpec& spec() const { return spec_; }

    void sync_weights() {
        weights_.sync_f16();
        if (ane_) ane_->update_weights(weights_);
    }

    // Evaluates `n_queries <= batch_` (state[32] + action_seq[24]) inputs -> out_f32 [n_queries * 8].
    void predict(const float* in_f32, float* out_f32, size_t n_queries) {
        in_f16_.resize(n_queries * WorldModelSpec::IN_DIM);
        out_f16_.resize(n_queries * WorldModelSpec::OUT_DIM);
        for (size_t i = 0; i < in_f16_.size(); ++i) {
            _Float16 h = static_cast<_Float16>(in_f32[i]);
            std::memcpy(&in_f16_[i], &h, 2);
        }
        if (ane_) ane_->eval_mlp_f16(in_f16_.data(), out_f16_.data(), n_queries);
        else cpu_->eval_mlp_f16(in_f16_.data(), out_f16_.data(), n_queries);

        for (size_t i = 0; i < out_f16_.size(); ++i) {
            _Float16 h;
            std::memcpy(&h, &out_f16_[i], 2);
            out_f32[i] = static_cast<float>(h);
        }
    }

    // Evaluates all 16 candidate 12-tick macro-action sequences for `state_32` and picks best sequence index [0..15]
    // maximizing expected progress while heavily penalizing predicted crashes.
    int imagine_best_sequence(const float* state_32, float* best_score_out = nullptr) {
        float seqs[16][24];
        get_candidate_sequences(seqs);
        float query[16 * WorldModelSpec::IN_DIM];
        for (int k = 0; k < 16; ++k) {
            std::memcpy(query + k * WorldModelSpec::IN_DIM, state_32, 32 * sizeof(float));
            std::memcpy(query + k * WorldModelSpec::IN_DIM + 32, seqs[k], 24 * sizeof(float));
        }
        float pred[16 * WorldModelSpec::OUT_DIM];
        predict(query, pred, 16);

        int best_k = 0;
        float best_val = -1e9f;
        for (int k = 0; k < 16; ++k) {
            const float* p = pred + k * WorldModelSpec::OUT_DIM;
            float crash_p = 1.0f / (1.0f + std::exp(-std::max(-8.0f, std::min(8.0f, p[6]))));
            float score = p[7] * 3.0f + p[0] * 1.2f + p[5] * 0.3f - crash_p * 5.0f;
            if (score > best_val) {
                best_val = score;
                best_k = k;
            }
        }
        if (best_score_out) *best_score_out = best_val;
        return best_k;
    }

private:
    BackendKind backend_;
    size_t batch_;
    PolicySpec spec_{};
    PolicyWeights weights_{};
    std::unique_ptr<AnePolicySession> ane_;
    std::unique_ptr<CpuPolicyRunner> cpu_;
    std::vector<uint16_t> in_f16_, out_f16_;
};

} // namespace gd
