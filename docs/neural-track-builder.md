# ANE AI Track Builder (`ai`) — Scaffolding & Review Guide

> [!IMPORTANT]
> **Status:** Shipped. `ai` is selectable on an Apple Silicon Mac whose agent finds the
> built worker (`npm run ane:build`) and the weights at `server/bots/weights/track_builder.bin`
> (`day4` of the taste-and-fun run since 2026-12-22, v1 before that, §11.5; override with `GD_TRACK_WEIGHTS`). Any other
> host that asks for it gets the next tracks. A panel of bots rides every chunk before
> it is served, and the road is drawn green (easy) to red (hard): §8.1. A small "road critic" picks which drafts the bots ride:
> §8.2. v2, which practices against the critics (§11), was not shipped: it missed one
> of its five ship rules (§11.1) and turned out to repeat one hill forever (§11.2). Its successor also practiced for
> taste and fun. It missed two rules (§11.4), and **serves by the owner's decision** (§11.5).
> Since 2026-12-22 the road is **planned in sections**, and pieces of real tracks compete with the model's
> drafts for each one: §12. Open todos: §13.

## 1. Goal

When a multiplayer host selects **Road → AI builder** (`ai`) on an
Apple Silicon Mac, the host runs a small autoregressive Transformer on the Apple Neural Engine
(ANE) trained on the deduplicated archived `.mrg` corpus (~1,557 playable unique packs / ~110,717
raw tracks before geometric track-level deduplication). Once anyone finishes, the model extends
the road seamlessly ahead of the leader instead of appending the next track in the pack.

For hosts without the Neural Engine there is a model-free sibling, `markov`, which shares
everything here but the generator: see [markov-track-builder.md](markov-track-builder.md).

## 2. Files Added / Modified

| File | Role |
| :--- | :--- |
| [scripts/build_track_corpus.mjs](../scripts/build_track_corpus.mjs) | Extracts playable deduplicated `.mrg` packs (preferring `archive/levels/repaired/`), reuses `parsePack`/`keptIndices`/`toEngine` from [src/editor/mrg.ts](../src/editor/mrg.ts), splits/drops/clamps oversized jumps, deduplicates tracks geometrically by SHA-256 of `(dx, dy)` deltas, assigns deterministic 95/5 train/val split, writes `GDTK` v1 binary + `corpus_stats.json`. |
| [native/gd_track_vocab.hpp](../native/gd_track_vocab.hpp) | Shared `DX_TABLE[64]` (`[1..127]`, exact 1-unit resolution on `1..32`), `DY_TABLE[128]` (`[-128..127]`, exact 1-unit resolution on `-32..+32`), 16-dim continuous/conditioning features, `GDTK` v1 corpus loader, and `ANET` v1 checkpoint save/load (fp32 & fp16). |
| [native/gd_track_model.hpp](../native/gd_track_model.hpp) | Pre-RMSNorm causal Transformer with SiLU FFN and factorized `(dx, dy | context, dx)` dual head, pluggable `LinearBackend`, Accelerate fp32 reference backend, AdamW with weight decay/clipping/EMA, dynamic window sampler (start-of-track BOS + mid-track continuation), top-p sampler with vertical drift governor, and vocab + central finite-difference gradient self-tests. |
| [native/ane_track_kernels.hpp](../native/ane_track_kernels.hpp) | Low-level ANE backend (`ane-native` v0.2.0 / `AppleNeuralEngine.framework`, zero CoreML): persistent dynamic-weight MIL kernels compiled once at startup (`AneTrackTrainEngine`, 10–11 total compiles, compile-budget guard vs macOS's ~119/process cap) + frozen-weight `BLOBFILE` deployment trunk (`AneTrackFrozenInfer`, 1 compile). |
| [native/track_builder_trainer.cpp](../native/track_builder_trainer.cpp) | CLI trainer with `--selftest`, `--eval`, `--export-f16`, `--mins`/`--steps`, dynamic FP16 loss scaling, resumable `state.bin`, JSONL metrics, atomic `best.bin` / `best_f16.bin` / `latest_f16.bin`. |
| [native/ane_track_builder_worker.cpp](../native/ane_track_builder_worker.cpp) | Separate inference worker (does not touch `ane_bot_worker.cpp`) with `--probe`, `--generate`, and JSONL `--serve` mode for host-side road generation. |
| [native/CMakeLists.txt](../native/CMakeLists.txt) | `option(GD_BUILD_TRACK_BUILDER ... OFF)`; [scripts/ane_build.mjs](../scripts/ane_build.mjs) turns it on and builds `ane_track_builder_worker` after `ane_bot_worker` (a failure there only leaves the AI builder off). |
| [src/mp/builtRoad.ts](../src/mp/builtRoad.ts) | Shared rules: segment ranges, seed extraction (last ≤63 in-range segments of the road), the x cap. `LevelLoader.appendRoad` applies a chunk identically on server and clients. |
| [server/bots/TrackBuilderClient.ts](../server/bots/TrackBuilderClient.ts) | Probe (Apple Silicon, worker built, weights present, ANE up) and the `--serve` JSONL client. |
| [server/RoadGrower.ts](../server/RoadGrower.ts) | Server-side road growth: one 64-segment chunk at a time until the road is 1600 file units ahead of the frontmost rider (humans and bots, from their latest states); applies it to the server's level (the bots ride it) and broadcasts it; replays the log to joiners. |
| [scripts/eval_track_builder.ts](../scripts/eval_track_builder.ts) | Rideability checks: `--mode scratch` (a bot rides AI-built vs real held-out road, paired by track) and `--mode served` (the server's own chunk picking: bridges, candidates, difficulty hit). |
| [server/bots/RoadJudge.ts](../server/bots/RoadJudge.ts), [RoadJudgePool.ts](../server/bots/RoadJudgePool.ts) | The bot panel that rides a piece of road and scores it (passable, difficulty 0..1), and the worker threads the server runs it on. |
| [server/bots/RoadCritic.ts](../server/bots/RoadCritic.ts), [ml/train_road_critic.py](../ml/train_road_critic.py) | The road critic: guesses the panel's verdict in about 2 ms, to pick which drafts the bots ride (§8.2). Weights: `server/bots/weights/road_critic.bin`. |
| [server/bots/RoadTaste.ts](../server/bots/RoadTaste.ts), [MixedBuilder.ts](../server/bots/MixedBuilder.ts) | Kinds of section, the section plan, and how much a piece repeats recent road; the model and the Markov-style builder drafting in turn (§12). |
| [scripts/label_track_difficulty.ts](../scripts/label_track_difficulty.ts) | Labels every 32-segment corpus window with the panel's difficulty for training (`--difficulty` in the trainer; features 16–17, §9). |

## 3. Why This Low-Level ANE Design

This targets the same constraints behind maderix/ANE and Orion v2, built on top of the repo's
already-linked `paoloanzn/ane-native` v0.2.0 (`_ANEInMemoryModelDescriptor` + `_ANEInMemoryModel`
+ `IOSurface`, no CoreML):

1. **Zero recompilation during training.** Unlike `vision_trainer.cpp` (which recompiles a frozen
   conv net once per PPO iteration every ~10 s), supervised SGD runs thousands of steps and would
   hit macOS's ~119 compiles/process limit and lose time to `ANECCompile`. `AneTrackTrainEngine`
   compiles **10–11 persistent dynamic-weight kernels once at startup** and reuses them across
   **every layer and every step**, guarded by `AneCompileBudget` (ceiling 96).
2. **`matmul` instead of `conv` for dynamic weights.** As recorded in
   [neural-bots-handoff.md](neural-bots-handoff.md), `ANECCompiler` on M1 Pro (`h13g`) rejects
   `conv` ops with runtime-input weights, while `matmul` accepts both operands as runtime FP16
   `IOSurface` tensors.
3. **Heavy GEMMs on ANE; fragile ops in fp32 Accelerate.** `qkv_fwd`, `o_fwd`, `ffn_fwd`
   (including SiLU), `attn_fwd` (with `-10000.0` mask, never `-inf`), backward `dX` projections, and
   backward `dW` reductions run on the ANE. RMSNorm forward/backward, attention softmax backward,
   cross-entropy loss, and master-weight AdamW stay in fp32 on host Accelerate to avoid FP16 NaN
   cascades. `dW` kernels take a runtime FP16 `inv_s` (`1 / (loss_scale * grad_accum)`) input to
   keep `K = B * S` reductions inside FP16 range.
4. **No `M*N*K > 2^28` violations.** Default `B=16, S=64` (`T=1024`), `D=256`, `H=4` (`hd=64`),
   `F=512`, `L=4` (~2.25M params, ~4.5 MB in fp16): largest matmul (`qkv_fwd`, `qkv_dx`, `dw_d3d`)
   is `1024 * 256 * 768 = 201M < 2^28`. Effective batch `64` sequences comes from `grad_accum=4`.
5. **Dual-factorized output head `P(dx_t | h_t) * P(dy_t | h_t, dx_t)`.** Preserves native GD
   variable segment lengths (sharp 1–4 unit rock walls and long jumps) and guarantees `dx >= 1`
   by construction so every emitted point passes `LevelLoader.addPoint`.
6. **Frozen-weight deployment trunk.** `AneTrackFrozenInfer` bakes all `L` layers into a single
   MILBlob v2 constant program (`B=1, S=64`) for fast live generation.

### Future Speedups (if profiling asks for them)

- **Single spatially-packed `IOSurface` per kernel** (Orion/maderix packing `[X; W]` along width)
  if `IOSurfaceLock` + row copy overhead shows up in profiling.
- **`ane_evaluate_linked`** (`ane_link`) to chain `qkv_fwd -> attn_fwd -> o_fwd` without host
  round-trips inside the trunk.
- **KV cache** in `AneTrackFrozenInfer` (full `S=64` recompute takes ~10–20 ms per 64-segment
  chunk, which is ~1,000 world units generated off-path ahead of the `1600`-unit margin).
- **Physics-grounded rejection / RL polish:** construct `gd::TrackData` from generated deltas and
  score/filter chunks with `gd_physics.hpp` + the shipped Apex `neural_bots_vision.bin` rider.

## 4. Binary & Wire Specs

### 4.1 `GDTK` v1 Corpus (`runs/track_builder/corpus.bin`, little-endian)

- **Header (64 bytes):** `magic="GDTK" (0x4B544447)`, `version=1`, `track_count (u32)`,
  `reserved0 (u32)`, `total_segments (u64)`, `train_count (u32)`, `val_count (u32)`,
  `dx_bins=64 (u32)`, `dy_bins=128 (u32)`, 6 reserved `u32`.
- **Track index (`track_count * 24` bytes):** `seg_offset (u64)`, `seg_len (u32)`, `level (u8)`,
  `split (u8: 0=train, 1=val)`, `flags (u16)`, `mean_dx (f32)`, `roughness (f32)`.
- **Segments (`total_segments * 2` bytes):** `(uint8 dx [1..127], int8 dy [-128..127])`.

### 4.2 `ANET` v1 Weights (`best.bin` fp32 / `best_f16.bin` fp16)

- **Header (56 bytes, 14 × `u32`):** `magic="ANET" (0x54454E41)`, `version=1`, `fmt (3=f32, 4=f16)`,
  `ctx_len`, `d_model`, `n_layers`, `n_heads`, `d_ff`, `dx_bins`, `dy_bins`, `dx_emb`, `dy_emb`,
  `cont_dim`, `dy_hidden`.
- **Tensors:** exact order defined by `TrackWeights::tensor_refs()` in
  [native/gd_track_vocab.hpp](../native/gd_track_vocab.hpp).

### 4.3 Multiplayer `ai` Integration (wired)

As built: the server owns generation (`server/RoadGrower.ts`), starting during the countdown, since
the built-in tracks are shorter than the margin. It sends
`{ t: 'roadChunk', mapSeq, from, deltas }` (`from` = AI segment index, so a reconnect replay at
`from = 0` skips what a client already has). The drift governor's target is the seam's Y, and
`meanDx` / `roughness` come from the raced track, so the road keeps its style. Seeds are
deterministic per (server salt, map, chunk). If the worker dies, the road stops growing; nothing
else changes. The original plan follows.

Unlike `next-tracks` (where every client joins the pack's tracks itself, `LevelLoader.loadJoinedTracks`),
`ai` must keep every client (including non-Mac browsers) and server bots on the **exact
same** generated geometry:

1. Host spawns `ane_track_builder_worker --serve server/bots/weights/track_builder.bin` when
   `config.road === 'ai'` and ANE probe succeeds.
2. When anyone finishes (or `leaderX` approaches `lastPointX - 1600 * 8192`), the server sends a
   `gen` JSONL request seeded with the last `<= 63` `(dx, dy)` segments of the active level,
   `anchorY = lastY / 8192`, `targetY = 0` (soft vertical drift governor).
3. Server appends the returned chunk via `base.addPoint(lastX + dx * 8192, lastY + dy * 8192)`,
   calls `prepareLevelGeometry(base)`, stores the generated chunk log for late joiners/reconnects,
   and broadcasts a new S2C message:
   `{ t: 'roadChunk', mapSeq, startSeq, anchorX, anchorY, deltas: [dx, dy][] }`.
4. **Long-run coordinate safety:** `LevelLoader.appendRoad` bypasses `addPointSimple`'s 16-bit
   wrap, so `levelX` uses `sim_x_f16 = levelX << 1` (safe up to `fileX < 131,072` world units,
   ~100+ screens). Keep `targetY = 0` and `max_abs_y = 20000` so Y never wraps `int16`.

## 5. Commands

```sh
# 1. Dry-run corpus extraction on 25 packs, then build full corpus
node scripts/build_track_corpus.mjs --dry-run --limit 25
node scripts/build_track_corpus.mjs --out runs/track_builder/corpus.bin

# 2. Configure & build opt-in targets (leaves existing ane_bot_worker untouched)
cmake -S native -B native/build -DCMAKE_BUILD_TYPE=Release -DGD_BUILD_TRACK_BUILDER=ON
cmake --build native/build --target track_builder_trainer ane_track_builder_worker -j

# 3. Run self-tests (vocab round-trip, CPU finite-diff check, ANE vs CPU parity)
native/build/track_builder_trainer --selftest --backend cpu
native/build/track_builder_trainer --selftest --backend ane
# If h13g rejects 4D batched attention reshape/transpose, re-test with:
native/build/track_builder_trainer --selftest --backend ane --no-ane-attn

# 4. Short smoke train (e.g. 200 steps), then longer run
native/build/track_builder_trainer --corpus runs/track_builder/corpus.bin --out runs/track_builder --steps 200
native/build/track_builder_trainer --corpus runs/track_builder/corpus.bin --out runs/track_builder --mins 60

# 5. Inspect generated track chunk & probe worker
native/build/ane_track_builder_worker --probe --weights runs/track_builder/best_f16.bin
native/build/ane_track_builder_worker --generate runs/track_builder/best_f16.bin --level 1 --segs 64
```

## 6. Reviewer Checklist

- [x] **`AttnFwdKernel` MIL on M1 Pro (`h13g`, macOS 15.7.7):** `split`, `reshape`, `transpose`,
  `matmul`, and `softmax(axis=3)` compile and pass (`attn_p` `4.63e-4`, `attn_ctx` `5.35e-4`).
- [x] **`AneTrackFrozenInfer` RMSNorm:** `rsqrt` was rejected (`InvalidMILProgram`) on `h13g`;
  switched to `pow(x=me, y=fp16(-0.5))` with scalar `fp16(0.0001)`. Verified `--temp 0` parity and
  33.9 ms vs 143.5 ms CPU for 64 segments (`4.2×` speedup).
- [x] **M1 Pro `sigmoid` LUT precision:** `ffn_hpre` is exact fp16 (`6.42e-4`), while `ffn_hact`
  (`h_pre * sigmoid(h_pre)`) shows `1.52e-2` max error (`ffn_fwd` `3.53e-2`); tolerances adjusted
  to `2.5e-2` / `5.0e-2` with explanatory comment. Consider `leaky_relu(0.1)` or `gelu` if tighter
  precision is ever needed.
- [x] **FP16 `dW` dynamic loss scaling:** zero non-finite skips in the 3-minute smoke run; scale
  climbed cleanly `256 → 512 → 1024`.
- [x] **`build_track_corpus.mjs`:** verified on full archive with Node 22+ native TS stripping of
  `src/editor/mrg.ts` (`0` parse errors, `0` placeholders).
- [ ] **Note on `build_track_corpus.mjs --limit` stats:** `duplicatePacksSkipped` and
  `repairedPacksUsed` currently count over all packs before slicing to `--limit`.
- [x] **Evaluate trained-track rideability & mode collapse**: see §8. Greedy decoding (`--temp 0`)
  still gives flat road, but the server always samples at 0.9.
- [x] **Benchmark CPU vs ANE trainer `tok/s`** (2026-12-21, 100 steps each, with an MLX job
  sharing the machine): ANE **~9.5k**, CPU fp32 Accelerate **~9.1k**, ANE with CPU attention
  (`--no-ane-attn`) **~8.2k**. The ANE is only ~5% ahead: host-side work (norms, softmax backward,
  AdamW, IOSurface copies) dominates a step at this size.
- [x] **Wire multiplayer `roadChunk` sync** (§4.3). Unlocking needs only the weights file.
- [x] **Let a small model pre-pick drafts for the bots** (the road critic): §8.2.
- [ ] **v2: bigger model, then practice against the critics.** Ran 2026-12-21; missed ship rule 2, not shipped: §11.1.
- [ ] **Later, only if v2 is not enough: reinforcement fine-tuning.** Reward the builder for chunks
  the panel finds passable and near the asked difficulty, while a penalty keeps it close to the
  imitation model so the road still looks like Gravity Defied. Score each chunk on its own: an
  averaged reward lets boring road with one impossible spike pass as "medium". Keep the bots
  fixed (if they learn too, the two escalate). Bots are not people: calibrate the difficulty scale
  against real players' crashes before trusting it.

## 7. Smoke Test Results (2026-12-20, M1 Pro `h13g`, macOS 15.7.7)

- **Corpus (`runs/track_builder/corpus.bin`, 11 MB):** `1,557` playable packs (`734` repaired),
  `110,717` raw tracks → **`61,179` unique track runs** (`48,119` duplicates removed, `8,236`
  jump breaks, `0` parse errors, `0` placeholders), **`5,006,954` segments** (`57,992` train /
  `3,187` val; Easy `21,497`, Medium `18,557`, Pro `21,125`). Quantization exactness: `dx`
  `88.91%` (MAE `0.1244`), `dy` `85.68%` (MAE `0.1703`).
- **Self-tests (`--selftest --backend ane`):** vocab PASS; finite-diff PASS (`max_ratio=0.179`,
  `max_abs=3.60e-4`); 11/96 persistent kernels compiled once; all matmul/attn/dX/dW checks PASS
  (`2.9e-5` to `6.7e-4`; `ffn_hact` `1.52e-2`, `ffn_fwd` `3.53e-2` from `h13g`'s `sigmoid` LUT).
- **3-minute ANE training (`runs/track_builder_smoke`, 2,214,784 params, `S=64 D=256 L=4 H=4 F=512`):**
  - `429` optimizer steps (`eff_seq=64`, `1.76M` segments seen), `0` skipped steps, `compiles=11/96`
    throughout, loss scale `256 → 512 → 1024`, throughput `~7.1k–9.8k tok/s` (`~8.3k tok/s`).
  - Train loss `8.8684 → 6.98–7.12` (uniform random baseline: `ln(64)+ln(128) = 9.011`, `13.000 bits/seg`).
  - Validation loss (EMA, monotonic across every eval): step 50 `8.5578` → step 400 **`7.2827`**
    (`dx=3.2232`, `dy=4.0595`, **`10.507 bits/seg`**).
  - Outputs: `best_f16.bin` (4.2 MB), `best.bin` (8.4 MB), `state.bin` (34 MB), `metrics.jsonl`.
- **Frozen ANE worker (`ane_track_builder_worker`):**
  - `--probe`: `ok=true, engines=1, cores=16, arch="h13g", weightsOk=true`.
  - `--generate --segs 16 --temp 0 --seed 42`: ANE `11.0 ms` vs CPU `38.0 ms` (identical output).
  - `--generate --segs 64 --temp 0.9 --top-p 0.92 --seed 42`: ANE **`33.9 ms`** (`1,213` world
    units, `finalY=-146`) vs CPU `143.5 ms` (**`4.2×` speedup**); first 23 tokens matched
    CPU identically before fp16 rounding diverged sampling.
  - `--serve`: `{"ready":true,"backend":"ane","compiles":1}`; `ping`, seeded `gen` (8 segs,
    `18.1 ms`), and `quit` succeeded.

## 8. v1 Training and Rideability (2026-12-21)

- **Run (`runs/track_builder_v1`):** `--mins 90 --total-steps 12500` on the ANE, same architecture
  as the smoke run. It stopped at step 15,090 with no skipped steps and 11/96 compiles. Val loss
  `7.20` at step 500, `6.78` at 2,000, then flat at **`6.558`** (`9.46 bits/seg`) from about
  12,500. For comparison: smoke run `7.28`, unigram (context-free) baseline about `8.3`.
  Shipped as `server/bots/weights/track_builder.bin` (`best_f16.bin`, 4.4 MB).
- **Rideability (`scripts/eval_track_builder.ts --n 60 --secs 90`):** 60 val tracks, 20 per level.
  The server's planner bot (skill 1) rides 128 segments that are either the real track's opening or
  the model's, generated from scratch with the real track's level and style. Paired by track.

  | Road | Reach | Finished | Mean \|dy/dx\| | Walls / 128 segs | Vertical range |
  | :--- | ---: | ---: | ---: | ---: | ---: |
  | real | 65.8% | 21/60 | 16.3 | 32.2 | 540 |
  | smoke model, temp 0.9 | 40.0% | 8/60 | 19.6 | 39.4 | 430 |
  | **v1, temp 0.9 (served)** | **69.5%** | **15/60** | **31.9** | **45.2** | **657** |
  | v1, temp 0.75 | 82.5% | 23/60 | 47.1 | 52.1 | 1879 |
  | v1, temp 1.0 | 56.7% | 12/60 | 21.2 | 36.0 | 264 |

  At 0.9, v1 road is about as rideable as real road, with a similar vertical range. Its main quirk
  is about 40% more walls (`dx <= 2`, `|dy| >= 8`) than real tracks. Lower temperatures make the
  road easier but climb or drop in long staircases; higher temperatures match the style better but
  make the road harder.
- **Seen live (browser, 7 neural bots, Medium "Modesty"):** the server built road from the
  countdown on, bots kept riding past the flag up to 167% progress, and the client drew the AI
  road in rainbow colors past the finish.
- **Next:** the loss flattened at 2.2M parameters, so v2 is bigger, and trained on the bots'
  difficulty labels (§9).

### 8.1 Serving with the Bot Panel (2026-12-21)

- **v1 makes impassable needles, worst with long seeds.** A "needle" is a near-vertical wall up and
  straight back down. Real tracks have them too (0.72% of corpus segments, concentrated in a few
  hundred comb-style and "magic spike" tracks: 597 tracks have 10 or more max-height ones), and v1
  makes about 2.6x as many. Seeded like the server first did, with the road's last 63 segments, the
  planner got through 1/24 64-segment chunks; with 16 segments, 8/24 (real stretches: 10/24). The
  scratch eval above started from nothing and missed this.
- **What the server does now (`server/RoadGrower.ts`, `server/bots/RoadJudge.ts`):** chunks of 32
  segments, seeded with the road's last 16. Each candidate is ridden, in worker threads, by four
  bots from the server's skill scale: demo AI 0.1, heuristic 0.45, light planner 0.75, full planner
  1.0, with 15 simulated seconds each, coming in over the 16 seed segments. If the full planner
  doesn't finish, the candidate is never served. Difficulty = the panel's failure share (a rider
  that fails counts `1 - reach/2`). The server aims for a difficulty set by the map level (Easy
  0.25, Medium 0.4, Pro 0.55) in a slow wave of ±0.15, and takes the first passable candidate
  within 0.15 of it, two candidates per round, up to 4 rounds. Otherwise it takes the nearest
  passable one, and if none passed, a gentle 400-unit bridge. Sampling starts at temperature 0.75:
  a round that was all too easy raises it 0.15, a round where nothing passed lowers it (range
  0.5..1.2). Without that, a flat stretch seeds more flat road forever. Each segment's difficulty
  (0..100) goes out in `roadChunk.d`, and clients draw AI road green to red instead of
  shimmering.
- **The fly-in animation** alternated every segment up and down, which drew a comb of spikes over
  the AI builder's short segments. It now alternates per 40 units of road.
- **v1 reference, served mode** (`node scripts/eval_track_builder.ts --mode served --weights
  server/bots/weights/track_builder.bin --n 30`): **9/30 bridges, 6.4 candidates and 3.7 s per
  chunk, served difficulty off target by 0.21** (mean 0.56). In a live game with 7 neural bots,
  bots reached 376% (unjudged v1: 167%).
- **v1 reference on 150 chunks** (the one v2 is compared with; n = 30 was too noisy): **34/150
  bridges (23%), off target by 0.17**, 6.1 candidates per chunk. Of the raw first-round candidates,
  before the server picks any, 37.7% are passable. Bridges by level: Easy 6, Medium 14, Pro 14 of 50.

### 8.2 The Road Critic (2026-12-21)

Generating a piece of road takes about 15 ms; having the panel ride it takes a second or more. So the
server now drafts 16 pieces per round, and the bots ride only the two the critic likes best. The bots
still have the last word: nothing they can't pass is served.

- **What it is:** a 69k-parameter conv net over the piece and the 16 segments before it. It predicts
  the difficulty band, or "impassable", and scores a draft by how likely the bots are to pass it and
  find it near the target. If its weights file is missing, the bots ride every draft, as before.
- **Training:** 20,000 labeled windows (`scripts/label_track_difficulty.ts --limit 20000`), then
  `ml/.venv/bin/python ml/train_road_critic.py`, a few minutes on the CPU. On tracks it never saw:
  passable or not, AUC 0.90; difficulty of passable road, correlation 0.77; its favorite eighth of the
  road is 90% passable (33% overall). Half the labels gave AUC 0.89, so more labels would add little.
  The panel itself flips passable/impassable on 15% of windows when re-judged with another seed.
- **Served mode, v1 weights, the same 150 chunks** (`--no-critic` gives the first column):

  | | v1 | v1 + critic | Change (90% interval) |
  | :--- | ---: | ---: | ---: |
  | Bridges | 34/150 | **24/150** | -3% to -11% of chunks |
  | Off target | 0.17 | **0.14** | -0.02 to -0.05 |
  | First-round rides that pass | 37.7% | 54.3% | |
  | Nearly flat chunks (under 20 units high) | 22% | 29% | |

  The price is slightly more flat chunks.

## 9. Todo: v2, Trained on the Bots' Difficulty Labels — Runbook

> [!WARNING]
> **Superseded by §11 (2026-12-21).** Imitation with labels hardly follows the asked difficulty (§10.1),
> and the training below runs about 20x slower on the ANE than on the GPU. Kept for reference.

**Why:** v1 learned only to imitate tracks, so it can't tell passable road from impassable road,
and serving it takes many candidates and bridges (§8.1). v2 learns from the bots: each 32-segment
stretch of the corpus gets the panel's difficulty as an extra input (two features: the difficulty,
and a "known" flag). Asked for 0.4, the model should make road the bots find about 0.4 hard, and
the road's color then shows the difficulty the builder intended. v2 is also bigger (v1 stopped
improving).

**Goal:** a v2 that beats v1 in served mode (step 5). If it doesn't, keep v1 and report: that is a
fine outcome.

Run every command from the repo root. Each step says what you should see. If you see something
else, stop and report it; don't change code to make a check pass. This takes two nights: labels on
the first, training on the second.

**The v2 model config (checked on 2026-12-21 on the M1 Pro: trains, passes the startup check, and
the worker serves it):**

| Flag | v1 | v2 |
| :--- | ---: | ---: |
| `--d-model` | 256 | 384 |
| `--layers` | 4 | 6 |
| `--heads` | 4 | 6 |
| `--d-ff` | 512 | 768 |
| `--ctx` | 64 | 128 |
| `--batch-seq` | 16 | 4 |
| `--grad-accum` | 4 | 16 |
| `--difficulty` | – | `runs/track_builder/difficulty.tsv` |
| Parameters | 2.2M | 7.3M |
| Weights file (fp16) | 4.4 MB | 14.5 MB |

Don't change these numbers unless step 3 fails. Two limits rule them out:
- **ANE matmul size:** every `M*N*K` must be at most `2^28`, where `M = batch-seq * ctx` (here 512).
  For example `512 * 384 * (3 * 384) = 226M`, which is OK. Too big makes the trainer stop with
  `M*N*K exceeds 2^28`.
- **FFN width:** the startup ANE-vs-CPU check's `ffn_fwd` error grows with `--d-ff`: 512 gives
  `3.5e-2`, 768 gives `4.5e-2`, 1024 gives `5.3e-2`, which fails the `5.0e-2` limit and stops with
  `ANE vs CPU parity check failed`. Never raise the tolerance to get past this.

### Step 1. Build, and check v1's reference numbers

```sh
npm run ane:build
ls -la runs/track_builder/corpus.bin
node scripts/eval_track_builder.ts --mode served --weights server/bots/weights/track_builder.bin \
  --n 150 --jobs 4 --threads 6
```

The build should end with `Built native/build/ane_track_builder_worker`, and `corpus.bin` should be
about 11 MB. If `corpus.bin` is missing, build it first (a few minutes):
`node scripts/build_track_corpus.mjs --out runs/track_builder/corpus.bin`.
The eval takes about 5 minutes, and its summary should match v1 with the critic in §8.2: 24/150
bridges, off target by 0.14 (the picks are deterministic; only the times vary). If it doesn't match,
something else changed: stop and report.

### Step 2. Night 1: label the corpus with the bots

```sh
node scripts/label_track_difficulty.ts --threads 6 > runs/track_builder/label.log 2>&1
```

Run it in the background. It should first print
`[label] 172395 windows in 61179 tracks; 0 already labeled; labeling 172395 with 6 threads`,
then a progress line every 200 windows, with the rate (about 5–6 per second), the share judged
impassable (about 65%: real tracks are hard for the bots, and that's expected), and an ETA (about
8–9 hours). To check on it: `tail -2 runs/track_builder/label.log`.
- It writes `runs/track_builder/difficulty.tsv` as it goes. You can stop it at any time (Ctrl-C or
  kill): windows go in a shuffled order, so whatever is done is an even sample.
- To continue later, run the **same command** again: it skips what's in the file.
- At least **60,000** labeled windows are needed before step 3 (`wc -l
  runs/track_builder/difficulty.tsv`). All 172,395 is better.
- If the rate drops below 2 per second, something else is using the CPU heavily. Stop and report.

### Step 3. Two-minute trial with the labels

```sh
rm -rf runs/track_builder_v2_trial
native/build/track_builder_trainer --corpus runs/track_builder/corpus.bin --out runs/track_builder_v2_trial \
  --difficulty runs/track_builder/difficulty.tsv \
  --steps 30 --ctx 128 --d-model 384 --layers 6 --heads 6 --d-ff 768 --batch-seq 4 --grad-accum 16 \
  --eval-every 30 --save-every 30 --log-every 10
```

You should see:
- `[labels] ... windows from runs/track_builder/difficulty.tsv: X% of segments labeled, about 65% of
  labeled ones impassable`, where X roughly matches the share of windows you labeled.
- `Fresh model: ... (7266688 params)`.
- Every `[selftest]` line ending in `PASS`.
- Three `[step ...]` lines with the loss going down (about 9.0 → 8.3), then `[done]`.

Write down the `tok/s` number from the step lines (about 2000 on the M1 Pro).
- If `ffn_fwd` fails, rerun with `--d-ff 512` and use 512 from here on.
- If it says the labels are `for a corpus with N tracks`, the corpus was rebuilt after labeling:
  move `difficulty.tsv` away and redo step 2.
- Anything else failing: stop and report.

Then check the trial weights take a difficulty:

```sh
echo '{"cmd":"quit","id":1}' | native/build/ane_track_builder_worker --serve runs/track_builder_v2_trial/best_f16.bin
```

The first line must end in `"difficulty":true}`. If it says `false`, stop and report.

### Step 4. Night 2: train v2

Work out the number of steps. One step is `4 * 128 * 16 = 8192` tokens, so
`total_steps = minutes * 60 * tok_s / 8192`. At 2000 tok/s, an 8-hour run (480 minutes) gives
`480 * 60 * 2000 / 8192 ≈ 7000`. Round down to the nearest 500.

```sh
mkdir -p runs/track_builder_v2
native/build/track_builder_trainer --corpus runs/track_builder/corpus.bin --out runs/track_builder_v2 \
  --difficulty runs/track_builder/difficulty.tsv \
  --mins 480 --total-steps 7000 --ctx 128 --d-model 384 --layers 6 --heads 6 --d-ff 768 \
  --batch-seq 4 --grad-accum 16 --eval-every 250 --save-every 250 \
  > runs/track_builder_v2/train.log 2>&1
```

Run it in the background, and don't run the labeler (step 2) at the same time. To check on it:
`grep eval_step runs/track_builder_v2/metrics.jsonl | tail -3`.
- `val_loss` should keep dropping. It is measured without labels, so it compares directly with
  v1's **6.558**.
- If the run gets interrupted, run the **same command** again: it resumes from
  `runs/track_builder_v2/state.bin`.
- It ends after `--mins`, and the log's last line starts with `[done]`. With `--mins`,
  `--total-steps` only sets how fast the learning rate falls: steps past it run at the lowest rate.
  `--mins` counts from each start, so after an interruption lower it to the time that was left.
- If `skip` in `metrics.jsonl` keeps going up, or `val_loss` turns `nan`, stop and report.

### Step 5. Compare v1 and v2 the way the server uses them

```sh
W=runs/track_builder_v2/best_f16.bin
native/build/ane_track_builder_worker --probe --weights $W
node scripts/eval_track_builder.ts --mode served --weights server/bots/weights/track_builder.bin \
  --weights $W --n 150 --jobs 4 --threads 6 --json runs/track_builder_v2/eval_served.json \
  > runs/track_builder_v2/eval_served.log 2>&1
grep -E 'bridges|first round|minus' runs/track_builder_v2/eval_served.log
# Speed, one chunk at a time as on the server (nothing else heavy running):
node scripts/eval_track_builder.ts --mode served --weights $W --n 30 | grep bridges
```

The probe should print `"ok":true` and `"weightsOk":true`. The big eval takes about 10 minutes and
prints a summary per model (v1 first, then v2; v1's should match step 1), then a `minus` line: v2
minus v1, paired by chunk, each with a 90% interval. Negative is better for bridges and off target.

**Ship v2 only if all of these hold:**
1. It needs at least a third fewer bridges than v1 (24/150 → 16/150 or fewer), and the whole 90%
   interval of `bridge share` is below 0.
2. Its `off target` is at least 0.03 lower on the `minus` line, with the whole interval below 0. That
   means the bots find its road about as hard as it was asked to make it.
3. Its seconds per chunk in the `--n 30` run are at most 5.0. Slower, and the road can't keep ahead
   of the riders.
4. Its best `val_loss` (the `best_val` on the `[done]` line) is below **6.65**. It should beat
   6.558; this only rules out a broken run.

If any of these fails, don't ship. Add a v2 entry to §8.1 with the numbers and the reason, and tick
the todo item with "not shipped".

### Step 6. Ship it (only if step 5 passed)

1. `cp runs/track_builder_v2/best_f16.bin server/bots/weights/track_builder.bin`
2. Start a headless game and read the server's log for a minute:
   `node server/dedicated.ts --road ai --bots 4 --time 120 --talk off`. The log should say
   `ai road: track builder ready (ane, bot-judged)` and then print `ai road: chunk N ...`
   lines with mostly `d=` values, not `bridge`. Stop it with Ctrl-C.
3. Run `npx tsc -b`, `npx eslint .` and `npm test`; all must pass.
4. Add a v2 entry to §8.1: the training run (steps, minutes, best val loss) and the step 5 lines for
   v1 and v2. Tick the todo item and point it to the entry.
5. Commit only these files (other agents may have changes in the tree), then push to `main`:
   `git add server/bots/weights/track_builder.bin docs/neural-track-builder.md`.

## 10. Handoff Notes (2026-12-21): Progress and Open Concerns

Written for the next agent. The previous agent's own assessment, not a spec: check it against the
code.

### What's done (all on `main`)

| Commit | What |
| :--- | :--- |
| `e9e200e` | `rainbow-ai` multiplayer: server-grown road, `rainbowChunk` sync, late-join replay, `--rainbow ai` for `npm run server`. |
| `4f38495` | v1 weights shipped (`server/bots/weights/track_builder.bin`, val 6.558). |
| `cb698d4` | Fly-in animation alternates per 40 units of road, not per segment (the "comb of spikes" look). |
| `d1ce959` | Bot panel judges every chunk; impassable chunks are never served; road drawn green to red by difficulty; served-mode eval. |
| `9fe593e` | Difficulty labeler, 18-wide inputs (v1 still loads, output unchanged), trainer `--difficulty`, worker difficulty target, runbook §9. |
| `116634d`, `52d2762` | Earlier runbook drafts (superseded by §9). |

Seen working: headless games with neural bots (`node server/dedicated.ts --road ai --bots 4`), and
in the browser (bots reached 376% on judged road; colors green → yellow → orange as expected). Tests:
`server/roadGrower.test.ts` (9 tests, one rides the real bot panel), 108 in the suite.

### 10.1 Blocking: before spending the nights of §9

1. **The ship test was too noisy: fixed.** Served mode now takes `--jobs`, so 150 chunks take about 5
   minutes, and it compares models paired by chunk with 90% intervals. v1's numbers are in §8.1, the
   margins in step 5.
2. **Does the model follow the difficulty input? Hardly: no-go** (2026-12-21). A v1-sized model,
   trained for 30 minutes on 20k labeled windows (11.5% of the road):
   - *Loss on held-out labeled road* (`track_builder_trainer --difficulty <labels> --eval <best.bin>
     --val-batches 300`): no gain from the true difficulty (-0.001 +- 0.001); the opposite one costs
     0.019. So the input reaches the model, but the model gets nothing out of it.
   - *Raw drafts* (`--mode steer`: asks for 0.15 and 0.65, judges without picking): 0.03 to 0.05
     harder when asked for 0.65. The bar was 0.15. Served difficulty can't be used for this test: the
     server picks the candidate nearest the target, so it follows the target even for v1.
   - **Why:** the labels are fine (a window's own shape predicts passability), but given the track's
     level and roughness and the road before, simple shape features say only about 0.055 nats more per
     window, 0.002 per segment, against a loss of 6.7. Imitation training has almost no reason to use it.
   - *Guidance* (`--guidance`, worker `"guidance"`; also runs the model without the difficulty and
     scales up the difference) does help: 0.09 at strength 4 (90%: 0.05 to 0.13, n = 150), 0.12 at 8
     (n = 60). It makes easy requests flatter (43% nearly flat at 8). The server doesn't use it.
   - *More passes over the same labels* (`--labeled-share 0.8`, 12 more minutes) didn't help: 0.05.
   - *Served mode with the critic*, the same 150 chunks. The 30-minute model needs fewer bridges than
     v1, most clearly with guidance, though it is no closer to the target:

     | With the critic | Bridges | Change vs v1 (90%) | Off target | Nearly flat |
     | :--- | ---: | ---: | ---: | ---: |
     | v1 | 24/150 | | 0.14 | 29% |
     | go/no-go model | 18/150 | -1% to -7% of chunks | 0.14 | 31% |
     | go/no-go model, guidance 4 | **14/150** | -3% to -10% of chunks | 0.15 | 24% |

     It doesn't meet step 5 (off target not lower; val loss 6.78, over 6.65), so it isn't shipped. But a
     full v2 looks more promising than the first two checks suggested. To ship one with guidance, the
     server must pass `guidance` in `RoadGrower.buildChunk`, and step 5's eval needs `--guidance 4`.
   - Not tried: training on all 172k labels.

### 10.2 Known weaknesses and things I'm not happy with

- **v1 is weak in served mode.** 9/30 chunks need the bridge, the served difficulty is off target by
  0.21, it makes flat, very short chunks at low targets, and the occasional 1,600-unit flat chunk.
  The serving machinery hides this (nothing impassable is served), but the road is often bland.
- **The judge rides pieces on their own.** It uses a flat run-up plus the 16 real segments before the
  piece, so arrival speed from the real road isn't reproduced. A piece can pass the judge and still
  catch riders coming in fast, or the reverse.
- **"Passable" means passable for the planner,** which has perfect physics lookahead. Huge cliff
  drops pass (it just falls), and some obstacles a person can't do pass too. The 0..1 scale comes
  from bots and is not calibrated against humans. The difficulty formula (a failing rider counts
  `1 - reach/2`) is ad hoc.
- **The panel leaves out the in-game neural (ANE vision) bots,** which are the riders people
  actually race. It runs CPU-only so it fits in worker threads. Adding them would make difficulty
  closer to what players see.
- **65% of real track stretches are labeled impassable.** Real tracks are hard, but a 15-second
  budget per rider and deterministic single attempts may overstate it. If v2 asked for 0.4 still
  comes out hard, try `--secs 25` in the labeler before anything else.
- **Cost:** about 3.7 s of CPU (2 threads) per chunk with v1. It kept ahead in the tests, but it
  hasn't been measured on a slower Mac, or with 7 neural bots and several humans at once.
- **The scratch-mode numbers in §8 don't reproduce exactly** any more. The ride code moved into
  `RoadJudge.ts`, and the planner's random seeding changed with it. Trends hold; exact figures don't.
- **Comb tracks stay in the corpus on purpose.** The labels should teach the model that needle combs
  mean 1.0 (impassable). If the go/no-go fails for data reasons, the fallback is dropping tracks
  with 10 or more max-height needles (about 600 of 61k; no corpus-builder option for this yet).
- **Two heavy jobs share this Mac.** The labeler keeps 6 CPU threads busy for about 8 hours, and the
  talking-bots agent trains MLX models on the same machine (see `ml/mlxmem.py`). Don't schedule both
  for the same night.

## 11. v2 Night: Practice Against the Critics (2026-12-21)

**Run it:** `nohup scripts/v2_night.sh 08:00 > /dev/null 2>&1 &`. The same command resumes it after a
crash, a closed terminal or a reboot, and it keeps the first run's end time (`night.json`). Watch
`runs/track_builder_v2/night.log`; stop it with `kill $(cat runs/track_builder_v2/night.pid)`.
**Too loud?** `echo 50 > runs/track_builder_v2/load` halves the CPU and GPU load within seconds, and
`echo 100 > runs/track_builder_v2/load` puts it back. Nothing restarts, there is just less practice.

**Who does what** (M1 Pro, tokens/s in training):

| Model | ANE trainer | GPU (MLX) |
| :--- | ---: | ---: |
| v1 size, 2.2M | 9,500 | 155,000 |
| v2 size, 7.3M | 2,000 | 46,000 |

So the GPU trains (`ml/track_builder_v2.py`), the CPU runs the bots all night
(`scripts/label_riders.ts`), and the ANE serves the result. The weights format is the same, and
`ml/tbnet.py` generates the same chunks token for token as the ANE worker's CPU mode (12 of 12, greedy).

**What was wrong before:**
- *Muddled labels.* About a third of the "impassable" corpus windows were never reached: the bots
  crashed on the 16 segments before them. The new labeler sends the strongest bot first; if it can't
  get to the piece, all four ride the piece alone.
- *One number per window.* The labels now keep each bot's result (demo AI, heuristic, light and full
  planner) and the segment of every crash, so a net can say who a stretch is hard for, and where.
- *Imitation has no reason to listen.* Knowing the difficulty is worth 0.002 nats per segment. So after
  imitating, the builder practices: 16 drafts per lead-in, scored by the critics for "the bots pass it
  and find it as hard as asked", and it moves toward the better ones. A penalty holds it near the
  imitation model.
- *A lead-in it had never seen.* The server's prompt is a start marker, then 16 segments from the middle
  of a track. Training never paired the two; now 30% of its windows do.
- *Drift governor.* For v2 weights its value is fixed for the chunk, as in training (v1 is unchanged).

**Trials before the night** (yesterday's 30-minute model, critics trained on only about 3,300 pieces;
300 raw drafts each, held-out lead-ins, judged by the real bots; "follow" = correlation between asked and
measured difficulty):

| | Pass | On target | Follow | Nearly flat | Length |
| :--- | ---: | ---: | ---: | ---: | ---: |
| before practice | 58.7% | 15.3% | 0.05 | 26% | 468 |
| 3 min, paid for "near the target" | 80.0% | 21.3% | 0.02 | 32% | 443 |
| 4 min, also paid for a smaller miss, flat road penalized | 77.1% | **24.9%** | **0.12** | **13%** | 338 |

The night uses the third reward, with a stronger penalty for short road. A dry run of the whole script
(25x shorter) was killed and resumed midway, and finished.

**Guards against fooling the critics:** three critics, scored by their mean minus half their spread; after
every round the real bots ride thousands of fresh drafts, which retrains the critics; and rounds are
compared by the real bots on held-out lead-ins, never by the critics. A round that is over 25% nearly
flat, averages under 340 units per chunk, or has less than 70% of the pretrained model's variety
(share of three-segment patterns that aren't repeats), can't win.

**Ship rules, set before any result** (`final_seed1.json`: the 150 chunks of §8.1; `final_seed2.json`:
150 others). v2 with the new critic replaces v1 with the old one if, over both sets together:
1. Bridges are at least a third fewer, with the 90% interval below 0.
2. Off target is at least 0.03 lower, with the 90% interval below 0.
3. No more nearly flat chunks than v1, and the average chunk is no shorter than 80% of v1's.
4. At most 5.0 s per chunk, one at a time.
5. The pretrained model's validation loss is under 6.65.

If v2 fails but the new critic alone beats the old one with v1 on rules 1 to 3 (any clear gain on 1 or
2, none lost), the critic ships by itself.

### 11.1 Result (2026-12-22): four rules of five, not shipped

Both 150-chunk sets together (300 paired chunks; differences are against v1 + old critic, with 90%
intervals from resampling chunks):

| | v1 + old critic | v1 + new critic | v2 (round 11) + new critic |
| :--- | ---: | ---: | ---: |
| Bridges | 45 | 48 | **14** |
| Off target (bridges aside) | 0.148 | 0.144 | 0.135 |
| Within 0.15 of the target (of all 300) | 59.7% | 61.3% | **71.0%** |
| Nearly flat | 25.9% | 25.4% | **0%** |
| Average length | 235 | 224 | **415** |
| Drafts ridden per chunk | 44 | 43 | 35 |

| Rule | Result | |
| :--- | :--- | :--- |
| 1. Bridges a third fewer | 69% fewer; share -0.103 (-0.140 to -0.067) | pass |
| 2. Off target 0.03 lower | -0.013 (-0.024 to -0.002) | **fail** |
| 3. Not flatter or shorter | 0% flat, 1.8x the length | pass |
| 4. At most 5.0 s, one at a time | 3.3 s (30 chunks) | pass |
| 5. Validation loss under 6.65 | 6.47 | pass |

The new critic alone changed nothing clearly (bridge share +0.010, -0.003 to 0.023; off target -0.004,
-0.011 to 0.003), so it doesn't ship by itself either.

**What to know before the next run:**
- *Easy road is the gap.* Off target by level, v1 to v2: easy 0.187 to 0.187, medium 0.131 to 0.114, pro
  0.124 to 0.101. When v2 misses an easy target the road is too hard (+0.16 on average).
- *Practice levelled off.* The bots' on-target share of raw drafts went 18% (base), 42% (round 2), 49%
  (round 3), then 47-53% for rounds 4 to 15. Load was halved from round 8 on, but the levelling came first.
- *Pretraining overfits early.* Its best validation loss came 27 of 75 minutes in.
- *Rule 2 may be a poor yardstick.* The server stops at the first draft within 0.15, and chunks where v1
  gave up aren't counted. "Within 0.15, of all chunks" (+0.113, 0.070 to 0.157) avoids both. It was
  picked after seeing the results, so it can't overturn the rule; use it for the next run.

Winner: `runs/track_builder_v2/policy/r11/policy_f16.bin` with `critics/final/road_critic.bin` (local only).

### 11.2 Why v2 shouldn't ship after all: one hill, forever (2026-12-22)

Six long roads per builder, grown as the server does, drawn and measured. v2 lays the same smooth step up,
a plateau, and the step again. Practice paid for "passable and as hard as asked", and that shape always is.
In raw drafts, walls fell from 8.6 per chunk (pretrained) to 0.2-0.5 (every round from 2 on).
The ship rules counted bridges, difficulty and flat road; none looked at more than one chunk at a time.

Each chunk against the 160 segments before it (`sameness`), and the bots' rides (`rideFun`):

| | Sameness | Ride fun | Share of the ride in the air |
| :--- | ---: | ---: | ---: |
| Most-copied real tracks | 0.44 | 0.72 | 74% |
| Markov-style builder | 0.49 | 0.75 | 60% |
| v1 | 0.56 | 0.52 | 41% |
| v2 | 0.77 | 0.48 | 26% |

The order matches what players said on seeing the roads (Markov more fun than v1), but nobody has rated
roads one by one: see §13.

**Is there a secret in tracks that went viral?** Not in their shape, as far as this could see. 48,119 tracks
in the archive are copies of others, so "in how many packs is it" measures what people passed on. Compared
with the other tracks of the same pack and level (19,638 tracks), none of 13 shape measures (height,
roughness, walls, falls, variety of sections, contrast ...) correlates with it by more than 0.05. What
authors and players wrote is of more use: split a track into visible sections ("a descent, then stairs, then a
jump to the finish", WikiGD, *Как рисовать качественные треки*), and don't repeat (complaints about "combs
everywhere" and "40 jumps in a row", seclub.org).

### 11.3 Next: practice for taste and fun too (started 2026-12-22)

Two more critics pay the builder while it practices (`ml/track_builder_v2.py`, `--taste`, `--fun`):

- **Taste:** a net trained alongside, on real pieces the bots passed against the builder's own drafts. Road that it
  takes for real earns more. It keeps learning, so one trick stops paying once it is overused.
- **Fun:** nets that guess `rideFun` (§12) from the shape, trained on rides by the bots.

**Ship rules, set before any result of the taste-and-fun run.** The new model replaces v1 inside the mixed, planned road (§12) if:
1. Raw drafts, bot-judged: at least 75% passable and 40% on target.
2. Raw drafts are varied: entropy over the kinds of section at least 2.0 bits (real track 2.25, v2 1.18), no kind
   over 60%.
3. Served, on at least 24 roads of 8 chunks: none of sameness, ride fun, share within 0.15 of the target, or bridges
   is clearly worse (90% interval) than with v1, and at least one is clearly better.
4. The roads are drawn and looked at, and don't repeat themselves.

### 11.4 Result (2026-12-22): varied at last, but two rules missed

Five rounds ran, 08:37 to 10:49. 900 raw drafts of each round, ridden by the bots:

| Round | Passable | On target | Ride fun | Kinds, bits |
| :--- | ---: | ---: | ---: | ---: |
| day1 | 82.7% | 32.3% | 0.65 | 1.02 |
| day2 | 74.7% | 35.1% | 0.68 | 1.83 |
| day3 | 82.4% | 34.4% | 0.70 | 2.27 |
| **day4** | 80.2% | **37.8%** | 0.69 | 2.22 |
| day5 | 83.1% | 34.4% | 0.65 | 2.31 |

`day4` was best on target and went on to the other rules. Served inside the mixed, planned road, 24 roads of 8 chunks,
same tracks and same road critic (v1's), 90% intervals over roads:

| | With v1 | With day4 | Difference |
| :--- | ---: | ---: | ---: |
| Sameness | 0.437 | 0.442 | +0.005 (-0.011 to 0.020) |
| Ride fun | 0.691 | 0.681 | -0.010 (-0.029 to 0.008) |
| Within 0.15 of target | 85.9% | 84.9% | -1.0 points (-4.7 to 2.6) |
| Bridges | 1.0% | 1.0% | 0 (-1.0 to 1.0) |
| Pieces the model wrote | 16% | 30% | +14 points (7 to 19) |

1. **Raw drafts: failed.** Passable enough, but 37.8% on target, not 40%.
2. **Varied: passed.** 2.22 bits, largest kind 42%. Real track is 2.25, v2 was 1.18.
3. **Served: failed.** Nothing clearly worse, nothing clearly better.
4. **Drawn: passed.** Drops, slots, ramps and rough stretches, no repeating.

By the rules, v1 would keep serving; §11.5 says what happened instead. The taste critic did its job: "one hill, forever" (§11.2) is gone, and the model's pieces win a
place about twice as often. But on target didn't climb over five rounds, and the practice critics believed about
46% where the bots found 34 to 38%. More rounds of the same are not likely to fix that. The served road also
leaves little to gain here, since picking among 16 drafts a round from two authors already hides a weaker author.

### 11.5 Shipped anyway, by the owner's decision (2026-12-22)

The owner liked the new tracks and chose to ship `day4` despite the two missed rules. The results in §11.4 stand: expect
more pieces written by the model (about 30% instead of 16%), and otherwise a road that measures like v1's.

- `server/bots/weights/track_builder.bin` is now `runs/track_builder_fun/policy/day4/policy_f16.bin` (14.5 MB, sha256
  `1e1b63b7...`). The road critic is still v1's, as in the §11.4 test.
- It takes a difficulty to aim for, so the server now sends it one (`takesDifficulty`).
- **Back to v1:** `git show 4f38495:server/bots/weights/track_builder.bin > server/bots/weights/track_builder.bin`, or
  for one run `GD_TRACK_WEIGHTS=<v1 file>`. Restart the server after either.
- **"v1" in the commands of §8 to §9** meant the shipped file. To repeat those numbers, use
  `runs/track_builder_v1/best_f16.bin` (same bytes), as `ml/track_builder_v2.py` and `scripts/v2_night.sh` now do.

## 12. Sections, Memory, and Two Authors (2026-12-22)

What the server does for `ai` on top of the critic (§8.2) and the bots (§8.1):

- **Plan.** Every chunk has a kind of section to be: hills, drop, climb, stairs, pits, bumps or jagged, and a
  place in a story of five (§12.1). `roadTheme` tells what a piece is.
- **Memory.** `sameness` compares a piece with the last 160 segments. Repeats lose points, and a chunk that
  is only a repeat gets one more round of drafts.
- **Two authors.** The model and the Markov-style builder draft in turn (`MixedBuilder`), 8 pieces each per
  round. The choice doesn't know whose a piece is.
- **Livelier rides win.** Among pieces the bots passed near the asked difficulty, the score adds the plan,
  freshness, and `rideFun`: time in the air, changes of speed, flips. Missing the difficulty by more than
  0.15 costs more than all of that can pay.

`markov` is unchanged: with the plan it was not clearly better (48 chunks), and its fit decides more.
`scripts/eval_track_builder.ts` doesn't use any of this, so its reference numbers stay comparable.

**Result**, 96 chunks each (12 roads from 12 built-in tracks, 8 chunks per road; the difference has a 90% interval from
resampling roads):

| | v1 alone (before) | v1 + Markov, planned (now) | Difference |
| :--- | ---: | ---: | :--- |
| Sameness | 0.52 | 0.42 | -0.10 (-0.16 to -0.03) |
| Ride fun | 0.59 | 0.68 | +0.09 (0.05 to 0.14) |
| Within 0.15 of the target, of all chunks | 55% | 75% | +20 points (12 to 29) |
| Flat pieces | 19% | 0% | -19 points (-29 to -10) |
| Bridges | 15% | 9% | -5 points (-12 to +1): not clear |
| Pieces the bots ride per chunk | 5.7 | 4.0 | -1.6 (-2.2 to -1.1) |

About three pieces in four come from real tracks, and about three in four are the kind that was planned. Sameness, fun
and the plan are what the server now selects for, so those rows show that the selection works, not that players agree.
A live server (4 bots, medium) laid chunks in 1.2 to 5.5 s.

(These numbers are from before §12.1, with the kinds in plain shuffled rounds.)

The parts of `rideFun` were picked by hand. Only votes can say whether it means fun (§13).

### 12.1 A Story, and a Landing Strip (2026-12-22)

- **Story** (`plannedSection`): warm-up, build, build, peak, breather, and again with other kinds of section. Each brings its own
  difficulty next to the map's (-0.05, +0.03, +0.09, +0.15, -0.15) in place of the old sine wave. The peak
  prefers tall pieces and counts ride fun double; the breather doesn't count it.
- **Landing strip** (`ROAD_LANDING`, 100 flat units). 8 of the 9 bridges in the table above were at piece 1:
  the strongest bot couldn't get over the *end of the raced track* from a short run-up, so every piece
  failed before it was tried (even flat road did). When that happens, the piece now starts afresh from the strip, for the
  Markov-style road as well. Breathers always start on it: ridden straight off the peak, they
  measured harder than the map (+0.06 instead of -0.15).

Same 12 roads as above (first 8 pieces before, 10 now, so that two peaks and breathers count):

| | Before | Now | Difference (90%) |
| :--- | ---: | ---: | :--- |
| Bridges | 9 of 96 | 0 of 120 | -9 points (-13 to -6) |
| Within 0.15 of the target, of all chunks | 75% | 85% | +10 points (3 to 17) |
| Ride fun | 0.68 | 0.69 | not clear (-0.02 to 0.05) |
| Sameness | 0.42 | 0.45 | not clear (0.00 to 0.07); watch it |

| | Warm-up | Build | Peak | Breather |
| :--- | ---: | ---: | ---: | ---: |
| Difficulty next to the map's | +0.01 | +0.06 | +0.17 | -0.18 |
| Ride fun | 0.68 | 0.72 | 0.73 | 0.62 |

**Tried and left out: testing pieces at the speed riders arrive with.** The strongest bot rode 43 pieces from 16 and
from 96 segments back. Of 19 that were clean from 16, it crashed on 2 from 96. But the ride takes three times as long, and in
a third of the rides the bot never got as far as the piece. Not worth the risk of the road falling behind.

### 12.2 Bots Doubt the Unbuilt Road Too (2026-12-22)

The road is drawn flying into place ahead of the front rider: settled for 95 units, in the air for the next 210.
That is only a drawing. The server's road is finished and the bots read it straight from the level, so a person
in front slowed down and a bot in front didn't.

`TrailCaution.ts` gives bots the same doubt. A bot at the front lets go of the throttle above 30 units per
second, except with the rear wheel off the ground, on climbs, and before steps and gaps, where it needs the speed. The doubt fades with
distance behind the front, and 305 units back the bot rides as ever, so the pack closes up. It applies to every
On a road that goes on past the finish, only past the finish flag, and not to the panel that judges pieces.

Riding in front all the way, on 12 generated roads, 20 seconds each, with the 3D perspective on as the server runs
(it lifts the ride line 8 units above the drawn one, so measure with it on):

| Bots | Speed before | Speed now | Crashes per 1000 units before | now |
| :--- | ---: | ---: | ---: | ---: |
| Neural (4 skills, 2 seeds) | 69 | 46 | 0.44 | 0.31 |
| Classic (4 skills, 1 seed) | 64 | 43 | 1.86 | 0.52 |

The weakest classic bots (skill under 0.2, the menu's demo AI) steer inside the physics step and are not held back.

### 12.3 Classic Bots Think They Always Fly (2026-12-22): measured, not changed

With the 3D perspective on, as the server runs, bikes ride 8 units above the drawn line. `HeuristicController`
doesn't know that, so it always steers as if in the air. The judge panel rides with the perspective off, so road
difficulty and training labels are not affected.

Correcting the height makes mid-level bots worse. On 30 tracks not used for tuning, 2 seeds, 40 seconds each,
corrected against today (95% intervals over tracks):

| Skill | Best progress, points | Finishes | Crash rate |
| :--- | ---: | ---: | ---: |
| 0.45 (heuristic) | -2 (-10 to 6) | -2% (-35 to 60) | +40% (-16 to 101) |
| 0.75 (light planner) | +1 (-3 to 5) | +14% (-4 to 43) | -6% (-31 to 28) |
| 1.0 (full planner) | -2 (-7 to 3) | +1% (-8 to 10) | +2% (-29 to 46) |

On the first 30 tracks the heuristic's crash rate rose 57%. On the AI road, with caution on, crashes went up for
every skill. Corrected height with other on-ground rules and working caps looked better on the tracks it was
tuned on and didn't hold up on the others. Retune those rules first, and for racing bots only: the judge panel
uses the same controller.

### 12.4 Top Speeds That Work (2026-12-22)

A second fault, now fixed for racing bots: `speedCap` (40 to 75) is compared with a velocity about 0.35 times
the real speed, so it never acted, and heuristic bots of skill 0.2 to 0.65 rode alike apart from rare mistakes.
`BotDriver` now gives them `topSpeedFor(skill)`, the same 40 to 75 in real units (per second of game time), and
`TrailCaution` lets go of the throttle above it, except with the rear wheel off the ground or a gap ahead.
Excusing climbs and steps too, as caution does, left the top speed with hardly any effect.

Six bots racing for 60 seconds on 60 tracks, best time against the race winner's (median):

| Skill | Before | Now | Tracks finished before | now |
| :--- | ---: | ---: | ---: | ---: |
| 0.1 (demo AI, not limited) | 1.37 | 1.35 | 27 | 27 |
| 0.25 | 1.00 | 1.17 | 29 | 32 |
| 0.35 | 1.00 | 1.13 | 31 | 30 |
| 0.45 | 1.00 | 1.06 | 28 | 26 |
| 0.6 | 1.01 | 1.01 | 25 | 21 |
| 0.75 (light planner, not limited) | 1.07 | 1.00 | 35 | 33 |

- A bot that copies a human loses its limit as its trust grows (`Mimic.peakWeight`). Limiting it to the human's
  speed, or by its trust at each spot, kept bots from ever clearing the jump on Downhill.
- Some tracks need speed: on Downhill, bots of 0.35 and 0.55 get stuck at about half way until a human shows them.
- Finishing is still not ordered by skill among these four: riding slower also crashes no more often.
- The controller's own check is left as it was. The judge panel uses that controller, and its difficulty scale
  and the training labels depend on it. `bots:ladder` builds bots without `BotDriver`, so it shows no top speeds.

## 13. Todos

- [ ] **Votes on the road (approve / disapprove).** Players say whether they like the stretch they are on;
  that is the only direct measure of fun, and it replaces the guess in `rideFun`. **Support needed first: an
  approval/disapproval emitter**, end to end:
  - client: a control (key and touch button) that emits "like" or "dislike" for the road under the rider;
  - protocol: a C2S message with `mapSeq`, the road segment index and the vote, validated and rate-limited,
    one vote per player and chunk (the last one counts);
  - server: turn the segment into its chunk and store the vote with what is needed to learn from it: lead,
    piece, asked and measured difficulty, planned and actual section, `sameness`, the bots' rides, and
    which builder made it (`MixedBuilder` doesn't report that yet);
  - then: compare votes with `rideFun` and `sameness`, and train a taste critic on them.
- [ ] **Color the road per skill** (low, mid, pro): the v2 critics predict each bot's crashes per segment
  (§11); the server still sends one difficulty per chunk.
- [ ] **Easy road is too hard** (§11.1).
- [ ] **Retune the classic bots' on-ground riding**, then correct their ride height (§12.3).

### 13.1 Beyond the Track Builder: True Physics, and Every Track Ever

Noted 2026-12-22, not started. Do them in this order: a finish only proves a track beatable if the physics
is the real one.

- [ ] **Physics fidelity bench.** Ride the same inputs through the original game's own code and through ours,
  and compare every step. Today `npm run golden` compares our engine only with its own earlier output, so it
  catches changes, not mistakes the port was born with.
  - **Reference:** the original JAR's physics classes, called directly from a small Java harness with the phone
    APIs stubbed out. Candidate: `377__377_GDTR.jar` (dinedi.ru). It has the stock `levels.mrg`, and every class
    except `m` is byte-identical to the ones in a separate Russian translation (`429__429_GravityDefied_o.jar`)
    and dated 2005-01-31. Confirm that `m` is only menus. JARs stay out of the repo (`archive/INVENTORY.md`);
    the bench takes a path. `55325_GDTR_source.rar` (decompiled Java) helps map the obfuscated names.
  - **Inputs:** the golden scripts, plus runs that get far: the human runs (`scripts/human_runs.mjs`) and the
    planner's demos (`scripts/planner_demos.mjs`). Random input mostly crashes early.
  - **Compare:** position, angle and velocity of every bike part, and the return code, at every step; all 4
    leagues, 3D perspective on and off (it shifts collision). Report the first step that differs.
  - **Known difference:** where the original would loop forever on a bike stuck in the ground, ours counts a
    crash (`GamePhysics.ts`, the zero sub-step case).
  - **If it finds a mismatch,** report it before fixing anything: a physics change also touches the C++ copy,
    the golden files, the trained bots and saved runs.
- [ ] **The mega-run: can every track ever made be beaten?** Every track being beatable was always a big selling
  point of the game. Send tough-as-nails, superhuman neural bots at every track in the archive, and the less
  experienced ones too, and write down who gets to the flag.
  - **Tracks:** all 1,557 playable packs, about 110,700 tracks, roughly 61,000 after removing duplicates. List
    them from the packs, not from `corpus.bin`, which drops short tracks and splits others at big jumps. Where a
    pack has a repaired copy, the original and the repaired track are separate results.
  - **Riders:** Rookie, Club, Pro, Apex and the classic planner. The weaker tiers show how hard a track is and
    give par times; the strongest decide whether it can be done.
  - **The superhuman bot doesn't exist yet.** Apex finishes 214 of 240 campaign cells (a cell is one track in one
    league), while human runs cover 119 of the original game's 120. It has trained on only the 60 campaign tracks
    and some procedural ones. Train it on archive tracks, with some held out. Imitating the planner or human
    records made it worse (`docs/neural-bots-handoff.md` §3.4-3.5).
  - **Funnel:** one attempt per cell for everyone, then retries for what is left, then a long offline search per
    track (planner, restarts from the furthest point reached). That search needn't run in real time.
  - **Proof:** save the inputs of every finish. A track counts as beaten when they replay to the flag in our
    engine, and as beaten for real when they also do in the original's (the bench above).
  - **Wording:** a track no bot finished is "not beaten yet". "Impossible" needs a reason in the track itself,
    such as a finish flag past the end of the road.
  - **Cost:** `npm run bots:eval` does 960 rides in about 2 minutes, so one attempt by 4 tiers in 4 leagues on
    61,000 tracks is about 34 hours, before the planner, retries, search and training. Time a pilot of 1,000
    tracks first. Make it resumable, like `scripts/label_track_difficulty.ts`.
  - **Then:** put the results in the Cartridge Museum: beaten or not, by whom, par times, the winning run to
    watch, and a hall of tracks nobody has beaten yet.
