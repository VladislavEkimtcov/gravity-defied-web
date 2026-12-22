# Markov-Style Track Builder (`rainbow-markov`)

**After finish → Rainbow Road - Markov-style builder** gives every host an endless random road,
without a Neural Engine or a model. Where the [AI builder](neural-track-builder.md) invents road,
this one looks up real road: it finds chunks of archived tracks that followed road shaped like the
end of ours, and picks one of the best fits at random. That is a Markov chain whose state is the
shape of the last stretch, and whose transitions are what track authors really built next.

Its pieces also compete with the model's in the AI builder's road ([§12](neural-track-builder.md)).

Everything around the generator is shared with the AI builder: chunks of up to 32 segments, the bot
panel that rides each candidate from the live road, the landing strip when the end
of the raced track stops the bots ([§12.1](neural-track-builder.md)), the flat bridge when none pass, `rainbowChunk`
sync, late-join replay, and the green-to-red color (`server/RainbowAi.ts`).

| File | Role |
| :--- | :--- |
| [server/bots/MarkovBuilder.ts](../server/bots/MarkovBuilder.ts) | The bank format, the fit, and the picker (same `RoadBuilder` interface as the neural worker). |
| [server/bots/markov_chunks.bin](../server/bots/markov_chunks.bin) | The chunk bank. Committed, so hosts need neither the corpus nor `archive/`. |
| [scripts/build_markov_chunks.ts](../scripts/build_markov_chunks.ts) | Builds the bank from the corpus and the bots' difficulty labels. |

## How a chunk is picked

- **Fit first.** The road's last 16 segments are reduced to a shape: the mean slope over the last 8,
  16, 28 ... 160 file units before the seam, near ones weighted most. The same is stored for the road
  that led into each chunk in its own track. The closer the two shapes, the better the fit.
- **Small nudges** for difficulty (the server's target for that stretch), the raced track's level,
  segment length and roughness, and for not drifting too far from the height the road started at.
- **Then chance:** one of the 12 best, better fits likelier. A track isn't used again until 64 others
  have been.

Fit has to dominate: with difficulty weighted 1.5 instead of 0.3 and a looser pool, the bots got
through 54% of first picks instead of 67% (72 road ends, same ones for both). A chunk ridden again
after its *own* lead-in passes about 80% of the time, so that is roughly the ceiling for one try.

## The bank

A chunk is a labeled corpus window (`scripts/label_track_difficulty.ts`) that the strongest bot
finished, 120 or more file units long and 6 to 700 high, without duplicates. The strongest bot must
also get out of its last 16 segments from a flat run-up. Without that check, a chunk ending in the
middle of an obstacle made every candidate for the next one fail: 8 tries, 28 seconds, and a bridge.
For the same reason the server gives up on candidates at once when the strongest bot can't reach
them (`quitIfLeadBlocks`; off for the AI builder, to keep its reference numbers valid).

**To grow it**, label more windows (the overnight run in neural-track-builder.md §9 step 2 covers the
whole corpus), then rebuild and commit it. More chunks mean closer fits:

```sh
node scripts/build_markov_chunks.ts --threads 6   # keeps exit verdicts in runs/, so only new chunks are ridden
node --test server/bots/MarkovBuilder.test.ts
node scripts/eval_track_builder.ts --mode served --weights markov --n 150 --jobs 4 --threads 6
```

## Results (2026-12-21, M1 Pro, 3,911 chunks of 3,676 tracks from 20,000 labeled windows)

- **Growing a road as the server does** (three built-in tracks, one per level, one chunk after
  another, 2 judge threads each): **2 of 71 chunks were bridges**, 2.2 to 2.9 s per chunk by level,
  4.8 s at worst. Finding a chunk takes about a millisecond; the rest is the bots riding.
- **Reference eval, 150 held-out track ends** (the command above, `--jobs 5 --threads 5`): 30/150
  bridges, off target by 0.13, 5.2 candidates per chunk, 45% of first-round candidates passable. The
  AI builder's v1 has 34/150, 0.17, 6.1 and 38%. This test is harder than a live road: it continues
  from arbitrary track ends, which don't get the bank's exit check.

Not measured: a slow PC. The road is kept 2,400 file units ahead of the leader, and it grew at 120 to
200 units per second here.
