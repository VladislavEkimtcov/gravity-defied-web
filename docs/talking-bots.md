# Talking bots

**Updated:** 2026-12-22

Bots in a multiplayer lobby chat like the kids who played Gravity Defied on their phones around
2006–2010: short, reactive, competitive, each with their own voice. Russian by default, English
optional (host menu **Bots talk**: Off / English / Russian; **Bot swearing**: Off / On, default
Off; dedicated server `--talk ru|en|off --swear`).

## How it works

| Part | File | Job |
| :--- | :--- | :--- |
| Kids | `server/bots/chat/kids.json` | 24 Russian + 12 English profiles: persona mix, talkativeness, riding match, profile card, typing habits. A talking bot is `Bot <handle>`. |
| Director | `server/bots/chat/ChatDirector.ts` | **When and who.** Silent without humans; ~3 bot lines a minute (more while humans chat); per-kid cooldowns; per-event odds; humans answered (below); bot-to-bot exchanges stop after 2 replies; typing delays. |
| Governor | `server/bots/chat/Governor.ts` | **How expensive.** Model with full / lite / min prompt, canned lines, or mute, from the bots' tick time, event-loop lag and ms per token. Steps down at once, up one tier per 20 s of calm. |
| Line bank | `server/bots/chat/lines.json` (`ml/build_linebank.py`) | Canned lines per reaction kind: what kids say without the model. |
| Model | `ml/chat_worker.py` + `server/bots/chat/ModelClient.ts` | **What.** Qwen2.5-0.5B + LoRA + persona vectors on the GPU (MLX), low CPU priority. |
| Filter | `server/bots/chat/filter.ts` + `profanity.json` | Swearing per the host setting, slurs never, each kid's typing habits. |

Events come from `Match.onChatter` (crashes, finishes with lead changes and records, finished
stunt combos, stunt of the minute, results, joins and leaves) and human chat.

**Answering humans.** A human's line gets an answer outside the budget and cooldowns, and other bot
talk waits meanwhile. Who answers: the kid it names (handle or `call` names in `kids.json`, so
"Колян" finds `Kolyan_K750`), else usually the kid already talking with that human, else anyone. With
several humans, unaddressed lines get an answer 60% of the time and lines naming another human 10%.
Lines sent while an answer is being typed are answered next (the latest one, within 12 s). The
prompt holds only that conversation (last 3 lines) and no race events; the map and standings are
added only when the line is about the race (`ABOUT_RACE`). The worker ranks the candidates by fluency
plus relevance (4 candidates on the full tier, 2 on lite, 1 on min, whatever the prompt size): how much likelier the reply is with the human's line than with it blanked out. If
nothing usable comes out, or there is no model, the kid says a neutral canned line ("хз", "dunno").

Measured live on 2026-12-22 (7 bots, a line every 7 s): 9 of 9 lines answered in Russian and in
English, 1.2–4.5 s after the line. Before: 6 of 11 and 5 of 11 (a line every 14 s), 5–7 s.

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
   cards, real forum lines for voice, 60 race-lobby situations each. Two chatbots answered all of
   them; their raw answers are in `ml/gen_out/bot1`, `ml/gen_out/bot2` (see `ml/brief/README.md`).
2. `ml/import_gen.py` → `ml/data/teacher.jsonl`: 4742 lines kept, 3 dropped.
3. `ml/build_sft.py` → teacher lines + hand-written reactions in generated situations + forum
   voice lines (10% since v3; v2 had ~24%); prompt sizes full / lite / min, swearing flag, persona mix.
4. `ml/train.py --name vN` (about 8 s per step on the M1 Pro GPU, lr 5e-5 with gradient clipping;
   2e-4 diverged). The best checkpoint by validation loss is kept. Then `ln -sfn vN ml/runs/chat`
   (local: `ml/runs` is not in git). `ml/build_linebank.py` rebuilds the canned lines from the
   teacher lines.
5. `ml/eval_chat.py --run ml/runs/vN` scores the held-out situations and voices the same
   situations with contrasting kids (`eval.json`, `eval.txt` in the run).

## Generation

The worker samples 3 candidates at full context, 2 at lite and 1 at min, drops any a kid may not
say (`profanity.usable`: slurs, swearing when it is off, Chinese and other foreign scripts, word
loops) and keeps the one with the highest mean token logprob, which favors fluent Russian. Token
caps are 40 / 36 / 28 (Russian lines need ~19 tokens at the median, ~36 at p99); a capped line is
trimmed to its last whole word. Half of the idle and mods lines come from the canned lines even
with the model up: with nothing to react to, the model drifts most there.

## Results

**v2** (5869 samples, best at step 600 of 1468: valid loss 4.23 → 2.58, then overfitting). On 387
held-out prompts with best-of-n: 1.3% no usable line (canned fallback), 0.3% wrong language,
0% swearing when off, 0% slurs, 99.5% distinct, 39 chars mean, 16–19 ms/token. English kids are
good and clearly distinct. Russian kids are distinct in style (Kolyan's lowercase `)))`,
MaksimKa's caps, Katyusha's `:)`, Zhenek's old-phone nostalgia) and fit events; idle talk is the
weakest. Persona vectors barely move the loss (valid 2.58 with the right mix, 2.59 with none):
the profile card in the prompt carries the personality. In a live game with training running on
the same GPU, generation was 35–69 ms/token and the governor stepped down to lite as designed.

**v3** (live as `ml/runs/chat`): forum voice cut to 10% (4883 samples), best at step 600 of 763,
53 min on the GPU at 5.3 GB peak. On the 292 held-out game prompts both runs share: reference loss
2.19 vs v2's 2.26, 99.7% vs 98.3% distinct, 1.0% no usable line, 0.7% wrong language, 0% swearing
when off. Side by side it is as fluent and loops less. Live: 19 ms/token at full context.

**Memory.** On 2026-12-21 a training run and an eval ran together, reached ~21 GB each on the
32 GB Mac, and it hung (kernel watchdog panic). Training now takes the loss only at reply
positions and accumulates micro-batches of 4 (peak 20 → 5 GB, faster), every entry point caps
MLX's buffer cache (`ml/mlxmem.py`; the chat worker at 256 MB / 2 GB), and a lock lets only one
training or eval job run at a time.

## Next

- Answers to humans are mostly on topic now, but the 0.5B model still gets facts wrong ("who is
  winning?") and its Russian is often clumsy.
  More teacher data aimed at human questions, or a stronger "answer the question" task text.
- Shorter sequences or a quantized base for faster training and inference.
- `ml/export_coreml.py` (uncommitted, untested) is the route to the Neural Engine. The GPU
  measurement above means it isn't needed for now.
