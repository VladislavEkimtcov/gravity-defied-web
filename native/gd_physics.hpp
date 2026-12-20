#pragma once
// Bit-exact, thread-safe C++17 port of Gravity Defied fixed-point physics, .mrg loader,
// and FP16 observation extractors (both 64-dim vector and 32x12 Conv1D terrain patches).
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <string>
#include <vector>

namespace gd {

inline int32_t abs32(int32_t v) { return v < 0 ? -v : v; }

inline int32_t multiply_f16(int32_t a, int32_t b) {
    return static_cast<int32_t>((static_cast<int64_t>(a) * static_cast<int64_t>(b)) >> 16);
}

inline int32_t divide_f16(int32_t a, int32_t b) {
    if (b == 0) return a >= 0 ? INT32_MAX : INT32_MIN;
    __int128 num = static_cast<__int128>(a) << 32;
    __int128 q = num / static_cast<__int128>(b);
    return static_cast<int32_t>(q >> 16);
}

inline int32_t roundf_to_int(double v) {
    int32_t r = static_cast<int32_t>(std::llround(std::abs(v)));
    return v < 0.0 ? -r : r;
}

inline int32_t max_abs_approx(int32_t x, int32_t y) {
    int32_t ax = abs32(x), ay = abs32(y);
    int32_t mx = ay >= ax ? ay : ax;
    int32_t mn = ay >= ax ? ax : ay;
    return multiply_f16(64448, mx) + multiply_f16(28224, mn);
}

struct TrackPoint {
    int32_t x = 0;
    int32_t y = 0;
};

struct TrackData {
    std::string name;
    int32_t start_pos_x = 0;
    int32_t start_pos_y = 0;
    int32_t finish_pos_x = 13107200;
    int32_t start_flag_point = 0;
    int32_t finish_flag_point = 0;
    std::vector<TrackPoint> points;
    std::vector<TrackPoint> edge_normals_f16;

    int32_t start_x_f16() const { return points.empty() ? 0 : (points[start_flag_point].x << 1); }
    int32_t finish_x_f16() const { return points.empty() ? 0 : (points[finish_flag_point].x << 1); }
    int32_t start_pos_x_f16() const { return start_pos_x << 1; }
    int32_t start_pos_y_f16() const { return start_pos_y << 1; }

    int32_t get_progress_f16(int32_t sim_x_f16) const {
        if (points.empty()) return 0;
        int32_t var1 = sim_x_f16 >> 1;
        int32_t x0 = points[start_flag_point].x;
        int32_t x1 = points[finish_flag_point].x;
        int32_t var2 = var1 - x0;
        int32_t var3 = x1 - x0;
        return (abs32(var3) >= 3 && var2 <= var3) ? divide_f16(var2, var3) : 65536;
    }

    // World-unit ground height & slope at world_x (level.points / 8192 == sim_x / 16384).
    void ground_y_and_slope(double world_x, double& out_y, double& out_slope, int& out_idx) const {
        int n = static_cast<int>(points.size());
        if (n < 2) {
            out_y = 0.0;
            out_slope = 0.0;
            out_idx = 0;
            return;
        }
        double target = world_x * 8192.0;
        if (target <= points[0].x) {
            double dx = std::max(1e-6, (points[1].x - points[0].x) / 8192.0);
            double dy = (points[1].y - points[0].y) / 8192.0;
            out_y = points[0].y / 8192.0;
            out_slope = dy / dx;
            out_idx = 0;
            return;
        }
        if (target > points[n - 1].x) {
            double dx = std::max(1e-6, (points[n - 1].x - points[n - 2].x) / 8192.0);
            double dy = (points[n - 1].y - points[n - 2].y) / 8192.0;
            out_y = points[n - 1].y / 8192.0;
            out_slope = dy / dx;
            out_idx = n - 2;
            return;
        }
        int lo = 0, hi = n - 1;
        while (hi - lo > 1) {
            int mid = (lo + hi) >> 1;
            if (points[mid].x < target) lo = mid;
            else hi = mid;
        }
        double x0 = points[lo].x / 8192.0;
        double y0 = points[lo].y / 8192.0;
        double x1 = points[hi].x / 8192.0;
        double y1 = points[hi].y / 8192.0;
        double dx = std::max(1e-6, x1 - x0);
        double t = (world_x - x0) / dx;
        out_y = y0 + t * (y1 - y0);
        out_slope = (y1 - y0) / dx;
        out_idx = lo;
    }
};

// Distance (world units) from a point to the track polyline, scanning segments near x.
inline double track_distance(const TrackData& td, double x, double y) {
    const int n = int(td.points.size());
    if (n < 2) return 1e9;
    const double target = (x - 40.0) * 8192.0;
    int lo = 0, hi = n - 1;
    while (hi - lo > 1) {
        const int mid = (lo + hi) >> 1;
        if (td.points[mid].x < target) lo = mid;
        else hi = mid;
    }
    double best = 1e9;
    for (int i = std::max(0, lo - 1); i + 1 < n; ++i) {
        const double x0 = td.points[i].x / 8192.0, y0 = td.points[i].y / 8192.0;
        const double x1 = td.points[i + 1].x / 8192.0, y1 = td.points[i + 1].y / 8192.0;
        if (x0 > x + 40.0) break;
        const double dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy;
        double t = L2 > 1e-12 ? ((x - x0) * dx + (y - y0) * dy) / L2 : 0.0;
        t = t < 0 ? 0 : (t > 1 ? 1 : t);
        best = std::min(best, std::hypot(x - (x0 + t * dx), y - (y0 + t * dy)));
    }
    return best;
}

class LevelPack {
public:
    std::vector<TrackData> tracks[3]; // 0=Easy, 1=Medium, 2=Pro

    static LevelPack load_mrg(const std::string& path) {
        FILE* f = std::fopen(path.c_str(), "rb");
        if (!f) throw std::runtime_error("Cannot open MRG file: " + path);
        std::fseek(f, 0, SEEK_END);
        long sz = std::ftell(f);
        std::fseek(f, 0, SEEK_SET);
        std::vector<uint8_t> bytes(static_cast<size_t>(sz));
        if (sz > 0 && std::fread(bytes.data(), 1, bytes.size(), f) != bytes.size()) {
            std::fclose(f);
            throw std::runtime_error("Failed reading MRG file: " + path);
        }
        std::fclose(f);
        return parse_mrg(bytes.data(), bytes.size());
    }

    static LevelPack parse_mrg(const uint8_t* data, size_t len) {
        auto rd_i8 = [&](size_t& pos) -> int8_t {
            if (pos + 1 > len) throw std::runtime_error("MRG EOF");
            return static_cast<int8_t>(data[pos++]);
        };
        auto rd_i16_be = [&](size_t& pos) -> int16_t {
            if (pos + 2 > len) throw std::runtime_error("MRG EOF");
            uint16_t u = (uint16_t(data[pos]) << 8) | uint16_t(data[pos + 1]);
            pos += 2;
            return static_cast<int16_t>(u);
        };
        auto rd_i32_be = [&](size_t& pos) -> int32_t {
            if (pos + 4 > len) throw std::runtime_error("MRG EOF");
            uint32_t u = (uint32_t(data[pos]) << 24) | (uint32_t(data[pos + 1]) << 16) |
                         (uint32_t(data[pos + 2]) << 8) | uint32_t(data[pos + 3]);
            pos += 4;
            return static_cast<int32_t>(u);
        };

        LevelPack pack;
        size_t pos = 0;
        std::vector<int32_t> offsets[3];
        std::vector<std::string> names[3];
        for (int lv = 0; lv < 3; ++lv) {
            int32_t count = rd_i32_be(pos);
            offsets[lv].resize(count);
            names[lv].resize(count);
            for (int t = 0; t < count; ++t) {
                offsets[lv][t] = rd_i32_be(pos);
                char buf[41]{};
                int z = 40;
                for (int k = 0; k < 40; ++k) {
                    int8_t ch = rd_i8(pos);
                    buf[k] = static_cast<char>(ch);
                    if (ch == 0) {
                        z = k;
                        break;
                    }
                }
                std::string s(buf, z);
                std::replace(s.begin(), s.end(), '_', ' ');
                names[lv][t] = std::move(s);
            }
        }

        for (int lv = 0; lv < 3; ++lv) {
            pack.tracks[lv].resize(offsets[lv].size());
            for (size_t t = 0; t < offsets[lv].size(); ++t) {
                size_t p = static_cast<size_t>(offsets[lv][t]);
                TrackData& td = pack.tracks[lv][t];
                td.name = names[lv][t];
                int8_t c = rd_i8(p);
                if (c == 50) p += 20;
                int32_t spx = rd_i32_be(p);
                int32_t spy = rd_i32_be(p);
                int32_t fpx = rd_i32_be(p);
                int32_t fpy = rd_i32_be(p);
                (void)fpy;
                td.start_pos_x = spx;
                td.start_pos_y = spy;
                td.finish_pos_x = fpx;

                int16_t pcount = rd_i16_be(p);
                int32_t px = rd_i32_be(p);
                int32_t py = rd_i32_be(p);
                int32_t ox = px, oy = py;
                auto add_pt = [&](int32_t x, int32_t y) {
                    int32_t sx = (x << 16) >> 3;
                    int32_t sy = (y << 16) >> 3;
                    if (td.points.empty() || td.points.back().x < sx) td.points.push_back({sx, sy});
                };
                add_pt(px, py);
                for (int i = 1; i < pcount; ++i) {
                    int8_t m = rd_i8(p);
                    if (m == -1) {
                        ox = 0;
                        oy = 0;
                        px = rd_i32_be(p);
                        py = rd_i32_be(p);
                    } else {
                        px = m;
                        py = rd_i8(p);
                    }
                    ox += px;
                    oy += py;
                    add_pt(ox, oy);
                }

                int n = static_cast<int>(td.points.size());
                td.edge_normals_f16.resize(n);
                for (int i = 0; i < n; ++i) {
                    int nxt = (i + 1) % n;
                    int32_t dx = td.points[nxt].x - td.points[i].x;
                    int32_t dy = td.points[nxt].y - td.points[i].y;
                    int32_t nx = -dy;
                    int32_t mag = max_abs_approx(nx, dx);
                    td.edge_normals_f16[i] = {divide_f16(nx, mag), divide_f16(dx, mag)};
                    if (td.start_flag_point == 0 && td.points[i].x > td.start_pos_x) td.start_flag_point = i + 1;
                    if (td.finish_flag_point == 0 && td.points[i].x > td.finish_pos_x) td.finish_flag_point = i;
                }
            }
        }
        return pack;
    }
};

struct LeagueParams {
    int32_t physics_step_count = 1310;
    int32_t gravity_force_f16 = 1638400;
    int32_t tire_grip_f16 = 45875;
    int32_t tire_damping_f16 = 13107;
    int32_t tire_angular_damping_f16 = 39321;
    int32_t mass_scale_f16 = 1310720;
    int32_t constraint_angle_f16 = 262144;
    int32_t torque_damping_f16 = 6553;
    int32_t p1 = 32768, p2 = 32768, p3 = 1114112, p4 = 65536000, p5 = 3276800;
    int32_t p6 = 6553, p7 = 26214, p8 = 26214, p9 = 327680, p10 = 19660800;
    int league_id = 1;

    static LeagueParams for_league(int league) {
        LeagueParams lp;
        lp.league_id = league;
        switch (league) {
            case 0:
                lp.p1 = 19660; lp.p2 = 19660; lp.p3 = 1114112; lp.p4 = 52428800; lp.p5 = 3276800;
                lp.p6 = 327; lp.p7 = 0; lp.p8 = 32768; lp.p9 = 327680; lp.p10 = 19660800;
                break;
            case 1:
                lp.p1 = 32768; lp.p2 = 32768; lp.p3 = 1114112; lp.p4 = 65536000; lp.p5 = 3276800;
                lp.p6 = 6553; lp.p7 = 26214; lp.p8 = 26214; lp.p9 = 327680; lp.p10 = 19660800;
                break;
            case 2:
                lp.p1 = 32768; lp.p2 = 32768; lp.p3 = 1310720; lp.p4 = 75366400; lp.p5 = 3473408;
                lp.p6 = 6553; lp.p7 = 26214; lp.p8 = 39321; lp.p9 = 327680; lp.p10 = 21626880;
                break;
            case 3:
            default:
                lp.p1 = 32768; lp.p2 = 32768; lp.p3 = 1441792; lp.p4 = 78643200; lp.p5 = 3538944;
                lp.p6 = 6553; lp.p7 = 26214; lp.p8 = 65536; lp.p9 = 1310720; lp.p10 = 21626880;
                break;
        }
        return lp;
    }
};

struct DomainRandConfig {
    bool enabled = false;
    float gravity_jitter = 0.08f;    // +-8% gravity scale
    float grip_jitter = 0.10f;       // +-10% tire grip
    float suspension_jitter = 0.08f; // +-8% spring stiffness & angle
    float damping_jitter = 0.10f;    // +-10% tire/angular damping
    float mass_jitter = 0.06f;       // +-6% mass scale
};

struct MotoComponent {
    int32_t x = 0, y = 0, angle = 0;
    int32_t vx = 0, vy = 0, omega = 0;
    int32_t fx = 0, fy = 0, torque = 0;
};

struct BikePart {
    int32_t collision_radius_f16 = 0;
    int32_t collision_shape_idx = 0;
    int32_t inverse_mass_f16 = 0;
    int32_t angular_force_factor_f16 = 0;
    MotoComponent c[6]{};
};

struct Constraint {
    int32_t x = 0, y = 0, angle = 0;
};

struct CollisionCursor {
    int32_t start_idx = 0, end_idx = 0;
    int32_t start_x = 0, end_x = 0;
};

struct BikeSim {
    static constexpr int32_t SHAPE_RADII[3] = {114688, 65536, 32768};

    const TrackData* track = nullptr;
    LeagueParams lp;
    int32_t outer_sq[3]{};
    int32_t inner_sq[3]{};
    bool perspective = true;

    BikePart parts[6]{};
    Constraint constraints[10]{};
    CollisionCursor cursor{};

    int index01 = 0;
    int index10 = 1;
    int collision_body_idx = -1;
    int32_t wheel_torque_f16 = 0;
    int32_t col_nx = 0, col_ny = 0;
    bool is_crashed = false;
    bool is_rider_down = false;
    int32_t rider_pose_blend = 32768;
    int32_t rotation_speed = 0;

    bool in_accel = false, in_brake = false, in_back = false, in_fwd = false;
    bool in_up = false, in_down = false, in_left = false, in_right = false;
    bool finish_latched = false;
    bool is_track_finished = false;
    bool ai_mode = false;

    // Domain randomization state (disabled by default for golden bit-parity)
    DomainRandConfig domain_rand{};
    LeagueParams base_lp{};
    uint32_t dr_rng = 0x9e3779b9u;

    // Observation & temporal tracking state (4-frame stack x 16 bike/suspension/contact features = 64 floats)
    static constexpr int TEMPORAL_FRAMES = 4;
    static constexpr int TEMPORAL_STRIDE = 16;
    int obs_step = 0;
    double prev_pitch = NAN;
    double prev_fx = NAN;
    double speed_ema = 0.0;
    float prev_throttle = 0.0f;
    float prev_lean = 0.0f;
    float temporal_hist[TEMPORAL_FRAMES * TEMPORAL_STRIDE]{};
    bool temporal_primed = false;

    BikeSim() {
        for (int i = 0; i < 3; ++i) {
            int32_t o = (SHAPE_RADII[i] + 19660) >> 1;
            int32_t inn = (SHAPE_RADII[i] - 19660) >> 1;
            outer_sq[i] = multiply_f16(o, o);
            inner_sq[i] = multiply_f16(inn, inn);
        }
    }

    void bind(const TrackData* td, int league) {
        track = td;
        base_lp = LeagueParams::for_league(league);
        lp = base_lp;
        reset();
    }

    void reset() {
        if (!track) return;
        lp = base_lp;
        if (domain_rand.enabled) {
            auto next_signed = [&]() -> float {
                dr_rng ^= dr_rng << 13;
                dr_rng ^= dr_rng >> 17;
                dr_rng ^= dr_rng << 5;
                return (dr_rng / 4294967296.0f) * 2.0f - 1.0f;
            };
            auto scale_i32 = [&](int32_t base, float jitter) -> int32_t {
                float mult = 1.0f + next_signed() * jitter;
                return static_cast<int32_t>(std::llround(static_cast<double>(base) * mult));
            };
            lp.gravity_force_f16 = scale_i32(base_lp.gravity_force_f16, domain_rand.gravity_jitter);
            lp.tire_grip_f16 = scale_i32(base_lp.tire_grip_f16, domain_rand.grip_jitter);
            lp.p10 = scale_i32(base_lp.p10, domain_rand.suspension_jitter);
            lp.tire_damping_f16 = scale_i32(base_lp.tire_damping_f16, domain_rand.damping_jitter);
            lp.tire_angular_damping_f16 = scale_i32(base_lp.tire_angular_damping_f16, domain_rand.damping_jitter);
            lp.mass_scale_f16 = scale_i32(base_lp.mass_scale_f16, domain_rand.mass_jitter);
        }
        const int32_t sx = track->start_pos_x_f16();
        const int32_t sy = track->start_pos_y_f16();
        index01 = 0;
        index10 = 1;
        collision_body_idx = -1;
        wheel_torque_f16 = 0;
        rotation_speed = 0;
        is_crashed = false;
        is_rider_down = false;
        rider_pose_blend = 32768;
        finish_latched = false;
        is_track_finished = false;
        in_accel = in_brake = in_back = in_fwd = false;
        in_up = in_down = in_left = in_right = false;

        for (int i = 0; i < 6; ++i) {
            int32_t m = 0, sh = 0, dx = 0, dy = 0, ang_f = 0;
            switch (i) {
                case 0: sh = 1; m = 360448; dx = 0; dy = 0; break;
                case 1: sh = 0; m = 98304; dx = 229376; dy = 0; break;
                case 2: sh = 0; m = 360448; dx = -229376; dy = 0; ang_f = 21626; break;
                case 3: sh = 1; m = 229376; dx = 131072; dy = 196608; break;
                case 4: sh = 1; m = 229376; dx = -131072; dy = 196608; break;
                case 5: sh = 2; m = 294912; dx = 0; dy = 327680; break;
            }
            parts[i] = BikePart{};
            parts[i].collision_radius_f16 = SHAPE_RADII[sh];
            parts[i].collision_shape_idx = sh;
            parts[i].inverse_mass_f16 = multiply_f16(divide_f16(65536, m), lp.mass_scale_f16);
            parts[i].c[0].x = sx + dx;
            parts[i].c[0].y = sy + dy;
            parts[i].c[5].x = sx + dx;
            parts[i].c[5].y = sy + dy;
            parts[i].angular_force_factor_f16 = ang_f;
        }
        for (int i = 0; i < 10; ++i) {
            constraints[i].x = lp.p10;
            constraints[i].angle = lp.constraint_angle_f16;
        }
        constraints[0].y = 229376; constraints[1].y = 229376;
        constraints[2].y = 236293; constraints[3].y = 236293;
        constraints[4].y = 262144;
        constraints[5].y = 219814; constraints[6].y = 219814;
        constraints[7].y = 185363; constraints[8].y = 185363;
        constraints[9].y = 327680;
        constraints[5].angle = multiply_f16(lp.constraint_angle_f16, 45875);
        constraints[6].x = multiply_f16(6553, lp.p10);
        constraints[5].x = multiply_f16(6553, lp.p10);
        constraints[9].x = multiply_f16(72089, lp.p10);
        constraints[8].x = multiply_f16(72089, lp.p10);
        constraints[7].x = multiply_f16(72089, lp.p10);
        cursor = CollisionCursor{};
        obs_step = 0;
        prev_pitch = NAN;
        prev_fx = NAN;
        speed_ema = 0.0;
        prev_throttle = 0.0f;
        prev_lean = 0.0f;
        std::memset(temporal_hist, 0, sizeof(temporal_hist));
        temporal_primed = false;
        pose_count = 0;
    }

    void set_input(int throttle, int lean) {
        if (ai_mode) return;
        in_up = throttle > 0;
        in_down = throttle < 0;
        in_right = lean > 0;
        in_left = lean < 0;
    }

    int32_t progress_f16() const {
        if (!track) return 0;
        int32_t fx = parts[1].c[index01].x;
        int32_t rx = parts[2].c[index01].x;
        int32_t x = is_crashed ? parts[0].c[index01].x : (fx < rx ? rx : fx);
        int32_t p = track->get_progress_f16(x);
        return p < 0 ? 0 : (p > 65536 ? 65536 : p);
    }

    int update_physics() {
        in_accel = in_up;
        in_brake = in_down;
        in_back = in_left;
        in_fwd = in_right;
        update_bike_control();
        int res = solve_physics_step(lp.physics_step_count);
        if (res != 5 && !is_rider_down) {
            if (is_crashed) return 3;
            if (parts[1].c[index01].x < track->start_x_f16()) {
                is_track_finished = false;
                return 4;
            }
            return res;
        }
        return 5;
    }

    // Extracts 64-dim vector observation directly into FP16 (_Float16) buffer.
    void extract_vec64_f16(_Float16* out) {
        float tmp[64];
        extract_vec64_f32(tmp);
        for (int i = 0; i < 64; ++i) out[i] = static_cast<_Float16>(tmp[i]);
    }

    void extract_vec64_f32(float* out) {
        const auto& front = parts[1].c[index01];
        const auto& rear = parts[2].c[index01];
        const auto& chassis = parts[0].c[index01];
        const auto& head = parts[5].c[index01];

        double fx = front.x / 16384.0, fy = front.y / 16384.0;
        double rx = rear.x / 16384.0, ry = rear.y / 16384.0;
        double cx = chassis.x / 16384.0, cy = chassis.y / 16384.0;
        double hx = head.x / 16384.0, hy = head.y / 16384.0;
        double pitch = std::atan2(fy - ry, fx - rx);
        auto angle_diff = [](double a, double b) { return std::atan2(std::sin(a - b), std::cos(a - b)); };
        double pitch_vel = std::isnan(prev_pitch) ? 0.0 : angle_diff(pitch, prev_pitch);
        prev_pitch = pitch;
        if (!std::isnan(prev_fx)) speed_ema += ((fx - prev_fx) / 0.02 - speed_ema) * 0.3;
        prev_fx = fx;
        obs_step++;

        double fgy = 0, fsl = 0, rgy = 0, rsl = 0;
        int fidx = 0, ridx = 0;
        track->ground_y_and_slope(fx, fgy, fsl, fidx);
        track->ground_y_and_slope(rx, rgy, rsl, ridx);
        double chord = std::atan((fgy - rgy) / std::max(1.0, fx - rx));

        double look_sum = 0.0;
        for (int d = 5; d <= 55; d += 5) {
            double gy, gs;
            int gi;
            track->ground_y_and_slope(fx + d, gy, gs, gi);
            look_sum += std::atan(gs);
        }
        double avg_ahead = look_sum / 11.0;
        double max_step = 0.0, dist_step = 999.0, gap_drop = 0.0, dist_gap = 999.0;
        bool has_gap = false;
        int npts = static_cast<int>(track->points.size());
        for (int i = std::max(0, fidx - 1); i < npts - 1; ++i) {
            double x0 = track->points[i].x / 8192.0, y0 = track->points[i].y / 8192.0;
            double x1 = track->points[i + 1].x / 8192.0, y1 = track->points[i + 1].y / 8192.0;
            if (x0 > fx + 65.0) break;
            double dx = std::max(1.0, x1 - x0), dy = y1 - y0, sl = dy / dx;
            if (sl > 0.7 && dy > 10.0 && x1 > fx - 2.0 && dy > max_step) {
                max_step = dy;
                dist_step = std::max(0.0, x0 - fx);
            }
            if (sl < -1.0 && dy < -20.0 && x1 > fx - 5.0) {
                has_gap = true;
                gap_drop = std::min(gap_drop, dy);
                dist_gap = std::min(dist_gap, std::max(0.0, x0 - fx));
            }
        }

        auto clampf = [](double v, double lo, double hi) -> float {
            return static_cast<float>(v < lo ? lo : (v > hi ? hi : v));
        };
        double fc = fy - fgy - 7.0, rc = ry - rgy - 7.0;
        out[0] = static_cast<float>(std::sin(pitch));
        out[1] = static_cast<float>(std::cos(pitch));
        out[2] = static_cast<float>(pitch / M_PI);
        out[3] = clampf(pitch_vel * 12.0, -4.0, 4.0);
        out[4] = clampf(angle_diff(pitch, chord) / M_PI, -1.0, 1.0);
        out[5] = clampf(chassis.vx / 65536.0 / 40.0, -3.0, 3.0);
        out[6] = clampf(chassis.vy / 65536.0 / 40.0, -3.0, 3.0);
        out[7] = clampf(front.vx / 65536.0 / 40.0, -3.0, 3.0);
        out[8] = clampf(front.vy / 65536.0 / 40.0, -3.0, 3.0);
        out[9] = clampf(rear.vx / 65536.0 / 40.0, -3.0, 3.0);
        out[10] = clampf(rear.vy / 65536.0 / 40.0, -3.0, 3.0);
        out[11] = clampf(speed_ema / 40.0, -3.0, 3.0);
        out[12] = clampf(front.omega / 65536.0 / 12.0, -4.0, 4.0);
        out[13] = clampf(rear.omega / 65536.0 / 12.0, -4.0, 4.0);
        out[14] = clampf((hx - cx) / 10.0, -3.0, 3.0);
        out[15] = clampf((hy - cy) / 10.0, -3.0, 3.0);
        out[16] = clampf((fy - cy) / 10.0, -3.0, 3.0);
        out[17] = clampf((ry - cy) / 10.0, -3.0, 3.0);
        out[18] = clampf(fc / 20.0, -2.0, 4.0);
        out[19] = clampf(rc / 20.0, -2.0, 4.0);
        out[20] = (fc > 5.0 && rc > 5.0) ? 1.0f : 0.0f;
        out[21] = static_cast<float>(std::atan(fsl) / (M_PI * 0.5));
        out[22] = static_cast<float>(std::atan(rsl) / (M_PI * 0.5));
        out[23] = static_cast<float>(chord / (M_PI * 0.5));
        out[24] = static_cast<float>(avg_ahead / (M_PI * 0.5));
        out[25] = clampf(max_step / 30.0, 0.0, 3.0);
        out[26] = clampf(dist_step / 65.0, 0.0, 1.5);
        out[27] = has_gap ? 1.0f : 0.0f;
        out[28] = clampf(gap_drop / 30.0, -3.0, 0.0);
        out[29] = clampf(dist_gap / 65.0, 0.0, 1.5);
        out[30] = prev_throttle;
        out[31] = prev_lean;
        out[32] = lp.league_id == 0 ? 1.0f : 0.0f;
        out[33] = lp.league_id == 1 ? 1.0f : 0.0f;
        out[34] = lp.league_id == 2 ? 1.0f : 0.0f;
        out[35] = lp.league_id == 3 ? 1.0f : 0.0f;

        static constexpr double OFFSETS[14] = {-8, -3, 0, 3, 6, 10, 15, 21, 28, 36, 45, 58, 75, 96};
        for (int i = 0; i < 14; ++i) {
            double gy, gs;
            int gi;
            track->ground_y_and_slope(fx + OFFSETS[i], gy, gs, gi);
            out[36 + i * 2] = clampf((gy - fy) / 25.0, -4.0, 4.0);
            out[36 + i * 2 + 1] = static_cast<float>(std::atan(gs) / (M_PI * 0.5));
        }
    }

    // Extracts rich terrain lookahead (`conv_windows` sliding K=3 windows x 12ch) +
    // temporal frame-stacked bike/suspension memory (`bike_dim`: 64 = 4 ticks x 16 features, or 32 single-frame) directly to FP16.
    // Segment features per sample step s in [0..conv_windows+1]: [rel_x, rel_y, slope, curvature].
    void extract_conv_terrain_f16(_Float16* out_patches, _Float16* out_bike,
                                  int conv_windows = 32, int bike_dim = 64) {
        const auto& front = parts[1].c[index01];
        const auto& rear = parts[2].c[index01];
        const auto& chassis = parts[0].c[index01];
        const auto& head = parts[5].c[index01];

        double fx = front.x / 16384.0, fy = front.y / 16384.0;
        double rx = rear.x / 16384.0, ry = rear.y / 16384.0;
        double cx = chassis.x / 16384.0, cy = chassis.y / 16384.0;
        double hx = head.x / 16384.0;
        (void)head;
        double pitch = std::atan2(fy - ry, fx - rx);
        auto angle_diff = [](double a, double b) { return std::atan2(std::sin(a - b), std::cos(a - b)); };
        double pitch_vel = std::isnan(prev_pitch) ? 0.0 : angle_diff(pitch, prev_pitch);
        prev_pitch = pitch;
        if (!std::isnan(prev_fx)) speed_ema += ((fx - prev_fx) / 0.02 - speed_ema) * 0.3;
        prev_fx = fx;
        obs_step++;

        double fgy = 0, fsl = 0, rgy = 0, rsl = 0;
        int fidx = 0, ridx = 0;
        track->ground_y_and_slope(fx, fgy, fsl, fidx);
        track->ground_y_and_slope(rx, rgy, rsl, ridx);
        double fc = fy - fgy - 7.0, rc = ry - rgy - 7.0;

        auto clampf = [](double v, double lo, double hi) -> float {
            return static_cast<float>(v < lo ? lo : (v > hi ? hi : v));
        };

        // 16-dim instantaneous bike + suspension compression + wheel contact + action frame
        float cur_frame[TEMPORAL_STRIDE];
        double f_susp = std::hypot(fx - cx, fy - cy);
        double r_susp = std::hypot(rx - cx, ry - cy);
        cur_frame[0] = static_cast<float>(std::sin(pitch));
        cur_frame[1] = static_cast<float>(std::cos(pitch));
        cur_frame[2] = clampf(pitch_vel * 12.0, -4.0, 4.0);
        cur_frame[3] = clampf(chassis.vx / 65536.0 / 40.0, -3.0, 3.0);
        cur_frame[4] = clampf(chassis.vy / 65536.0 / 40.0, -3.0, 3.0);
        cur_frame[5] = clampf(speed_ema / 40.0, -3.0, 3.0);
        cur_frame[6] = clampf(front.omega / 65536.0 / 12.0, -4.0, 4.0);
        cur_frame[7] = clampf(rear.omega / 65536.0 / 12.0, -4.0, 4.0);
        cur_frame[8] = clampf((f_susp - 14.0) / 8.0, -2.0, 2.0); // front suspension extension
        cur_frame[9] = clampf((r_susp - 14.0) / 8.0, -2.0, 2.0); // rear suspension extension
        cur_frame[10] = clampf(fc / 20.0, -2.0, 4.0);            // front clearance
        cur_frame[11] = clampf(rc / 20.0, -2.0, 4.0);            // rear clearance
        cur_frame[12] = (fc > 5.0 && rc > 5.0) ? 1.0f : 0.0f;    // airborne flag
        cur_frame[13] = clampf((hx - cx) / 10.0, -3.0, 3.0);     // rider lean posture X
        cur_frame[14] = prev_throttle;
        cur_frame[15] = prev_lean;

        if (!temporal_primed) {
            for (int f = 0; f < TEMPORAL_FRAMES; ++f) {
                std::memcpy(temporal_hist + f * TEMPORAL_STRIDE, cur_frame, sizeof(cur_frame));
            }
            temporal_primed = true;
        } else {
            std::memmove(temporal_hist, temporal_hist + TEMPORAL_STRIDE,
                         (TEMPORAL_FRAMES - 1) * TEMPORAL_STRIDE * sizeof(float));
            std::memcpy(temporal_hist + (TEMPORAL_FRAMES - 1) * TEMPORAL_STRIDE, cur_frame, sizeof(cur_frame));
        }

        if (bike_dim == 64) {
            for (int i = 0; i < 64; ++i) out_bike[i] = static_cast<_Float16>(temporal_hist[i]);
        } else {
            // Backward-compatible 32-dim slice
            for (int i = 0; i < std::min(bike_dim, 16); ++i) out_bike[i] = static_cast<_Float16>(cur_frame[i]);
            for (int i = 16; i < bike_dim; ++i) out_bike[i] = static_cast<_Float16>(temporal_hist[i % 64]);
        }

        // Spatial terrain ribbon with near-field resolution + long-horizon lookahead + curvature (stack buffer, 0 allocs)
        const int cw = std::min(conv_windows, 128);
        const int n_samples = cw + 2;
        float segs[130 * 4];
        double prev_ang = std::atan(fsl);
        const double step_dx = 128.0 / std::max(1, n_samples - 2);
        for (int s = 0; s < n_samples; ++s) {
            double dx = -6.0 + s * step_dx;
            double gy, gs;
            int gi;
            track->ground_y_and_slope(fx + dx, gy, gs, gi);
            double ang = std::atan(gs);
            double curv = std::atan2(std::sin(ang - prev_ang), std::cos(ang - prev_ang));
            prev_ang = ang;
            segs[s * 4 + 0] = clampf(dx / 60.0, -1.0, 2.5);
            segs[s * 4 + 1] = clampf((gy - fy) / 25.0, -4.0, 4.0);
            segs[s * 4 + 2] = clampf(ang / (M_PI * 0.5), -1.0, 1.0);
            segs[s * 4 + 3] = clampf(curv * 2.5, -2.0, 2.0);
        }
        // Pack `conv_windows` K=3 windows: [s, s+1, s+2] -> 12 floats per window
        for (int w = 0; w < conv_windows; ++w) {
            _Float16* dst = out_patches + w * 12;
            for (int k = 0; k < 3; ++k) {
                for (int c = 0; c < 4; ++c) {
                    dst[k * 4 + c] = static_cast<_Float16>(segs[(w + k) * 4 + c]);
                }
            }
        }
    }

    // V3 observation (`ANE2` file with bike_dim = 72): the V2 spatial patches + 4x16 temporal stack,
    // then 8 static context features (mirrored by ObsTracker.extractV3 in server/bots/obs.ts):
    //   [64..67] league one-hot, [68] distance to finish / 128, [69] track progress,
    //   [70] rider head height above chassis, [71] head clearance above the ground under it.
    static constexpr int V3_BIKE_DIM = 72;
    void extract_v3_f16(_Float16* out_patches, _Float16* out_bike, int conv_windows = 32) {
        extract_conv_terrain_f16(out_patches, out_bike, conv_windows, 64);
        float extra[8];
        v3_extras(extra);
        for (int i = 0; i < 8; ++i) out_bike[64 + i] = static_cast<_Float16>(extra[i]);
    }

    void v3_extras(float* out) const {
        const auto& front = parts[1].c[index01];
        const auto& rear = parts[2].c[index01];
        const auto& chassis = parts[0].c[index01];
        const auto& head = parts[5].c[index01];
        auto clampf = [](double v, double lo, double hi) -> float {
            return static_cast<float>(v < lo ? lo : (v > hi ? hi : v));
        };
        const double fx = front.x / 16384.0, rx = rear.x / 16384.0;
        const double cy = chassis.y / 16384.0;
        const double hx = head.x / 16384.0, hy = head.y / 16384.0;
        const double x0 = track->points[track->start_flag_point].x / 8192.0;
        const double x1 = track->points[track->finish_flag_point].x / 8192.0;
        const double lead = fx > rx ? fx : rx;
        double hgy, hgs;
        int hgi;
        track->ground_y_and_slope(hx, hgy, hgs, hgi);
        for (int l = 0; l < 4; ++l) out[l] = lp.league_id == l ? 1.0f : 0.0f;
        out[4] = clampf((x1 - fx) / 128.0, 0.0, 1.5);
        out[5] = clampf((lead - x0) / std::max(1.0, x1 - x0), 0.0, 1.0);
        out[6] = clampf((hy - cy) / 10.0, -3.0, 3.0);
        out[7] = clampf((hy - hgy) / 20.0, -2.0, 4.0);
    }

    // V4 vision wire (112 floats; mirrored by ObsTracker.extractV4): what the ANE worker needs to draw
    // the bike's view (see gd_vision.hpp):
    //   [0] track slot (filled by the server), [1] 0, [2..73] the V3 bike vector (64 temporal + 8 context),
    //   [74,75] camera = chassis world x, y, [76..111] the 6 parts at ticks t, t-4, t-8 relative to the camera.
    static constexpr int WIRE = 112;
    static constexpr int POSE_RING = 9;
    double pose_ring[POSE_RING][12]{};
    int pose_count = 0;

    void extract_wire(float* out) {
        _Float16 p16[32 * 12], b16[V3_BIKE_DIM];
        extract_v3_f16(p16, b16);
        out[0] = 0.0f;
        out[1] = 0.0f;
        for (int i = 0; i < V3_BIKE_DIM; ++i) out[2 + i] = float(b16[i]);
        double* cur = pose_ring[pose_count % POSE_RING];
        for (int i = 0; i < 6; ++i) {
            cur[i * 2] = parts[i].c[index01].x / 16384.0;
            cur[i * 2 + 1] = parts[i].c[index01].y / 16384.0;
        }
        const double camx = cur[0], camy = cur[1];
        out[74] = float(camx);
        out[75] = float(camy);
        static constexpr int LAGS[3] = {0, 4, 8};
        for (int f = 0; f < 3; ++f) {
            const int idx = pose_count - LAGS[f];
            const double* src = pose_ring[(idx < 0 ? 0 : idx) % POSE_RING]; // before t-lag existed: first pose
            for (int i = 0; i < 12; i += 2) {
                out[76 + f * 12 + i] = float(src[i] - camx);
                out[76 + f * 12 + i + 1] = float(src[i + 1] - camy);
            }
        }
        ++pose_count;
    }

private:
    void update_bike_control() {
        if (is_crashed) return;
        int32_t v1 = parts[1].c[index01].x - parts[2].c[index01].x;
        int32_t v2 = parts[1].c[index01].y - parts[2].c[index01].y;
        int32_t v3 = max_abs_approx(v1, v2);
        v1 = divide_f16(v1, v3);
        v2 = divide_f16(v2, v3);

        if (in_accel && wheel_torque_f16 >= -lp.p4) wheel_torque_f16 -= lp.p5;
        if (in_brake) {
            wheel_torque_f16 = 0;
            parts[1].c[index01].omega = multiply_f16(parts[1].c[index01].omega, 65536 - lp.p6);
            parts[2].c[index01].omega = multiply_f16(parts[2].c[index01].omega, 65536 - lp.p6);
            if (parts[1].c[index01].omega < 6553) parts[1].c[index01].omega = 0;
            if (parts[2].c[index01].omega < 6553) parts[2].c[index01].omega = 0;
        }

        parts[0].inverse_mass_f16 = multiply_f16(11915, lp.mass_scale_f16);
        parts[4].inverse_mass_f16 = multiply_f16(18724, lp.mass_scale_f16);
        parts[3].inverse_mass_f16 = multiply_f16(18724, lp.mass_scale_f16);
        parts[1].inverse_mass_f16 = multiply_f16(43690, lp.mass_scale_f16);
        parts[2].inverse_mass_f16 = multiply_f16(11915, lp.mass_scale_f16);
        parts[5].inverse_mass_f16 = multiply_f16(14563, lp.mass_scale_f16);

        if (in_back) {
            parts[0].inverse_mass_f16 = multiply_f16(18724, lp.mass_scale_f16);
            parts[4].inverse_mass_f16 = multiply_f16(14563, lp.mass_scale_f16);
            parts[3].inverse_mass_f16 = multiply_f16(18724, lp.mass_scale_f16);
            parts[1].inverse_mass_f16 = multiply_f16(43690, lp.mass_scale_f16);
            parts[2].inverse_mass_f16 = multiply_f16(10082, lp.mass_scale_f16);
        } else if (in_fwd) {
            parts[0].inverse_mass_f16 = multiply_f16(18724, lp.mass_scale_f16);
            parts[4].inverse_mass_f16 = multiply_f16(18724, lp.mass_scale_f16);
            parts[3].inverse_mass_f16 = multiply_f16(14563, lp.mass_scale_f16);
            parts[1].inverse_mass_f16 = multiply_f16(26214, lp.mass_scale_f16);
            parts[2].inverse_mass_f16 = multiply_f16(11915, lp.mass_scale_f16);
        }

        if (in_back || in_fwd) {
            int32_t v4 = -v2;
            if (in_back && rotation_speed > -lp.p9) {
                int32_t v6 = 65536;
                if (rotation_speed < 0) v6 = divide_f16(lp.p9 - abs32(rotation_speed), lp.p9);
                int32_t v7 = multiply_f16(lp.p8, v6);
                int32_t v8 = multiply_f16(v4, v7);
                int32_t v9 = multiply_f16(v1, v7);
                int32_t v10 = multiply_f16(v1, v7);
                int32_t v11 = multiply_f16(v2, v7);
                if (rider_pose_blend > 32768) rider_pose_blend = rider_pose_blend - 1638 < 0 ? 0 : rider_pose_blend - 1638;
                else rider_pose_blend = rider_pose_blend - 3276 < 0 ? 0 : rider_pose_blend - 3276;
                parts[4].c[index01].vx -= v8; parts[4].c[index01].vy -= v9;
                parts[3].c[index01].vx += v8; parts[3].c[index01].vy += v9;
                parts[5].c[index01].vx -= v10; parts[5].c[index01].vy -= v11;
            }
            if (in_fwd && rotation_speed < lp.p9) {
                int32_t v6 = 65536;
                if (rotation_speed > 0) v6 = divide_f16(lp.p9 - rotation_speed, lp.p9);
                int32_t v7 = multiply_f16(lp.p8, v6);
                int32_t v8 = multiply_f16(v4, v7);
                int32_t v9 = multiply_f16(v1, v7);
                int32_t v10 = multiply_f16(v1, v7);
                int32_t v11 = multiply_f16(v2, v7);
                if (rider_pose_blend > 32768) rider_pose_blend = rider_pose_blend + 1638 < 65536 ? rider_pose_blend + 1638 : 65536;
                else rider_pose_blend = rider_pose_blend + 3276 < 65536 ? rider_pose_blend + 3276 : 65536;
                parts[4].c[index01].vx += v8; parts[4].c[index01].vy += v9;
                parts[3].c[index01].vx -= v8; parts[3].c[index01].vy -= v9;
                parts[5].c[index01].vx += v10; parts[5].c[index01].vy += v11;
            }
            return;
        }
        if (rider_pose_blend < 26214) { rider_pose_blend += 3276; return; }
        if (rider_pose_blend > 39321) { rider_pose_blend -= 3276; return; }
        rider_pose_blend = 32768;
    }

    int solve_physics_step(int32_t dt) {
        bool lat = finish_latched;
        int32_t v3 = 0, v4 = dt;
        while (v3 < dt) {
            step_simulation(v4 - v3);
            bool passed = !lat && (parts[1].c[index10].x > track->finish_x_f16() || parts[2].c[index10].x > track->finish_x_f16());
            int v5 = passed ? 3 : detect_collision_for_step(index10);
            if (!lat && finish_latched) return v5 != 3 ? 2 : 1;
            if (v5 == 0) {
                v4 = (v3 + v4) >> 1;
                if (v4 <= v3) return 5;
                continue;
            }
            if (v5 == 3) {
                finish_latched = true;
                v4 = (v3 + v4) >> 1;
            } else {
                if (v5 == 1) {
                    int v6 = 0;
                    do {
                        resolve_collision(index10);
                        v6 = detect_collision_for_step(index10);
                        if (v6 == 0) return 5;
                    } while (v6 != 2);
                }
                v3 = v4;
                v4 = dt;
                index01 = 1 - index01;
                index10 = 1 - index10;
            }
        }
        int32_t dx = parts[1].c[index01].x - parts[2].c[index01].x;
        int32_t dy = parts[1].c[index01].y - parts[2].c[index01].y;
        int32_t dist2 = multiply_f16(dx, dx) + multiply_f16(dy, dy);
        if (dist2 < 983040 || dist2 > 4587520) is_crashed = true;
        return 0;
    }

    void solve_constraint(int a, int ci, int b, int idx, int32_t scale) {
        auto& ca = parts[a].c[idx];
        auto& cb = parts[b].c[idx];
        const auto& c = constraints[ci];
        int32_t dx = ca.x - cb.x, dy = ca.y - cb.y;
        int32_t mag = max_abs_approx(dx, dy);
        if (abs32(mag) >= 3) {
            dx = divide_f16(dx, mag);
            dy = divide_f16(dy, mag);
            int32_t err = mag - c.y;
            int32_t fx = multiply_f16(dx, multiply_f16(err, c.x));
            int32_t fy = multiply_f16(dy, multiply_f16(err, c.x));
            int32_t dvx = ca.vx - cb.vx, dvy = ca.vy - cb.vy;
            int32_t damp = multiply_f16(multiply_f16(dx, dvx) + multiply_f16(dy, dvy), c.angle);
            fx = multiply_f16(fx + multiply_f16(dx, damp), scale);
            fy = multiply_f16(fy + multiply_f16(dy, damp), scale);
            ca.fx -= fx; ca.fy -= fy;
            cb.fx += fx; cb.fy += fy;
        }
    }

    void accumulate_forces(int idx) {
        for (int i = 0; i < 6; ++i) {
            auto& c = parts[i].c[idx];
            c.fx = 0; c.fy = 0; c.torque = 0;
            c.fy -= divide_f16(lp.gravity_force_f16, parts[i].inverse_mass_f16);
        }
        if (!is_crashed) {
            solve_constraint(0, 1, 2, idx, 65536);
            solve_constraint(0, 0, 1, idx, 65536);
            solve_constraint(2, 6, 4, idx, 131072);
            solve_constraint(1, 5, 3, idx, 131072);
        }
        solve_constraint(0, 2, 3, idx, 65536);
        solve_constraint(0, 3, 4, idx, 65536);
        solve_constraint(3, 4, 4, idx, 65536);
        solve_constraint(5, 8, 3, idx, 65536);
        solve_constraint(5, 7, 4, idx, 65536);
        solve_constraint(5, 9, 0, idx, 65536);

        auto& rear = parts[2].c[idx];
        wheel_torque_f16 = multiply_f16(wheel_torque_f16, 65536 - lp.torque_damping_f16);
        rear.torque = wheel_torque_f16;
        if (rear.omega > lp.p3) rear.omega = lp.p3;
        if (rear.omega < -lp.p3) rear.omega = -lp.p3;

        int32_t avx = 0, avy = 0;
        for (int i = 0; i < 6; ++i) { avx += parts[i].c[idx].vx; avy += parts[i].c[idx].vy; }
        avx = divide_f16(avx, 393216);
        avy = divide_f16(avy, 393216);
        int32_t v10 = 0;
        for (int i = 0; i < 6; ++i) {
            int32_t dvx = parts[i].c[idx].vx - avx, dvy = parts[i].c[idx].vy - avy;
            if ((v10 = max_abs_approx(dvx, dvy)) > 1966080) {
                parts[i].c[idx].vx -= divide_f16(dvx, v10);
                parts[i].c[idx].vy -= divide_f16(dvy, v10);
            }
        }
        int32_t s1 = parts[2].c[idx].y - parts[0].c[idx].y >= 0 ? 1 : -1;
        int32_t s2 = parts[2].c[idx].vx - parts[0].c[idx].vx >= 0 ? 1 : -1;
        rotation_speed = s1 * s2 > 0 ? v10 : -v10;
    }

    void integrate_velocities(int src, int dst, int32_t dt) {
        for (int i = 0; i < 6; ++i) {
            const auto& s = parts[i].c[src];
            auto& d = parts[i].c[dst];
            d.x = multiply_f16(s.vx, dt);
            d.y = multiply_f16(s.vy, dt);
            int32_t inv_m_dt = multiply_f16(dt, parts[i].inverse_mass_f16);
            d.vx = multiply_f16(s.fx, inv_m_dt);
            d.vy = multiply_f16(s.fy, inv_m_dt);
        }
    }

    void blend_state(int dst, int a, int b) {
        for (int i = 0; i < 6; ++i) {
            auto& d = parts[i].c[dst];
            const auto& sa = parts[i].c[a];
            const auto& sb = parts[i].c[b];
            d.x = sa.x + (sb.x >> 1);
            d.y = sa.y + (sb.y >> 1);
            d.vx = sa.vx + (sb.vx >> 1);
            d.vy = sa.vy + (sb.vy >> 1);
        }
    }

    void step_simulation(int32_t dt) {
        accumulate_forces(index01);
        integrate_velocities(index01, 2, dt);
        blend_state(4, index01, 2);
        accumulate_forces(4);
        integrate_velocities(4, 3, dt >> 1);
        blend_state(4, index01, 3);
        blend_state(index10, index01, 2);
        blend_state(index10, index10, 3);
        for (int i = 1; i <= 2; ++i) {
            const auto& s = parts[i].c[index01];
            auto& d = parts[i].c[index10];
            d.angle = s.angle + multiply_f16(dt, s.omega);
            d.omega = s.omega + multiply_f16(dt, multiply_f16(parts[i].angular_force_factor_f16, s.torque));
        }
    }

    void update_visible_range(int32_t v1, int32_t v2) {
        v2 >>= 1; v1 >>= 1;
        int n = static_cast<int>(track->points.size());
        cursor.end_idx = cursor.end_idx < n - 1 ? cursor.end_idx : n - 1;
        cursor.start_idx = cursor.start_idx < 0 ? 0 : cursor.start_idx;
        if (v2 > cursor.end_x) {
            while (cursor.end_idx < n - 1 && v2 > track->points[++cursor.end_idx].x) {}
        } else if (v1 < cursor.start_x) {
            while (cursor.start_idx > 0 && v1 < track->points[--cursor.start_idx].x) {}
        } else {
            while (cursor.start_idx < n && v1 > track->points[++cursor.start_idx].x) {}
            if (cursor.start_idx > 0) --cursor.start_idx;
            while (cursor.end_idx > 0 && v2 < track->points[--cursor.end_idx].x) {}
            cursor.end_idx = cursor.end_idx + 1 < n - 1 ? cursor.end_idx + 1 : n - 1;
        }
        cursor.start_x = track->points[cursor.start_idx].x;
        cursor.end_x = track->points[cursor.end_idx].x;
    }

    int detect_collision_part(const MotoComponent& mc, int shape) {
        int hits = 0, res = 2;
        int32_t cx = mc.x >> 1;
        int32_t cy = (mc.y >> 1) - (perspective ? 65536 : 0);
        int32_t sx = 0, sy = 0;
        for (int i = cursor.start_idx; i < cursor.end_idx; ++i) {
            int32_t x0 = track->points[i].x, y0 = track->points[i].y;
            int32_t x1 = track->points[i + 1].x, y1 = track->points[i + 1].y;
            if (cx - outer_sq[shape] <= x1 && cx + outer_sq[shape] >= x0) {
                int32_t ex = x0 - x1, ey = y0 - y1;
                int32_t len2 = multiply_f16(ex, ex) + multiply_f16(ey, ey);
                int32_t dot = multiply_f16(cx - x0, -ex) + multiply_f16(cy - y0, -ey);
                int32_t t = (abs32(len2) >= 3) ? divide_f16(dot, len2) : ((dot > 0 ? 1 : -1) * (len2 > 0 ? 1 : -1) * INT32_MAX);
                if (t < 0) t = 0;
                if (t > 65536) t = 65536;
                int32_t px = x0 + multiply_f16(t, -ex);
                int32_t py = y0 + multiply_f16(t, -ey);
                int32_t dx = cx - px, dy = cy - py;
                int64_t d2 = static_cast<int64_t>(multiply_f16(dx, dx)) + static_cast<int64_t>(multiply_f16(dy, dy));
                int kind = 2;
                if (d2 < outer_sq[shape]) kind = (d2 >= inner_sq[shape]) ? 1 : 0;
                int32_t enx = track->edge_normals_f16[i].x, eny = track->edge_normals_f16[i].y;
                if (kind == 0 && multiply_f16(enx, mc.vx) + multiply_f16(eny, mc.vy) < 0) {
                    col_nx = enx; col_ny = eny;
                    return 0;
                }
                if (kind == 1 && multiply_f16(enx, mc.vx) + multiply_f16(eny, mc.vy) < 0) {
                    ++hits;
                    res = 1;
                    if (hits == 1) { sx = enx; sy = eny; }
                    else { sx += enx; sy += eny; }
                }
            }
        }
        if (res == 1) {
            if (multiply_f16(sx, mc.vx) + multiply_f16(sy, mc.vy) >= 0) return 2;
            col_nx = sx; col_ny = sy;
        }
        return res;
    }

    int detect_collision_for_step(int idx) {
        int res = 2;
        int32_t mx = std::max({parts[1].c[idx].x, parts[2].c[idx].x, parts[5].c[idx].x});
        int32_t mn = std::min({parts[1].c[idx].x, parts[2].c[idx].x, parts[5].c[idx].x});
        update_visible_range(mn - SHAPE_RADII[0], mx + SHAPE_RADII[0]);
        int32_t v6 = parts[1].c[idx].x - parts[2].c[idx].x;
        int32_t v7 = parts[1].c[idx].y - parts[2].c[idx].y;
        int32_t v8 = max_abs_approx(v6, v7);
        int32_t v10 = divide_f16(v6, v8);
        int32_t v9 = -divide_f16(v7, v8);

        for (int i = 0; i < 6; ++i) {
            if (i == 4 || i == 3) continue;
            auto& c = parts[i].c[idx];
            if (i == 0) { c.x += v9; c.y += v10; }
            int r = detect_collision_part(c, parts[i].collision_shape_idx);
            if (i == 0) { c.x -= v9; c.y -= v10; }
            if (i == 5 && r != 2) is_rider_down = true;
            if (i == 1 && r != 2) is_track_finished = true;
            if (r == 1) { collision_body_idx = i; res = 1; }
            else if (r == 0) { collision_body_idx = i; return 0; }
        }
        return res;
    }

    void resolve_collision(int idx) {
        const auto& bp = parts[collision_body_idx];
        auto& mc = parts[collision_body_idx].c[idx];
        mc.x += multiply_f16(col_nx, 3276);
        mc.y += multiply_f16(col_ny, 3276);

        int32_t v4, v5, v6, v7, v8;
        if (in_brake && (collision_body_idx == 2 || collision_body_idx == 1) && mc.omega < 6553) {
            v4 = lp.tire_grip_f16 - lp.p7;
            v5 = 13107; v6 = 39321;
            v7 = 26214 - lp.p7; v8 = 26214 - lp.p7;
        } else {
            v4 = lp.tire_grip_f16; v5 = lp.tire_damping_f16; v6 = lp.tire_angular_damping_f16;
            v7 = lp.p1; v8 = lp.p2;
        }
        int32_t nmag = max_abs_approx(col_nx, col_ny);
        col_nx = divide_f16(col_nx, nmag);
        col_ny = divide_f16(col_ny, nmag);
        int32_t vx = mc.vx, vy = mc.vy;
        int32_t v12 = -(multiply_f16(vx, col_nx) + multiply_f16(vy, col_ny));
        int32_t v13 = -(multiply_f16(vx, -col_ny) + multiply_f16(vy, col_nx));
        int32_t v14 = multiply_f16(v4, mc.omega) - multiply_f16(v5, divide_f16(v13, bp.collision_radius_f16));
        int32_t v15 = multiply_f16(v7, v13) - multiply_f16(v6, multiply_f16(mc.omega, bp.collision_radius_f16));
        int32_t v16 = -multiply_f16(v8, v12);
        mc.omega = v14;
        mc.vx = multiply_f16(-v15, -col_ny) + multiply_f16(-v16, col_nx);
        mc.vy = multiply_f16(-v15, col_nx) + multiply_f16(-v16, col_ny);
    }
};


// MathF16.atan2F16 (src/MathF16.ts): angle of (dx, dy) in radians, 16.16 fixed point.
inline int32_t atan2_f16(int32_t dx, int32_t dy) {
    if (abs32(dy) < 3) return (dx > 0 ? 1 : -1) * 102944;
    const int32_t a = roundf_to_int(std::atan(double(divide_f16(dx, dy)) / 65535.0) * 65536.0);
    if (dx > 0) return dy > 0 ? a : 205887 + a;
    return dy > 0 ? a : a - 205887;
}

// Mirror of src/mp/StuntTracker.ts (same phases, thresholds and points; see STUNT_* in
// src/mp/protocol.ts): wheelies, stoppies, long air and flips, scored when they complete.
struct StuntDetector {
    static constexpr int STEP_MS = 20;
    // A wheel touches while its centre, perspective offset removed, is within this many world
    // units of the track line: wheel radius plus suspension sag (StuntTracker CONTACT_F15 / 8192).
    static constexpr double CONTACT = 70000.0 / 8192.0;
    enum Phase { GROUND, WHEELIE, STOPPY, AIR };
    Phase phase = GROUND;
    int phase_steps = 0, flip_counted = 0, air_steps = 0;
    double spin = 0, spin_start = 0, last_angle = 0;
    bool has_last = false;

    void reset() { *this = StuntDetector{}; }

    static int points(int kind, int count) { // 0 flip, 1 wheelie, 2 stoppy, 3 air
        static constexpr int BASE[4] = {40, 10, 15, 10}, MIN[4] = {1, 400, 300, 1000}, PER_S[4] = {0, 2, 3, 1};
        if (kind == 0) return BASE[0] + (std::max(1, count) - 1) * 20;
        return BASE[kind] + std::max(0, count - MIN[kind]) / 1000 * PER_S[kind];
    }

    // Call after each physics step; returns the stunt points completed on this step.
    int step(const BikeSim& sim) {
        const auto& f = sim.parts[1].c[sim.index01];
        const auto& r = sim.parts[2].c[sim.index01];
        // Same fixed-point angle as StuntTracker (MathF16.atan2F16), in turns.
        const double ang = double(atan2_f16(f.x - r.x, f.y - r.y)) / (2.0 * 205887.0);
        if (!has_last) {
            last_angle = ang;
            has_last = true;
        } else {
            double d = ang - last_angle;
            if (d > 0.5) d -= 1;
            else if (d < -0.5) d += 1;
            spin += d;
            last_angle = ang;
        }
        if (sim.is_crashed || sim.is_rider_down) {
            phase = GROUND;
            phase_steps = 0;
            spin_start = spin;
            flip_counted = 0;
            air_steps = 0;
            return 0;
        }
        const double off = sim.perspective ? 8.0 : 0.0;
        const bool front_down = track_distance(*sim.track, f.x / 16384.0, f.y / 16384.0 - off) < CONTACT;
        const bool rear_down = track_distance(*sim.track, r.x / 16384.0, r.y / 16384.0 - off) < CONTACT;
        int pts = 0;
        if (!front_down && !rear_down) {
            pts += enter(AIR);
            air_steps++;
            phase_steps++;
            const int turns = int(std::fabs(spin - spin_start));
            if (turns > flip_counted) flip_counted = turns;
            return pts;
        }
        if (phase == AIR) pts += finish_air();
        if (!front_down && rear_down) pts += enter(WHEELIE);
        else if (front_down && !rear_down) pts += enter(STOPPY);
        else pts += enter(GROUND);
        return pts;
    }

private:
    int enter(Phase to) {
        int pts = 0;
        if (phase != to) {
            pts += close();
            phase = to;
            phase_steps = 0;
            if (to == GROUND) {
                spin_start = spin;
                flip_counted = 0;
                air_steps = 0;
            }
        }
        phase_steps++;
        return pts;
    }
    int close() {
        const int ms = phase_steps * STEP_MS;
        if (phase == WHEELIE && ms >= 400) return points(1, ms);
        if (phase == STOPPY && ms >= 300) return points(2, ms);
        if (phase == AIR) return finish_air();
        return 0;
    }
    int finish_air() {
        if (phase != AIR) return 0;
        int pts = 0;
        const int air_ms = air_steps * STEP_MS;
        if (flip_counted >= 1) pts += points(0, flip_counted);
        if (air_ms >= 1000) pts += points(3, air_ms);
        flip_counted = 0;
        air_steps = 0;
        return pts;
    }
};

} // namespace gd
