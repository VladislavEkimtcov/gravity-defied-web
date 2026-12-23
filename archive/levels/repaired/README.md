# Repaired track packs

Playable copies of archived `.mrg` packs that had broken tracks. The originals in `gdtr_net/`, `gdmod_ru/`,
`dinedi_ru/`, `gd_club_at_ua/`, `mod_jars/` and `motofan/mrg/` are untouched. Each copy keeps its original file name under a folder
for its source, and `repairs.json` lists every change, track by track, with the original's SHA-256 and every
duplicate of it in other sources.

In the museum, a pack whose original does not load is marked **Restored copy**, and every mended track is marked in
the track list (`public/museum/fixes.json`).

Regenerate with `node archive/scripts/repair_mrg_corpus.mjs`, then `node archive/scripts/verify_mrg_corpus.mjs`.

757 of the 1,606 distinct packs needed a repair. With these copies, 1,605 packs (114,667 tracks) load in the
game. Before the repairs it was 1,546 packs (104,164 tracks). The one left out, `193121_PeDaKTOP___levels.new.mrg`, is
a 12-byte empty file the level editor wrote.

## What was wrong

| Problem | Tracks | Packs | Repair |
|---|---|---|---|
| Finish flag past the end of the track | 1,351 | 518 | Finish moved to the last point |
| Finish flag at or behind the start | 13 | 5 | Finish moved to the last point |
| Start past the end of the track | 18 | 9 | Start moved 30 units into the track, 16 units over the ground under the wheels |
| Start in or under the ground: the rider crashes (577) or falls through the track (598) at once | 1,175 | 404 | Start lifted to 16 units over the highest ground under the wheels |
| Point count in the track header is wrong (it wrapped: 257 points stored as 1) | 111 | 80 | Count recovered from the point data |
| A 40-byte track name followed by an extra 0 byte, which shifts the engine's reading of the directory | | 15 | Directory rewritten |
| League with no tracks (the engine needs at least one) | | 16 | Gets the tracks of the nearest non-empty league (directory entries only) |
| Meds pack: 1,047 unnamed dummy entries pointing into a block of zeros | 1,047 | 1 | Dropped |
| Gravity Defied 1500 (gd-club #319): its second pack, `levels1.mrg`, lists 1,564 tracks and 721 of them can't be read | 721 | 1 | Dropped |
| Offset into the directory (the editor wrote the directory over the first tracks' data) | 12 | 4 | Dropped |
| Offset past the end of the file (the demo pack lists tracks it doesn't include) | 15 | 2 | Dropped |
| Track data truncated or unreadable | 10 | 10 | Dropped |
| Too short for separate start and finish flags | 17 | 9 | Dropped |

**The finish flag past the end is the common one.** The engine puts the finish line on the first track
point past the finish flag. When no point is past it, the line goes to the first point, behind the rider, and
never triggers. The rider rides off the end of the track and falls forever, so the track is a dead end. The
original game's loader in the decompiled source (`levels/motofan/attachments/55325_GDTR_source.rar`) does the same,
so these tracks were dead ends on phones too. Most are editor tracks: the author shortened the track, but left the
finish flag where it was.

The game keeps this behaviour, as the original did. When a loaded track has a finish (or start) it can't
reach, the pause menu offers **Fix track**, which moves the flags the same way these repairs do, for that
ride only. The pack file is left alone.
Run on every affected track in the archive, it fixes 1,386 of the 1,390 it offers to fix: none ride off the end
afterwards. The other 4 also have a wrapped point count, which the in-game fix doesn't recover, so the game
keeps only the first few points and the track finishes at once (the repaired copies here do recover them).

**A start in the ground is the other dead end.** The bike's parts are placed at the start plus fixed
offsets: wheels 14 units either side with a 7-unit radius, the head 20 units up. With the 3D view on (the
default) the game tests collisions 8 units lower. A start under about 14 units over the ground crashes at
once, and one 16 or more units under the track line falls straight through it. The repair rides every
track for 60 idle physics steps with the 3D view on and off (`src/editor/engine.ts`). A start that fails
is lifted to 16 units over the highest ground under the wheels, and the lift is kept only if the rider
then survives both ways. The original game's 60 tracks all start 14 to 40 units up and are untouched.
The in-game **Fix track** offers the same lift when the start is under 6 units over the ground.

**No track had its start and finish truly swapped.** In 4 packs the finish sat at or behind the start, which
plays the same as a dead end, and got the same repair.

**The "5,203-track" Meds pack has about 4,150 tracks.** League 3 claims 2,735. From entry 1,658 on, about 1,050 have
no name and point one byte apart into a block of zeros: padding to reach the advertised count.

## Checked with the engine

Before the start-height repairs were added (so for the 560 packs repaired then), every repaired pack, and its
original where the game can load it, was ridden track by track with the game's own
physics and the built-in demo AI (`GamePhysics.isGenerateInputAI`), up to 20,000 steps per track. The demo AI is
weak, so most runs on either version end in crashes or stalls. What matters is how runs end besides those:

| | Finished | Rode off the end | Finished at once |
|---|---|---|---|
| Originals (509 that load) | 6,862 | 160 | 238 |
| Repaired copies (all 560) | 8,696 | 0 | 0 |

The finished counts aren't directly comparable: the repaired side also covers the 51 packs whose originals don't load
at all.

"Finished at once" means the finish line triggered within 30 steps, which happens when the start is past the end of the
track or the finish is behind the start.
