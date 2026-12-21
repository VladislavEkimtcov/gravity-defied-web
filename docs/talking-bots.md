# Talking bots

**Updated:** 2026-12-20

Bots in a multiplayer lobby chat like the kids who played Gravity Defied on their phones around
2006–2010: short, reactive, competitive, each with their own voice. Russian by default, English
optional (host menu **Bots talk**: Off / English / Russian; **Bot swearing**: Off / On, default
Off; dedicated server `--talk ru|en|off --swear`).

## How it works

| Part | File | Job |
| :--- | :--- | :--- |
| Kids | `server/bots/chat/kids.json` | 24 Russian + 12 English profiles: persona mix, talkativeness, riding match, profile card, typing habits. A talking bot is `Bot <handle>`. |
| Director | `server/bots/chat/ChatDirector.ts` | **When and who.** Silent without humans; ~3 bot lines a minute (more while humans chat); per-kid cooldowns; per-event odds; mentions answered; bot-to-bot exchanges stop after 2 replies; typing delays. |
| Governor | `server/bots/chat/Governor.ts` | **How expensive.** Model with full / lite / min prompt, canned lines, or mute, from the bots' tick time, event-loop lag and ms per token. Steps down at once, up one tier per 20 s of calm. |
| Line bank | `server/bots/chat/lines.json` (`ml/build_linebank.py`) | Canned lines per reaction kind: what kids say without the model. |
| Model | `ml/chat_worker.py` + `server/bots/chat/ModelClient.ts` | **What.** Qwen2.5-0.5B + LoRA + persona vectors on the GPU (MLX), low CPU priority. |
| Filter | `server/bots/chat/filter.ts` + `profanity.json` | Swearing per the host setting, slurs never, each kid's typing habits. |

Events come from `Match.onChatter` (crashes, finishes with lead changes and records, finished
stunt combos, stunt of the minute, results, joins and leaves) and human chat.

**Hardware check.** The model runs only on Apple silicon with 8 GB+ RAM, with `ml/.venv` and a
trained run (`GD_CHAT_MODEL=<run dir>`, default `ml/runs/chat`; `GD_CHAT_MODEL=off` disables).
A warm-up generation must beat 220 ms/token. Otherwise, or if the worker stalls or exits, the
kids use canned lines.

**Measured (M1 Pro, 7 neural bots, smoke model):** 15–17 ms/token (the full tier allows 60). The
model generating nonstop (118 lines in 30 s) left bot ticks at 2.6 ms mean / 3.0 ms p95 / 9.7 ms
max, vs 3.8–4.9 / 6.7–8.1 / 11.8–16.1 ms with the bots alone: chat on the GPU doesn't slow the
driving on the Neural Engine.

## Training data

1. `ml/gen_brief.py` wrote 20 self-contained briefs (`ml/brief/batch_NN.md`): instructions, kid
   cards, real forum lines for voice, 60 race-lobby situations each. Paste them into strong chat
   models; save answers under `ml/gen_out/<model>/` (see `ml/brief/README.md`).
2. `ml/import_gen.py` → `ml/data/teacher.jsonl` (validated, with drop reasons).
3. `ml/build_sft.py` → teacher lines + hand-written reactions in generated situations + capped
   forum voice lines; prompt sizes full / lite / min, swearing flag, persona mix.
4. `ml/train.py --name v2` (about 8 s per step on the M1 Pro GPU: an overnight run), then
   `ln -s v2 ml/runs/chat`. Rebuild the line bank too: `ml/build_linebank.py` adds teacher lines.

## Next

- Run the briefs, train v2, judge it: does the line fit the event, can kids be told apart, does it
  stay in the lobby language, length, repetition. Then ship it as `ml/runs/chat`.
- Shorter sequences or a quantized base for faster training and inference.
- `ml/export_coreml.py` (uncommitted, untested) is the route to the Neural Engine. The GPU
  measurement above means it isn't needed for now.
