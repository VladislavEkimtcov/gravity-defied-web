#pragma once
// Multi-threaded CPU physics + double-buffered (Group A / Group B) pipelined inference rollout engine.
// While ANE (or selected backend) evaluates Group A's contiguous FP16 observations, CPU threads
// step Group B's physics and pack Group B's FP16 observations — hiding ANE dispatch latency.
#include "ane_policy_session.hpp"
#include "cpu_backends.hpp"
#include "gd_physics.hpp"
#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <cstring>
#include <functional>
#include <memory>
#include <mutex>
#include <thread>
#include <vector>

namespace gd {

static constexpr int kActions[9][2] = {
    {1, -1}, {1, 0}, {1, 1},
    {0, -1}, {0, 0}, {0, 1},
    {-1, -1}, {-1, 0}, {-1, 1},
};

class ThreadPool {
public:
    explicit ThreadPool(size_t n_threads) {
        n_threads = std::max<size_t>(1, n_threads);
        workers_.reserve(n_threads);
        for (size_t i = 0; i < n_threads; ++i) {
            workers_.emplace_back([this] { loop(); });
        }
    }

    ~ThreadPool() {
        {
            std::lock_guard<std::mutex> lk(mu_);
            stop_ = true;
            ++gen_;
        }
        cv_work_.notify_all();
        for (auto& t : workers_) t.join();
    }

    size_t size() const { return workers_.size(); }

    void dispatch_async(size_t count, const std::function<void(size_t, size_t)>& fn) {
        if (count == 0) return;
        {
            std::lock_guard<std::mutex> lk(mu_);
            fn_ = &fn;
            total_ = count;
            next_ = 0;
            active_ = workers_.size();
            ++gen_;
        }
        cv_work_.notify_all();
    }

    void wait_done() {
        std::unique_lock<std::mutex> lk(mu_);
        cv_done_.wait(lk, [this] { return active_ == 0; });
    }

    void parallel_for(size_t count, const std::function<void(size_t, size_t)>& fn) {
        if (count == 0) return;
        if (workers_.size() == 1 || count < 16) {
            fn(0, count);
            return;
        }
        dispatch_async(count, fn);
        wait_done();
    }

private:
    void loop() {
        uint64_t seen = 0;
        while (true) {
            const std::function<void(size_t, size_t)>* fn = nullptr;
            size_t total = 0;
            {
                std::unique_lock<std::mutex> lk(mu_);
                cv_work_.wait(lk, [this, seen] { return stop_ || gen_ != seen; });
                if (stop_) return;
                seen = gen_;
                fn = fn_;
                total = total_;
            }
            while (true) {
                size_t start = next_.fetch_add(16, std::memory_order_relaxed);
                if (start >= total) break;
                size_t end = std::min(total, start + 16);
                (*fn)(start, end);
            }
            std::lock_guard<std::mutex> lk(mu_);
            if (--active_ == 0) cv_done_.notify_one();
        }
    }

    std::vector<std::thread> workers_;
    std::mutex mu_;
    std::condition_variable cv_work_, cv_done_;
    const std::function<void(size_t, size_t)>* fn_ = nullptr;
    size_t total_ = 0;
    std::atomic<size_t> next_{0};
    size_t active_ = 0;
    uint64_t gen_ = 0;
    bool stop_ = false;
};

struct RolloutStats {
    uint64_t total_steps = 0;
    uint64_t total_episodes = 0;
    uint64_t total_finishes = 0;
};

class DoubleBufferedRolloutEngine {
public:
    DoubleBufferedRolloutEngine(const LevelPack& pack, int level, int track, int league,
                                PolicyWeights weights, BackendKind backend, size_t half_batch,
                                size_t num_threads = 0)
        : weights_(std::move(weights)), backend_(backend), half_batch_(half_batch),
          pool_(num_threads ? num_threads : std::min<size_t>(8, std::max<size_t>(1, std::thread::hardware_concurrency()))) {
        weights_.spec.batch = half_batch_;
        weights_.sync_f16();
        if (backend_ == BackendKind::Ane) {
            ane_ = std::make_unique<AnePolicySession>(weights_.spec, &weights_);
        } else {
            cpu_ = std::make_unique<CpuPolicyRunner>(weights_, backend_);
        }

        const TrackData* td = &pack.tracks[level][track];
        for (int g = 0; g < 2; ++g) {
            envs_[g].resize(half_batch_);
            ep_steps_[g].assign(half_batch_, 0);
            for (size_t i = 0; i < half_batch_; ++i) envs_[g][i].bind(td, league);

            if (weights_.spec.kind == NetworkKind::Mlp) {
                obs_f16_[g].assign(half_batch_ * weights_.spec.in_dim, 0);
            } else {
                patches_f16_[g].assign(half_batch_ * weights_.spec.conv_windows * weights_.spec.conv_in_ch, 0);
                bike_f16_[g].assign(half_batch_ * weights_.spec.bike_dim, 0);
            }
            out_f16_[g].assign(half_batch_ * weights_.spec.out_dim, 0);
        }
    }

    void update_weights(const PolicyWeights& w) {
        weights_ = w;
        weights_.spec.batch = half_batch_;
        weights_.sync_f16();
        if (ane_) ane_->update_weights(weights_);
    }

    // Runs `steps_per_env` across ALL `2 * half_batch_` envs using Group A / Group B double-buffered pipelining.
    RolloutStats run_pipelined(size_t steps_per_env) {
        RolloutStats stats;
        std::atomic<uint64_t> eps{0}, fins{0};

        extract_group(0);

        for (size_t t = 0; t < steps_per_env; ++t) {
            const int cur = static_cast<int>(t & 1);
            const int nxt = 1 - cur;

            // Dispatch CPU worker pool asynchronously on Group `nxt` while caller thread drives ANE/backend on Group `cur`!
            std::function<void(size_t, size_t)> cpu_job = [&](size_t s, size_t e) {
                for (size_t i = s; i < e; ++i) {
                    if (t > 0) step_env(nxt, i, eps, fins);
                    extract_env(nxt, i);
                }
            };
            pool_.dispatch_async(half_batch_, cpu_job);
            eval_group(cur);
            pool_.wait_done();
        }
        step_only_group(static_cast<int>((steps_per_env - 1) & 1), eps, fins);

        stats.total_steps = static_cast<uint64_t>(steps_per_env) * half_batch_ * 2;
        stats.total_episodes = eps.load();
        stats.total_finishes = fins.load();
        return stats;
    }

    // Unpipelined single-batch evaluation (useful for comparing raw inference vs double-buffered pipelining).
    RolloutStats run_unpipelined(size_t steps_per_env) {
        RolloutStats stats;
        std::atomic<uint64_t> eps{0}, fins{0};
        for (size_t t = 0; t < steps_per_env; ++t) {
            extract_group(0);
            eval_group(0);
            step_only_group(0, eps, fins);
        }
        stats.total_steps = static_cast<uint64_t>(steps_per_env) * half_batch_;
        stats.total_episodes = eps.load();
        stats.total_finishes = fins.load();
        return stats;
    }

    void eval_group_only(int g) { eval_group(g); }

private:
    PolicyWeights weights_;
    BackendKind backend_;
    size_t half_batch_;
    ThreadPool pool_;
    std::unique_ptr<AnePolicySession> ane_;
    std::unique_ptr<CpuPolicyRunner> cpu_;

    std::vector<BikeSim> envs_[2];
    std::vector<int> ep_steps_[2];
    std::vector<uint16_t> obs_f16_[2], patches_f16_[2], bike_f16_[2], out_f16_[2];

    void eval_group(int g) {
        if (ane_) {
            if (weights_.spec.kind == NetworkKind::Mlp) {
                ane_->eval_mlp_f16(obs_f16_[g].data(), out_f16_[g].data(), half_batch_);
            } else {
                ane_->eval_conv_f16(patches_f16_[g].data(), bike_f16_[g].data(), out_f16_[g].data(), half_batch_);
            }
        } else {
            if (weights_.spec.kind == NetworkKind::Mlp) {
                cpu_->eval_mlp_f16(obs_f16_[g].data(), out_f16_[g].data(), half_batch_);
            } else {
                cpu_->eval_conv_f16(patches_f16_[g].data(), bike_f16_[g].data(), out_f16_[g].data(), half_batch_);
            }
        }
    }

    void extract_env(int g, size_t i) {
        if (weights_.spec.kind == NetworkKind::Mlp) {
            envs_[g][i].extract_vec64_f16(reinterpret_cast<_Float16*>(obs_f16_[g].data() + i * weights_.spec.in_dim));
        } else {
            const size_t ps = weights_.spec.conv_windows * weights_.spec.conv_in_ch;
            envs_[g][i].extract_conv_terrain_f16(
                reinterpret_cast<_Float16*>(patches_f16_[g].data() + i * ps),
                reinterpret_cast<_Float16*>(bike_f16_[g].data() + i * weights_.spec.bike_dim),
                static_cast<int>(weights_.spec.conv_windows),
                static_cast<int>(weights_.spec.bike_dim));
        }
    }

    void extract_group(int g) {
        pool_.parallel_for(half_batch_, [&](size_t s, size_t e) {
            for (size_t i = s; i < e; ++i) extract_env(g, i);
        });
    }

    void step_env(int g, size_t i, std::atomic<uint64_t>& eps, std::atomic<uint64_t>& fins) {
        const size_t od = weights_.spec.out_dim;
        const uint16_t* row = out_f16_[g].data() + i * od;
        int best = 0;
        _Float16 bv;
        std::memcpy(&bv, &row[0], 2);
        for (int a = 1; a < 9; ++a) {
            _Float16 v;
            std::memcpy(&v, &row[a], 2);
            if (v > bv) { bv = v; best = a; }
        }
        int th = kActions[best][0], le = kActions[best][1];
        auto& sim = envs_[g][i];
        sim.prev_throttle = static_cast<float>(th);
        sim.prev_lean = static_cast<float>(le);
        sim.set_input(th, le);
        int res = sim.update_physics();
        ep_steps_[g][i]++;
        if (res == 1 || res == 2) {
            fins.fetch_add(1, std::memory_order_relaxed);
            eps.fetch_add(1, std::memory_order_relaxed);
            sim.reset();
            ep_steps_[g][i] = 0;
        } else if (res == 3 || res == 5 || ep_steps_[g][i] > 2000) {
            eps.fetch_add(1, std::memory_order_relaxed);
            sim.reset();
            ep_steps_[g][i] = 0;
        }
    }

    void step_only_group(int g, std::atomic<uint64_t>& eps, std::atomic<uint64_t>& fins) {
        pool_.parallel_for(half_batch_, [&](size_t s, size_t e) {
            for (size_t i = s; i < e; ++i) step_env(g, i, eps, fins);
        });
    }

    void step_and_extract_group(int g, std::atomic<uint64_t>& eps, std::atomic<uint64_t>& fins) {
        pool_.parallel_for(half_batch_, [&](size_t s, size_t e) {
            for (size_t i = s; i < e; ++i) {
                step_env(g, i, eps, fins);
                if (weights_.spec.kind == NetworkKind::Mlp) {
                    envs_[g][i].extract_vec64_f16(reinterpret_cast<_Float16*>(obs_f16_[g].data() + i * weights_.spec.in_dim));
                } else {
                    const size_t ps = weights_.spec.conv_windows * weights_.spec.conv_in_ch;
                    envs_[g][i].extract_conv_terrain_f16(
                        reinterpret_cast<_Float16*>(patches_f16_[g].data() + i * ps),
                        reinterpret_cast<_Float16*>(bike_f16_[g].data() + i * weights_.spec.bike_dim),
                        static_cast<int>(weights_.spec.conv_windows),
                        static_cast<int>(weights_.spec.bike_dim));
                }
            }
        });
    }
};

} // namespace gd
