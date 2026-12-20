# Repaired track packs

Playable copies of archived `.mrg` packs that had broken tracks. The originals in `gdtr_net/`, `gdmod_ru/`,
`dinedi_ru/` and `forums/motofan/extracted_mrg/` are untouched. Each copy keeps its original file name under a folder
for its source, and `repairs.json` lists every change, track by track, with the original's SHA-256 and every
duplicate of it in other sources.

Regenerate with `node archive/scripts/repair_mrg_corpus.mjs`, then `node archive/scripts/verify_mrg_corpus.mjs`.

482 of the 1,290 distinct packs needed a repair. With these copies, 1,289 packs (93,103 tracks) load in the
game. Before the repairs it was 1,244 packs (84,114 tracks). The one left out, `193121_PeDaKTOP___levels.new.mrg`, is
a 12-byte empty file the level editor wrote.

## What was wrong

| Problem | Tracks | Packs | Repair |
|---|---|---|---|
| Finish flag past the end of the track | 1,198 | 441 | Finish moved to the last point |
| Finish flag at or behind the start | 5 | 3 | Finish moved to the last point |
| Start past the end of the track | 17 | 8 | Start moved to the first point |
| Point count in the track header is wrong (it wrapped: 257 points stored as 1) | 82 | 59 | Count recovered from the point data |
| A 40-byte track name followed by an extra 0 byte, which shifts the engine's reading of the directory | | 14 | Directory rewritten |
| League with no tracks (the engine needs at least one) | | 8 | Gets the tracks of the nearest non-empty league (directory entries only) |
| Meds pack: 1,047 unnamed dummy entries pointing into a block of zeros | 1,047 | 1 | Dropped |
| Offset into the directory (the editor wrote the directory over the first tracks' data) | 12 | 5 | Dropped |
| Offset past the end of the file (the demo pack lists tracks it doesn't include) | 15 | 2 | Dropped |
| Track data truncated or unreadable | 9 | 9 | Dropped |
| Too short for separate start and finish flags | 21 | 10 | Dropped |

**The finish flag past the end is the common one.** The engine puts the finish line on the first track
point past the finish flag. When no point is past it, the line goes to the first point, behind the rider, and
never triggers. The rider rides off the end of the track and falls forever, so the track is a dead end. The
original game's loader in the decompiled source (`forums/motofan/attachments/55325_GDTR_source.rar`) does the same,
so these tracks were dead ends on phones too. Most are editor tracks: the author shortened the track, but left the
finish flag where it was.

The game keeps this behaviour, as the original did. When a loaded track has a finish (or start) it can't
reach, the pause menu offers **Fix track**, which moves the flags the same way these repairs do, for that
ride only. The pack file is left alone.

**No track had its start and finish truly swapped.** In 3 packs the finish sat at or behind the start, which
plays the same as a dead end, and got the same repair.

**The "5,203-track" Meds pack has about 4,150 tracks.** League 3 claims 2,735. From entry 1,658 on, about 1,050 have
no name and point one byte apart into a block of zeros: padding to reach the advertised count.

## Checked with the engine

Every repaired pack, and its original where the game can load it, was ridden track by track with the game's own
physics and the built-in demo AI (`GamePhysics.isGenerateInputAI`), up to 20,000 steps per track. The demo AI is
weak, so most runs on either version end in crashes or stalls. What matters is how runs end besides those:

| | Finished | Rode off the end | Finished at once |
|---|---|---|---|
| Originals (437 that load) | 6,014 | 142 | 193 |
| Repaired copies (all 482) | 7,662 | 0 | 0 |

The finished counts aren't directly comparable: the repaired side also covers the 45 packs whose originals don't load
at all.

"Finished at once" means the finish line triggered within 30 steps, which happens when the start is past the end of the
track or the finish is behind the start.
