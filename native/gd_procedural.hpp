#pragma once
// Procedural Gravity Defied track generator with curriculum difficulty [0.0 .. 1.0]:
// Generates valid TrackData instances spanning gentle rolling hills, tabletop jumps & gaps,
// technical rock staircases, and steep 100%-style vertical wall/spike climbs.
#include "gd_physics.hpp"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <random>
#include <vector>

namespace gd {

struct ProceduralTrackConfig {
    float difficulty = 0.5f;   // 0.0 (gentle hills) -> 1.0 (steep walls, gaps, spikes)
    float length_world = 850.0f; // total world X span
    uint32_t seed = 1337;
};

inline void finalize_track_geometry(TrackData& td, int32_t start_x_w, int32_t start_y_w, int32_t finish_x_w) {
    // Ensure strictly increasing x and compute edge normals + flag indices identical to LevelPack::parse_mrg.
    std::vector<TrackPoint> dedup;
    dedup.reserve(td.points.size());
    for (const auto& pt : td.points) {
        if (dedup.empty() || dedup.back().x < pt.x) {
            dedup.push_back(pt);
        }
    }
    td.points = std::move(dedup);
    td.start_pos_x = start_x_w * 8192;
    td.start_pos_y = start_y_w * 8192;
    td.finish_pos_x = finish_x_w * 8192;
    td.start_flag_point = 0;
    td.finish_flag_point = 0;

    const int n = static_cast<int>(td.points.size());
    td.edge_normals_f16.resize(n);
    for (int i = 0; i < n; ++i) {
        const int nxt = (i + 1) % n;
        const int32_t dx = td.points[nxt].x - td.points[i].x;
        const int32_t dy = td.points[nxt].y - td.points[i].y;
        const int32_t nx = -dy;
        const int32_t mag = max_abs_approx(nx, dx);
        td.edge_normals_f16[i] = {divide_f16(nx, mag), divide_f16(dx, mag)};
        if (td.start_flag_point == 0 && td.points[i].x > td.start_pos_x) td.start_flag_point = i + 1;
        if (td.finish_flag_point == 0 && td.points[i].x > td.finish_pos_x) td.finish_flag_point = i;
    }
    if (td.start_flag_point >= n) td.start_flag_point = std::min(n - 1, 2);
    if (td.finish_flag_point <= td.start_flag_point) td.finish_flag_point = std::max(0, n - 4);
}

inline TrackData generate_procedural_track(const ProceduralTrackConfig& cfg) {
    const float d = std::max(0.0f, std::min(1.0f, cfg.difficulty));
    std::mt19937 rng(cfg.seed);
    auto rf = [&](float lo, float hi) -> float {
        return lo + (hi - lo) * std::generate_canonical<float, 24>(rng);
    };
    auto ri = [&](int lo, int hi) -> int {
        std::uniform_int_distribution<int> dist(lo, hi);
        return dist(rng);
    };

    TrackData td;
    td.name = "proc_d" + std::to_string(int(std::round(d * 100))) + "_s" + std::to_string(cfg.seed);

    int32_t x = -60;
    int32_t y = 24;
    auto push_w = [&](int32_t wx, int32_t wy) {
        if (td.points.empty() || (wx * 8192) > td.points.back().x) {
            td.points.push_back({wx * 8192, wy * 8192});
        }
    };

    // Left boundary backstop + flat spawn runway (wheels comfortably settled above y=24)
    push_w(-90, 260);
    push_w(-65, 24);
    push_w(-20, 24);
    push_w(0, 24);
    push_w(35, 24);
    push_w(75, 24);

    const int32_t start_x_w = 22;
    const int32_t start_y_w = 42;
    x = 75;

    const int32_t target_end_x = static_cast<int32_t>(cfg.length_world);
    while (x < target_end_x) {
        // Sample obstacle archetype weighted by curriculum difficulty `d`
        float u = rf(0.0f, 1.0f);
        // 0: rolling hill, 1: launch ramp + drop gap, 2: rocky staircase, 3: steep wall / 100% spike, 4: downhill flow
        int kind = 0;
        if (d < 0.25f) {
            kind = (u < 0.55f) ? 0 : (u < 0.85f ? 4 : 1);
        } else if (d < 0.55f) {
            kind = (u < 0.28f) ? 0 : (u < 0.55f ? 1 : (u < 0.80f ? 2 : 4));
        } else if (d < 0.80f) {
            kind = (u < 0.15f) ? 0 : (u < 0.40f ? 1 : (u < 0.70f ? 2 : (u < 0.90f ? 3 : 4)));
        } else {
            kind = (u < 0.22f) ? 1 : (u < 0.52f ? 2 : (u < 0.88f ? 3 : 4));
        }

        if (kind == 0) {
            // Smooth sinusoidal crest / roller
            int segs = ri(5, 8);
            float amp = rf(6.0f, 14.0f + 16.0f * d);
            int32_t dx = ri(10, 16);
            int32_t base_y = y;
            for (int k = 1; k <= segs; ++k) {
                float phase = float(k) / float(segs) * float(M_PI);
                x += dx;
                y = base_y + static_cast<int32_t>(std::round(std::sin(phase) * amp));
                push_w(x, y);
            }
        } else if (kind == 1) {
            // Launch ramp + aerial gap/drop + tilted landing slope
            int ramp_segs = ri(2, 4);
            float ramp_rise = rf(10.0f, 18.0f + 22.0f * d);
            for (int k = 1; k <= ramp_segs; ++k) {
                float t = float(k) / float(ramp_segs);
                x += ri(10, 16);
                int32_t ry = y + static_cast<int32_t>(std::round(ramp_rise * (t * t)));
                push_w(x, ry);
            }
            y += static_cast<int32_t>(std::round(ramp_rise));
            // Drop gap (steep downward trench -> gap feel while staying single-valued X)
            int32_t drop = static_cast<int32_t>(std::round(rf(22.0f, 38.0f + 35.0f * d)));
            int32_t gap_w = static_cast<int32_t>(std::round(rf(14.0f, 24.0f + 22.0f * d)));
            x += 4;
            push_w(x, y - drop);
            x += gap_w;
            push_w(x, y - drop);
            // Catch ramp rising back partway and curving into landing
            int32_t catch_y = y - static_cast<int32_t>(std::round(rf(6.0f, 24.0f)));
            x += 6;
            push_w(x, catch_y);
            x += ri(18, 28);
            y = catch_y - ri(4, 12);
            push_w(x, y);
        } else if (kind == 2) {
            // Technical ascending/undulating staircase (wheelie + pre-load timing)
            int steps = ri(3, 5 + int(d * 3));
            for (int k = 0; k < steps; ++k) {
                int32_t step_h = static_cast<int32_t>(std::round(rf(4.0f, 9.0f + 9.0f * d)));
                int32_t step_w = ri(10, 18 - int(d * 4));
                x += 3;
                y += step_h;
                push_w(x, y);
                x += std::max(6, step_w);
                push_w(x, y + ri(-2, 2));
            }
        } else if (kind == 3) {
            // Extreme steep vertical step / sharp crest (trains bunny-hop pre-load & throttle control)
            int32_t runup = ri(18, 30);
            x += runup;
            push_w(x, y);
            int32_t ledge_h = static_cast<int32_t>(std::round(rf(12.0f, 18.0f + 24.0f * d)));
            int32_t ledge_dx = std::max(2, ri(2, 6 - int(d * 2)));
            x += ledge_dx;
            y += ledge_h;
            push_w(x, y);
            // Top plateau or short hump then drop
            x += ri(14, 24);
            y += ri(-3, 4);
            push_w(x, y);
            if (rf(0.0f, 1.0f) < 0.65f) {
                x += ri(14, 22);
                y -= static_cast<int32_t>(std::round(rf(10.0f, 20.0f + 16.0f * d)));
                push_w(x, y);
            }
        } else {
            // Fast downhill roller / pump section
            int segs = ri(4, 7);
            for (int k = 0; k < segs; ++k) {
                x += ri(14, 22);
                y -= static_cast<int32_t>(std::round(rf(4.0f, 12.0f + 10.0f * d)));
                push_w(x, y);
            }
            x += ri(18, 28);
            push_w(x, y);
        }
    }

    // Smooth flat finish runway + finish backstop
    int32_t finish_x_w = x + 35;
    push_w(finish_x_w, y);
    push_w(finish_x_w + 55, y);
    push_w(finish_x_w + 85, y + 180);

    finalize_track_geometry(td, start_x_w, start_y_w, finish_x_w);
    return td;
}

} // namespace gd
