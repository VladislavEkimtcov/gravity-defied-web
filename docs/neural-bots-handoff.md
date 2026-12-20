# Gravity Defied neural bots: vision policy on the Apple Neural Engine

**Updated:** 2026-12-19 · **Hardware:** Apple M1 Pro (10 CPU cores, 16-core ANE, `h13g`) · **ANE library:** `paoloanzn/ane-native` v0.2.0

The neural bots ride by **looking at the track**. Each physics tick the bot's surroundings are drawn into a small
image, and a convolutional network on the Neural Engine picks one of 9 throttle × lean actions. The shipped weights
(`server/bots/weights/neural_bots_vision.bin`, 2.0 MB, 4 skill tiers) came from a 12-hour PPO run and finish
**211 of 240** track × league cells (both career packs, all four bikes) from a standing start in one attempt. On the
repo's bot ladder the top tier finishes every track, including Dantes Peak, which the classic physics planner never
finishes.

## 1. Results

### 1.1 One attempt per track, live stack (`npm run bots:eval`)

TypeScript physics, `NeuralPolicy`, and the ANE worker drawing images and running the fp16 net, with batched
inference as in a real match. 60 tracks (`levels.mrg` + `alt-career.mrg`) × 4 leagues; a cell counts if the bot
finishes within 2 simulated minutes on its first attempt.

| Skill | Tier (checkpoint) | Finished /240 | 100cc | 175cc | 220cc | 325cc | Mean finish time |
| ---: | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.10 | Rookie (10 min) | 138 | 36 | 28 | 33 | 41 | 16.8 s |
| 0.40 | Club (30 min) | 162 | 42 | 37 | 41 | 42 | 16.7 s |
| 0.70 | Pro (flavor run, 48 min), speed / safe / stunt / human | 199 / 204 / 201 / 195 | | | | | 16.6–16.9 s |
| 1.00 | Apex (flavor run, 10 h 40 min), speed | **214** | 53 | 50 | 55 | 56 | 16.5 s |
| 1.00 | Apex, safe | 212 | 49 | 49 | 56 | 58 | 16.9 s |
| 1.00 | Apex, stunt | 212 | 48 | 52 | 54 | 58 | 16.7 s |
| 1.00 | Apex, human | 210 | 51 | 54 | 51 | 54 | 16.9 s |

Rookie and Club are the plain tiers of the first vision run; Pro and Apex come from the flavor run (§3.5) and are
evaluated per flavor (`--flavor`). Before the flavor run Pro scored 180 and Apex 211 (17.4 s mean finish). The trainer's
own fp32/C++ evaluation gives the same counts as the live path, flavor by flavor.

### 1.2 Bot ladder, 220cc (`npm run bots:ladder -- --neural`, against the classic bots)

| Track | Neural s=1.00 (finishes/runs, best) | Classic s=1.00 (planner) |
| :--- | :--- | :--- |
| original E2 Slope | 7/8, 0:18.44 | 6/8, 0:17.81 |
| original M2 Downhill | **0/15 (best 62%)** | 4/13, 0:13.19 |
| original P2 Dantes Peak | **5/6, 0:28.22** | 0/10 (best 42%) |
| alt E2 Notch Intro | 13/14, 0:08.75 | 10/15, 0:08.44 |
| alt M2 Switchback | 10/11, 0:11.93 | 10/11, 0:11.76 |
| alt P2 Needle Crest | 9/9, 0:14.82 | 6/9, 0:15.63 |

| Check | Neural | Classic |
| :--- | :--- | :--- |
| Median best progress non-decreasing with skill | PASS | PASS |
| s=1 tracks finished vs `verify_career` heuristic | 5 vs 4 | 5 vs 4 |
| 7 bots via `BotDriver`, mean / p95 / max ms per 30 ms tick | **2.16 / 2.76 / 6.88** | 2.45 / 7.41 / 46.1 |

Ladder bots ride the default speed personality. **Known hole:** the speed head never finishes M2 Downhill at 220cc
(0/15; every late flavor checkpoint fails it, while the safe, stunt and human heads finish it). The plain Apex it
replaced finished it 7/8. Overall the speed head finishes more (214 vs 211 of 240) and faster.

### 1.3 Training curve (12 h, `runs/vision/evals.jsonl`)

Greedy campaign finishes /240 (Easy/Medium/Pro of 80 each): 10 min 151 (66/46/39) · 1 h 162 · 3 h 187 (73/62/52) ·
6 h 184–202 · 9 h 202–208 · **11 h 25 min 211 (75/71/65)** · 12 h 208. The previous feature-based (V3) policy plateaued
at 179–188 (Medium about 62, Pro about 47) within its first 80 minutes. The vision run also had the Medium/Pro-focused
sampling and frontier restarts (§2.3), which the V3 run never got, so the gain is image input plus curriculum together;
the two weren't separated.

Still failing for Apex: 29 cells, nearly all original-pack Medium/Pro at particular leagues (P5, P8, P9, M6...). The
classic planner finishes 9 of them (`orig M3@325, M5@220, M6@100, M6@220, P6@220, P8@325, P9@220, alt M1@175, P4@220`),
which is what the planner-demonstration fine-tune (§3.4) targets.

## 2. How it works

### 2.1 What the bot sees

`native/gd_vision.hpp` (`render_view`) draws a **4 × 32 × 64** image, 3 world units per pixel, camera on the chassis,
world-aligned (gravity is down), 40 units behind to 152 ahead and ±48 vertically:

- **ch0 terrain:** the fraction of each pixel below the contact surface. The surface is the track polyline lifted 13.5
  units, because the physics contacts parts shifted down 8 units with a ~6–8 unit radius; with the lift, the drawn
  wheels touch the ground exactly when the physics wheels do.
- **ch1–3 the bike** (wheels, frame, rider, head as soft discs and segments) at ticks t, t−4 and t−8, all in the
  current camera frame, so speed and rotation are visible.

Alongside the image goes a 72-float body-sense vector: a 4-tick stack of pitch, velocities, wheel spin, suspension and
clearance; the previous action; and league one-hot, distance to finish, progress, rider head height and head clearance.
Terrain comes only from the image.

The server never renders. `ObsTracker.extractV4` (`server/bots/obs.ts`) produces a 112-float **wire** (track slot, the
72-float vector, camera position, 6 part positions at the three lags), and the ANE worker draws the image with the same
C++ code the trainer uses. `BikeSim::extract_wire` produces the identical wire in C++.

### 2.2 Network

Three non-overlapping ("patchify") convolutions: 4×4/4 → 32 ch, 2×2/2 → 64, 2×2/2 → 64. Then flatten
(64 × 2 × 4) ++ vector → 256 → 256 → 9 logits + value, with LeakyReLU 0.1 throughout; 245k parameters. Non-overlapping
kernels keep CPU backprop cheap: an overlapping 4×4/2 stack was about 6× slower per sample. On the ANE the net is a
handwritten MIL program with the weights baked in as constants (`vision::AneNet`). It compiles in about 25 ms, so the
trainer simply recompiles it after every update; ane-native rejected convolutions whose weights are runtime inputs.

### 2.3 Trainer (`native/vision_trainer.cpp`)

- **Rollouts:** 2048 C++ `BikeSim` envs on 8 threads, double-buffered against ANE inference (512 images in about 1.3 ms).
- **Updates:** PPO (clip 0.2, GAE γ 0.995 λ 0.95, 2 epochs, minibatch 4096, KL early stop 0.03), with backprop in fp32
  on Accelerate. Transitions store only the 112-float wire, and images are re-rendered for each minibatch (about 60 MB
  instead of 2 GB). About 18k env steps/s, 0.84 billion steps in 12 h.
- **Tasks:** all 60 campaign tracks × 4 leagues, plus 8% procedural tracks. Pairs are sampled by league weight ×
  level weight (Easy 0.35, Medium 1.5, Pro 2.5) × (0.08 + failure rate), so training goes where the bot fails.
- **Starts:**
  - Live-identical start: 30 zero-input settle ticks with the observation tracker running, as `NeuralPolicy` does.
  - Go-Explore snapshot: a state the policy reached and then survived 64+ ticks past. Failing pairs restart from
    snapshots more often (up to 80%), and 60% of those come from the three furthest progress buckets, i.e. just before
    where the bot crashes.
- **Reward:** 0.01 per world unit of progress − 0.001 per tick; +3 for finishing; −(1 + 2 × progress) for crashing
  (a crash costs the whole run live); −1 for 8 s without progress.
- **Evaluation:** every 10 minutes, greedy on the ANE from the start line on all 240 cells plus 8 held-out procedural
  tracks. Checkpoints go to `runs/<dir>/ckpt_*.bin` and `best.bin`; `state.bin` lets `--mins N` (total minutes)
  resume after an interruption.
- **Self-test at startup:** ANE vs CPU forward agree (max error 1e-4), and backward passes a finite-difference check.

### 2.4 Live serving

- `AneInferenceClient` reads the file header (`ANEV` → 112-float wire; `ANE2` → 448/456-float V2/V3 features). It
  registers each map's polyline with the worker once (`trackSlot`, up to 64 slots).
- `BotDriver` steps all bots in lockstep (`RiderSim.tickSteps` is a generator). Every neural bot queues its wire in
  `NeuralBatcher`, and one mixed-tier round trip per physics substep answers them all: 2 per tick, instead of
  2 × N synchronous calls before.
- The worker salts each compiled program's name, so same-shape sessions (several tiers, or two server processes)
  don't collide on ane-native's model-directory key.
- Tiers are checkpoints from one run (weaker = earlier). `neuralConfigForSkill` adds the existing per-tier sampling
  temperature, reaction delay and mistakes on top.

## 3. Operating it

### 3.1 Commands

```sh
npm run ane:build                         # worker only; node scripts/ane_build.mjs --all builds the trainers too
cmake --build native/build -j             # everything (vision_trainer, ane_trainer_cpp, ane_bot_worker, harness)
native/build/vision_trainer --mins 720 --out runs/vision            # train (resumes from runs/vision/state.bin)
native/build/vision_trainer --eval runs/vision/best.bin             # per-track table, greedy, on the ANE
native/build/vision_trainer --build-tiers server/bots/weights/neural_bots_vision.bin \
    runs/vision/ckpt_00086.bin runs/vision/ckpt_00263.bin runs/vision/ckpt_01634.bin runs/vision/ckpt_06122.bin
npm run bots:eval                         # live-stack eval, 4 skills x 240 cells (~2 min)
npm run bots:ladder -- --neural           # ladder + 7-bot CPU check
GD_NEURAL_WEIGHTS=path/to/file.bin ...    # any server/test/script uses another weights file
node scripts/planner_demos.mjs --out runs/demos/planner.bin --shard 0/3   # planner demonstrations (§3.4)
```

Run long training under `caffeinate -is` (the lid must stay open or the Mac must be on power with an external display).
Don't rebuild a trainer binary in place while it runs (macOS kills a process whose signed binary changes): copy it
into the run directory first, as the runs above did.

### 3.2 Weights files (`server/bots/weights/`)

| File | Format | Used when |
| :--- | :--- | :--- |
| `neural_bots_vision.bin` | `ANEV` fp16, mixed: Rookie and Club plain (245k params, 112-float wire), Pro and Apex with flavor heads (124-float wire) | default (preferred) |
| `neural_bots_v3.bin` | `ANE2` V3 features (not shipped; `native/ane_trainer_cpp.cpp` trains it) | if present and no vision file |
| `neural_bots_v2.bin`, `neural_bots.bin`, `world_model.bin` | earlier experiments, still loadable | fallback only |

### 3.3 Tests

- `server/bots/Neural.test.ts`: C++ vs TS parity of the V3 observations and the V4 vision wire (5 tracks/leagues, 900
  ticks each, fp16 tolerance); mixed-tier vs per-tier inference; batched vs unbatched bots riding identically; and
  BotDriver + HostedServer end to end.
- A wider parity sweep over all 240 cells (1500 ticks each) matched to fp16 rounding (4.9e-4).
- `npm run golden` (20/20) checks the JS engine itself.

### 3.4 Planner demonstrations

The classic planner is a deterministic physics search. `scripts/planner_demos.mjs` records its finishing runs (action
per tick). On Medium/Pro it finished 118 of 160 cells, 211 runs (`runs/demos/`). Because the C++ physics is bit-exact,
`vision_trainer --demos file ...` replays every run (all 211 replayed to the finish, 0 rejected) and uses them two ways:

- 35% of a demo pair's snapshot restarts start from states along the planner's run;
- an imitation (cross-entropy) loss on the planner's actions, with an extra 512 samples per minibatch, weighted
  `--bc` annealed to `--bc-final`.

**Status: not working yet; the shipped weights don't use demos.** Fine-tuning the 211/240 checkpoint with demos made it worse:

| Fine-tune from the best checkpoint | Eval after ~10 min |
| :--- | ---: |
| resume, imitation weight ≈ 0.7, demo restarts | 63/240 |
| fresh optimizer, lr 5e-5, imitation weight 0.05, demo restarts | 132/240 |
| control: same, **no demos** | 199–203/240 (normal eval noise) |

The policy already agrees with the planner on about 70% of demo states, and per-update KL stayed tiny (7e-4), so the
likeliest cause is the restarts from planner states: aggressive, often mid-air states the policy can't recover from,
which also fill the PPO batch. That is not yet confirmed. Next experiment: imitation loss only (`--demo-spawn 0`), and
only on the pairs the policy fails.

## 3.5 Flavor bots and style finding (training)

One network, grown from the Apex without changing its behaviour (`vision::grow`: new inputs and units start with zero
outgoing weights, new heads are copies), with:

- **Four flavor heads**, blended by a per-bot personality that is also an input: **speed** (per-tick time cost, record
  bonus), **safe** (crash penalty grows with progress), **stunt** (points from wheelies, stoppies, air and flips, scored by
  `StuntDetector`, a C++ mirror of `src/mp/StuntTracker.ts`), and **human**, which chases the best verified human time on
  each track and league.
- **Style codes**: an 8-way code input. A small discriminator learns to recognise the code from how the bike moves
  (body features of two frames, never the action), and a recognisable style earns a small reward (DIAYN-style), so
  distinct riding styles emerge without being defined.
- **EMA weights** (decay 0.99 per iteration) for evaluation and checkpoints; each flavor is evaluated separately.
- **Training:** `native/build/vision_trainer --flavors --grow-from runs/vision/ckpt_06122.bin --arch 32,64,64,384,384
  --human runs/human/human_runs.bin --style-alpha 0.002 --style-kick 0.1 --bc 0 ...` (run in `runs/flavors2`).

**Human runs.** `scripts/human_runs.mjs` downloads published runs that carry per-tick inputs from Gravity Defied Online
(gravity.atmel-tech.com, a sibling MIT project); 536 runs, 119 of the 120 original track/league cells. Their physics is
bit-compatible with ours: every run replays in C++ to its recorded positions (within 0.05 units) and finishes on the
same tick. The records are far faster than our bots (Intro in 4.0 s), so they now set the **target time** for the
speed and human flavors.

**Lessons from the first attempts (keep them):**

| Attempt | What happened |
| :--- | :--- |
| Imitating the planner (all pairs, or only the 9 it alone finishes) | Eval fell from 211 to 63–159 within 10 minutes |
| Imitating human records on the human head | Human flavor fell from 211 to 0–56; the records' fast lines need exact timing the bot can't reproduce |
| Style discriminator that saw the actions, style reward 0.01 | Styles became 94% recognisable by pressing different buttons, and every flavor's style-0 eval fell to 0–95 |
| Fixed: state-only discriminator, reward 0.002, kick 0.1, no imitation, human head reset from the speed head | All flavors stable at about 192–205 |

**Live:** bots get flavors by name (Rusty safe, Sprocket human, Throttle speed, **Wheelie the stuntman with a rainbow
ghost**, Nitro show-off, Flux random, Apex speed + human), a random style code, and race awareness. Stunt-minded bots
report their stunts to the match like players do. A weights file may mix plain tiers (Rookie, Club from the first
vision run) with flavor tiers. A bot keeps its skill tier: on a plain tier its flavor is ignored (moving flavored bots
up to a flavor tier made Rookies ride at Pro level, 193/240).

**Results of the 12 h run** (`runs/flavors2`, 720 min). Final flavor evaluations 214 / 214 / 217 / 206 (speed / safe /
stunt / human); late checkpoints are all within noise of each other (sum over flavors 843–853). Shipped Apex is
`ckpt_05826` (10 h 40 min): every flavor at least 210, chosen by that criterion rather than by the ladder. Pro is
`ckpt_00388` (48 min). What did **not** work:

- **Style finding failed.** The discriminator stayed at 13–14% accuracy for the whole run (chance is 12.5%): the 8
  style codes ride the same. A next attempt needs a stronger signal than reward 0.002, or a style input that changes
  something the network can't ignore.
- **The flavors barely differ.** Measured live, every flavor scores 94–101 stunt points per run, the stunt head 101;
  finish times differ by under half a second. The trainer only counts stunts for the stunt flavor, which hid this
  (its logs print 0 for the others). The flavor heads mainly add capacity; personality comes from the names, the
  rainbow ghost and the stunt reporting.

**Stunt scoring fixes in `StuntTracker`** (it also scores human players): wheel contact was a stub that never detected
anything, and a "flip" was counted every radian (it assumed 65536 units per turn; `MathF16.atan2F16` uses
2π × 65536). The C++ mirror and the TS tracker agree on 177 of 180 random-riding cells (total points within 0.4%).

## 4. Review of the original handoff (2026-12-17)

What the original plan got wrong or missed, and what changed:

1. **League blind spot.** Multiplayer hosts pick 100cc–325cc (the host menu defaults to 100cc), but the V2
   observation had no league input and the trainer only used league = level + 1. Now every pair trains in all four
   leagues, and league is part of the vector.
2. **No check that training and live bots see the same thing.** Nothing compared the C++ observations to the TS ones.
   Now there are parity tests (§3.3), and they pass across all tracks and leagues.
3. **Training start ≠ live start.** The trainer settled 25 ticks without observing, while live settles 30 ticks with
   the observation tracker running. Now they're identical.
4. **Reward.** The speed bonus (up to 0.18 per tick) outweighed finishing; Go-Explore snapshots reset the previous
   action; 94% of rollout data was discarded per epoch (as the original noted). The trainer was rewritten (V3,
   `native/ane_trainer_cpp.cpp`) and then the vision trainer.
5. **Hand-made terrain features.** On the corrected V3 trainer the feature policy plateaued at about 185/240 within an
   hour. The image policy, trained with the Medium/Pro focus added, reached 211.
6. **Serving.** One synchronous IPC round trip per bot per physics step: 18 ms mean / 50 ms p95 per tick at 7 bots.
   Now there's one batched round trip per substep: 1.9 / 2.3 ms.
7. **Same-architecture tiers couldn't load** (ane-native model-key collision). Fixed with a per-session salt.
8. The original 12-hour schedule (per-tier stages, world model, tier-by-tier distillation) was replaced by one policy
   plus checkpoint tiers, which gives a monotonic ladder (138 < 162 < 180 < 211) without extra training.

## 5. Next steps

- Make planner demonstrations help (§3.4): try imitation without demo restarts, restricted to failing pairs, and ship
  only if Apex beats 211/240 or picks up the 9 planner-solvable cells.
- Speed: the speed head fails M2 Downhill at 220cc (§1.2); racing bots lean toward that head when trailing. A short
  fine-tune weighted to that cell, or capping the urgency shift, would cover it.
- Flavors: make them differ, e.g. larger stunt reward for the stunt head, a stunt-points eval for every flavor, and a
  stronger style signal.
- Tiers: Rookie is still strong (138/240). If players find it too hard, raise its temperature or pick an even
  earlier checkpoint.
- `scripts/train_neural_bots.mjs` / `train_neural_campaign.mjs` and the worker's `--train` mode train the old 64-dim
  V1 policy and are superseded by `vision_trainer`.
