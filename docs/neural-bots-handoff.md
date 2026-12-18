# Gravity Defied Neural Bots (`ane-native`) — State, Benchmarks & 12-Hour Run Proposal

**Date:** 2026-12-17  
**Workspace:** `/Users/ekimtco2/gravity-defied-web`  
**Target Hardware:** Apple Silicon `darwin/arm64` (`arch=h13g`, ANE `cores=16`, `engines=1`, `CPU threads=10`)  
**Upstream ANE Library:** `paoloanzn/ane-native` (`GIT_TAG v0.2.0` via CMake `FetchContent`)

---

## 1. Current State of Implementation

All changes below are currently **built and verified in the working tree (uncommitted)**.

### 1.1 Native C++17 / ANE Stack (`native/`)
- **[native/CMakeLists.txt](file:///Users/ekimtco2/gravity-defied-web/native/CMakeLists.txt):** Pulls `ane-native` `v0.2.0` via `FetchContent`, supports selectable compute backend `-DGD_BACKEND=ANE|ACCELERATE|SIMD`, links Accelerate/Foundation/CoreFoundation/IOSurface, and builds 3 binaries in `native/build/`:
  - `ane_bot_worker` (218K): `--probe`, `--serve` (supports both V1 `ANEB` and V2 `ANE2` weights over stdin/stdout IPC), `--train`
  - `ane_benchmark_harness` (246K): parity checks, backend sweep, dynamic weight upload timing
  - `ane_trainer_cpp` (340K): double-buffered PPO-Clip + GAE + Go-Explore + Elite BC trainer
- **[native/gd_physics.hpp](file:///Users/ekimtco2/gravity-defied-web/native/gd_physics.hpp) (1035 lines):** Fixed-point `GamePhysics` + `LevelPack` (`.mrg` parser) + `BikeSim` + `DomainRandConfig` + `extract_vec64_f16` (V1 64-dim) + `extract_conv_terrain_f16` (V2 `ANE2`: `32×12` K=3 terrain curvature lookahead patches + `64`-dim 4-tick temporal frame stack = **448 floats**).
- **[native/ane_policy_session.hpp](file:///Users/ekimtco2/gravity-defied-web/native/ane_policy_session.hpp) (356 lines):** `PolicySpec`, `PolicyWeights`, `AnePolicySession`:
  - Compiles ANE MIL graphs once and updates weights dynamically via `ane_write_f16` (**0.016 ms** average, **0 recompiles**), plus frozen constant-weight mode.
  - Supports both `NetworkKind::Mlp` (`ane::graph`, with `2^28` MAC chunking) and `NetworkKind::Conv1dTerrain` (handwritten MIL `matmul` + `leaky_relu` + `max_pool` + `concat` + MLP, chunked at `B <= 512` and `B*W <= 16384`, slot `0` output binding).
- **[native/cpu_backends.hpp](file:///Users/ekimtco2/gravity-defied-web/native/cpu_backends.hpp) (178 lines):** `CpuPolicyRunner` implementing `BackendKind::Accelerate` (`cblas_sgemm`) and `BackendKind::Simd` (NEON `vfmaq_f32`).
- **[native/ane_rollout_engine.hpp](file:///Users/ekimtco2/gravity-defied-web/native/ane_rollout_engine.hpp) (305 lines):** `ThreadPool` + `DoubleBufferedRolloutEngine` (splits rollouts into Group A / Group B so CPU physics + observation packing overlaps ANE evaluation).
- **[native/gd_procedural.hpp](file:///Users/ekimtco2/gravity-defied-web/native/gd_procedural.hpp) (193 lines):** Procedural track generator (`ProceduralTrackConfig` difficulty scaling, hills/gaps/steps/walls).
- **[native/gd_world_model.hpp](file:///Users/ekimtco2/gravity-defied-web/native/gd_world_model.hpp) (148 lines):** `WorldModelSession` (`IN_DIM=56` = 32-dim state + 12-tick macro-action sequence, `256->128->8`) predicting horizon displacement, clearance, crash logit, and progress gain across 16 candidate sequences (`imagine_best_sequence`).

### 1.2 Live Server & Game Integration (`server/bots/`, `src/mp/`)
- `botMode: 'neural'` selectable alongside `'classic'` in multiplayer host UI (`src/mp/MultiplayerMenus.ts`, `src/mp/protocol.ts`, `server/agent.ts`, `server/GameServer.ts`, `server/dedicated.ts`).
- Bot ghost color hints at difficulty (`hueForSkill` shifts toward red as skill increases) for both classic and neural bots (`server/names.ts`, `server/bots/BotDriver.ts`).
- **[server/bots/AneClient.ts](file:///Users/ekimtco2/gravity-defied-web/server/bots/AneClient.ts) (267 lines):** Resolves `server/bots/weights/neural_bots_v2.bin` (`ANE2` 448-dim) by default when present, falling back to `neural_bots.bin` (`ANEB` 64-dim). Bridges `SharedArrayBuffer` + `Atomics` in a Worker thread to `ane_bot_worker --serve`.
- **[server/bots/NeuralPolicy.ts](file:///Users/ekimtco2/gravity-defied-web/server/bots/NeuralPolicy.ts) (121 lines):** Maps `skill in [0, 1]` to 4 tiers (`Rookie`, `Club`, `Pro`, `Apex`) with per-tier softmax temperature, action delay, and mistake probability.

### 1.3 Saved Weights (`server/bots/weights/`)
- `neural_bots.bin` (347 KB): V1 `ANEB` 64-dim MLP weights (`4` tiers).
- `neural_bots_v2.bin` (3.0 MB, `3,161,188` bytes): V2 `ANE2` `Conv1dTerrain` weights (`4` tiers: `(c1=16, h1=128, h2=64, out=10)`, `(24, 256, 128, 10)`, `(32, 384, 256, 10)`, `(48, 512, 384, 10)`). Trained in the 1h run's Stage 2 (~33m total across the 4 V2 tiers: ~18m Apex, ~8m Pro, ~4m Club, ~2m Rookie).
- `world_model.bin` (190 KB): Auxiliary world model weights.

---

## 2. Verified Checks & Benchmark Data

### 2.1 Functional Verification
- `npm test`: **48/48 passed** (including `ANE inference client evaluates all tiers synchronously` and `BotDriver and HostedServer run neural bots on ANE end to end`).
- `./native/build/ane_bot_worker --probe`: `{"available":true,"cores":16,"engines":1,"arch":"h13g"}`.
- `./native/build/ane_benchmark_harness --quick`:
  - C++ fixed-point physics vs golden (`original:L0:T0:lg1`): `codes=[2192,0,0,3,794,11] -> EXACT BIT-PARITY PASS`.
  - ANE vs Accelerate/SIMD output parity: MLP `max_err=0.00017`, Conv1D `max_err=0.00023`.
  - Dynamic weight upload (`512x512` MLP, `300,553` params): avg `0.016 ms`, `0` recompiles.

### 2.2 ANE vs Accelerate vs SIMD Throughput Sweep (`ane_benchmark_harness --quick`, E2E double-buffered steps/sec)
| Network | Params | Batch | ANE E2E | Accelerate E2E | SIMD E2E | Winner (E2E) |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| Small MLP (`64->64->64->9`) | 8,905 | 64–4096 | 257k–9,625k | 1,460k–9,833k | 906k–1,058k | Accelerate across all batches (`0.18x–0.98x`) |
| Med MLP (`64->256->256->9`) | 84,745 | 1024 / 4096 | 2,947k / **9,525k** | 6,475k / 6,603k | 238k / 228k | Acc (`B<=1024`), **ANE `1.44x`** at `B=4096` |
| Large MLP (`64->512->512->9`) | 300,553 | 1024 / 4096 | **2,772k** / **4,846k** | 1,671k / 2,194k | 62k / 62k | **ANE `1.66x`** (`B=1024`), **ANE `2.21x`** (`B=4096`) |
| XL MLP (`64->1024->1024->9`) | 1,125,385 | 1024 / 4096 | **1,735k** / **1,632k** | 1,053k / 927k | 18k / 0k | **ANE `1.65x`** (`B=1024`), **ANE `1.76x`** (`B=4096`) |
| Conv1D Terrain (`512->256`) | 298,666 | 1024 / 4096 | 1,543k / 1,586k | **1,898k** / **1,652k** | 62k / 60k | Accelerate (`0.81x` @ 1024, `0.96x` @ 4096) |

*Note on `Conv1D Terrain` E2E parity with Accelerate:* `AnePolicySession` chunks `Conv1D` into `B<=512` calls internally to keep raw MIL buffers within hardware limits, paying multiple dispatches at `B=1024/4096` while Accelerate AMX runs full GEMM in one pass.

### 2.3 Classic vs Neural Bot Scaling Benchmark (220cc, 2 simulated min / 4,000 ticks per cell)
Tested on `levels.mrg`: Easy (`E0 Intro`, `E2 Slope`), Medium (`M0 Indoor`, `M2 Downhill`), Hard (`P7 100%`) across `[0.00, 0.25, 0.50, 0.75, 1.00]`:

| Skill | Classic (`Simple/Heuristic/Planner`) | Neural V2 (`Rookie/Club/Pro/Apex`) |
| :--- | :--- | :--- |
| `0.00` | `2/5` tracks (`22/96` fins, `53.5%` mean prog, `0.012 ms`) — stalls at `2%` on `M0`, `9%` on `100%` | **`3/5`** tracks (`28/68` fins, `85.2%` mean prog, `1.202 ms`) — finishes `M0` (`4/16`), `66%` on `100%` |
| `0.25` | `3/5` tracks (`33/61` fins, `76.7%` mean prog, `0.013 ms`) | `3/5` tracks (`29/65` fins, `81.9%` mean prog, `1.712 ms`) — clears `E0/E2/M0`, `52%` on `100%` |
| `0.50` | `3/5` tracks (`34/61` fins, `77.4%` mean prog, `0.012 ms`) | `3/5` tracks (`29/62` fins, `84.1%` mean prog, `1.420 ms`) — `7/7` `E2`, `0:10.77` `M0`, `63%` on `100%` |
| `0.75` | `3/5` tracks (`28/64` fins, `78.9%` mean prog, `0.389 ms`) | `3/5` tracks (`24/74` fins, `84.0%` mean prog, `1.323 ms`) — `69%` `M2`, `51%` `100%` |
| `1.00` | **`5/5`** tracks (`31/64` fins, **`100.0%`** mean prog, `1.111 ms`) — clears `M2` (`2/16`) & `100%` (`1/4 0:51.55`) | **`2/5`** tracks (`24/74` fins, `73.9%` mean prog, `1.590 ms`) — hits **`95%` on `100%`**, regresses to **`16%` (`0/30`) on `M0 Indoor`** |

### 2.4 Multi-Bot `BotDriver` Tick Latency (`P7 100%`, 220cc, 30s sim, 30ms tick budget)
| Bots (`N`) | Classic Mean / p95 | Neural Mean / p95 / Max |
| ---: | :--- | :--- |
| `N=1` | `1.55 ms` / `5.06 ms` | `3.16 ms` / `19.18 ms` / `51.73 ms` |
| `N=4` | `1.97 ms` / `5.79 ms` | `11.22 ms` / `33.75 ms` / `78.87 ms` |
| `N=7` | `2.06 ms` / `7.78 ms` | **`18.24 ms` / `50.04 ms` / `94.69 ms`** |

---

## 3. Root Causes Limiting Current Neural Bots (Why Not Run Unmodified for 12h)

Inspecting [native/ane_trainer_cpp.cpp](file:///Users/ekimtco2/gravity-defied-web/native/ane_trainer_cpp.cpp) and [server/bots/NeuralPolicy.ts](file:///Users/ekimtco2/gravity-defied-web/server/bots/NeuralPolicy.ts) reveals exact reasons why V2 regressed on `M0 Indoor`, failed to scale monotonically from `Rookie` → `Apex`, and exceeded tick budgets at `N=7`:

1. **No V2 warm-start ([ane_trainer_cpp.cpp#L1221-L1240](file:///Users/ekimtco2/gravity-defied-web/native/ane_trainer_cpp.cpp#L1221-L1240)):** Stage 1 calls `load_v1_weights`, but Stage 2 always initializes all 4 V2 `Conv1dTerrain` tiers randomly (`allocate_and_init`) — overwriting prior `neural_bots_v2.bin` weights on launch.
2. **League mismatch between training and eval/MP ([ane_trainer_cpp.cpp#L628-L632](file:///Users/ekimtco2/gravity-defied-web/native/ane_trainer_cpp.cpp#L628-L632), [#L572](file:///Users/ekimtco2/gravity-defied-web/native/ane_trainer_cpp.cpp#L572), [#L579](file:///Users/ekimtco2/gravity-defied-web/native/ane_trainer_cpp.cpp#L579)):** `tasks` assigns `league = lv + 1`, meaning Pro tracks (including `"100%"`, `lv=2`) are trained at **325cc (`league=3`)** and Easy tracks at **175cc (`league=1`)**, whereas `evaluate_policy` runs `"100%"` at **220cc (`league=2`)** and multiplayer / `bot_ladder` run all tracks at **220cc**.
3. **93.75% of rollout transitions discarded per PPO epoch ([ane_trainer_cpp.cpp#L1052](file:///Users/ekimtco2/gravity-defied-web/native/ane_trainer_cpp.cpp#L1052)):** `total_steps_iter` collects `64 × 2048 = 131,072` steps (`B=2048`), but `n_batches = min(16, total_steps_iter / 512)` updates on only `8,192` samples per epoch (`6.25%` of collected rollout data).
4. **Independent tier training + noisy `*BEST*` gate ([ane_trainer_cpp.cpp#L1102](file:///Users/ekimtco2/gravity-defied-web/native/ane_trainer_cpp.cpp#L1102), [#L1245](file:///Users/ekimtco2/gravity-defied-web/native/ane_trainer_cpp.cpp#L1245)):**
   - All 4 tiers train separately with `champ_frac=0.28` (`28%` on `"100%"` alone) and no cross-tier distillation/elite-demo sharing, so lower tiers and `Apex` diverge unpredictably (`Club` passes `M0` `8/10`, `Apex` fails `M0` at `16%`).
   - Checkpoint score (`ev.vanilla_avg_prog + 0.7*proc + 0.8*best_100_prog + 0.04*finishes + 0.5*finished_100`) heavily rewards pushing `"100%"` progress even when easier tracks break.
   - `Go-Explore` snapshots (`45%`, `#L698`) reset `prev_throttle = 0; prev_lean = 0` mid-air/mid-slope and omit the 25-tick start-drop settle, biasing `elite_pool` toward non-start fragments.
5. **Known C++ training efficiency traps:**
   - At `Conv1D Terrain (512->256)`, `Accelerate` (`1.65M–1.90M steps/s`) actually matches or edges out `ANE` (`1.54M–1.59M steps/s`) because `Conv1D` chunks at `B<=512`; verify via `ane_benchmark_harness` which backend wins for the larger `Apex` (`c1=48, h1=512, h2=384`) vs `Rookie/Club/Pro` sizes!
   - Remember `ANE2` raw MIL invariants (`native/ane_policy_session.hpp`): decimal floats only (`fp16(0.1)`), output slot `0`, chunked `Conv1D` (`B<=512`), cleanly destruct `ane::session` on signals so `/tmp` ANE staging dirs don't leak.
6. **Live serving lacks per-tick batching ([NeuralPolicy.ts#L75](file:///Users/ekimtco2/gravity-defied-web/server/bots/NeuralPolicy.ts#L75)):** `BotDriver` dispatches `ane.evalBatch(tier, obs, 1)` N separate times per tick over Worker+stdio instead of batching observations once per tick, causing `N=7` latency to hit `18.24 ms` mean / `50.04 ms` p95.

---

## 4. Proposed 12-Hour Training & Engineering Plan (For XL Review)

Goal: Make neural bots **monotonically superior across tiers**, **finish Easy/Medium reliably + clear `P7 100%` + generalize to unseen `alt-career.mrg` / procedural tracks in 220cc**, and keep `N=7` `BotDriver` CPU under `8 ms/tick`.

### Phase A — Pre-Run Fixes (~20–30 min code changes before launching)
1. **Fix `ane_trainer_cpp.cpp` before starting the clock:**
   - Implement `load_v2_weights()` so `--mode v2` warm-starts cleanly from `neural_bots_v2.bin` (with a backup copy first) and supports resuming/check-pointing without weight loss.
   - Fix task leagues (`#L628-L632`) and `evaluate_policy` (`#L579`) so **220cc (`league=2`)** is trained and evaluated across Easy, Medium, Pro, `"100%"`, and procedural tracks (optionally keeping a small fraction on campaign leagues `1/3` for robustness).
   - Remove or raise the `min(16, ...)` batch cap (`#L1052`) so full PPO rollouts (or e.g. `64–128` minibatches / `mb=1024`) are utilized instead of discarding `93.75%`.
   - Fix start-line generalization & monotonic skill ladder:
     - Gate `elite_pool` strictly on **full start-line finishes or clean high-progress start segments** (not zero-action Go-Explore mid-track spawns), and weight checkpoints (`best_eval_score`) to **reward track completions and penalize regressions** on Easy/Medium (`M0 Indoor`, `M2 Downhill`) rather than letting `"100%"` dominate.
     - Share solved start-line rollouts from `Apex` / `Pro` (`elite_pool` or cross-tier DAgger/BC warmup + KL/teacher anchor) down toward `Pro`/`Club`, with progressive difficulty / temperature shaping so `Rookie < Club < Pro < Apex` holds cleanly.
   - **Benchmark-select training backend per tier** (use `ane_benchmark_harness` to check whether `Conv1D` tiers run faster on `Accelerate` or `ANE`, or switch `Conv1D` / widen MLP heads / reduce chunking overhead if needed so ANE stays ahead).
   - Optionally wire `WorldModelSession` into rollout lookahead/reward shaping or auxiliary state-prediction loss if policy plateaus on gaps/ramps (`100%` final 5%, `M2 Downhill`, `Dantes Peak`).
2. **Fix `BotDriver` / `AneClient` batching (`N=7` latency fix):**
   - Collect all active neural bot observations per tick in `BotDriver.tick()`, batch same-tier bots (or pad into one batched IPC call per tick cleanly), reducing `7` sequential ANE dispatches down to `<= 4` (or `1` if mixed-tier batching is supported in `ane_bot_worker`), targeting `<= 5–8 ms/tick` at `N=7`.

### Phase B — 12-Hour Overnight Training Schedule (`720 mins`, e.g. `--mode v2`)
Suggested phased allocation (or curriculum schedule):
1. **Hours 0–2 (`120m`) — Generalization & Start-Line Stabilization (`Apex` & `Pro` warm-start + `220cc` mix):**
   - Focus ~60% on full campaign (all 30 `levels.mrg` tracks in `220cc` + procedural curriculum), ~25% on held-out-style hard medium/pro bottlenecks (`M0 Indoor`, `M2 Downhill`, `Dantes Peak`, `P7 100%`), ~15% domain-randomized tracks.
   - Target: restore `M0`/`M2` `100%` start-line reliability and hit `100%` completion consistently.
2. **Hours 2–7 (`300m`) — Heavy `Apex` Mastery (`48ch, 512->384` Conv1D + Temporal):**
   - Shift toward hard terrain + procedural curriculum (`difficulty 0.35 -> 1.0`) + `"100%"` `220cc` (`~20%`) with anti-forgetting replay across all 30 campaign tracks so Easy/Medium stays near `100%` finish rate while conquering `M2 Downhill`, `Dantes Peak`, and `P7 100%`.
   - Train `WorldModelSession` in parallel on fresh on-policy transitions so lookahead rollouts remain calibrated.
3. **Hours 7–10.5 (`210m`) — `Pro` (`32ch, 384->256`) & `Club` (`24ch, 256->128`) Distillation + RL:**
   - Distill `Apex` elite start-line demos + run PPO on 220cc campaign + procedural tracks, tuned so `Pro` clears Medium/Easy reliably and progresses deep into Pro tracks without beating `Apex`.
4. **Hours 10.5–12 (`90m`) — `Rookie` (`16ch, 128->64`) + Final Ladder Calibration:**
   - Calibrate `Rookie` competence (clean Easy clears, ~40–60% Medium, below `Club`/`Pro`/`Apex`) and run final validation.

### Phase C — Morning Acceptance Gate (Post-Run Verification)
1. `npm test` (`48/48` pass) + `npm run golden` (`20/20`) + `npm run build` + `eslint`.
2. `node scripts/bot_ladder.mjs --minutes 2 --neural` (using both `levels.mrg` and `alt-career.mrg`): verify **monotonic median progress** across `s=0.00..1.00`, **`>=` classic/verify_career track finishes**, and **`7-bot mean CPU <= 8 ms/tick`**.
3. Re-run the 5-track Classic vs Neural scaling comparison (`E0 Intro`, `E2 Slope`, `M0 Indoor`, `M2 Downhill`, `P7 100%`) at `220cc` to verify `Apex` reaches `5/5` (matching or beating `Classic Planner 1.00` latency & finish times) and clean monotonic scaling across all tiers.
