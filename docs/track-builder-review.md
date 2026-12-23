# Track Builder review

Review of the Track Builder as committed in `6235059` (`builder.sh`, `editor.html`, `src/editor/*`,
`server/editorApi.ts`, the `?editor-test` hook in `src/app.ts` and `src/MenuManager.ts`). Nothing in the
source was changed for this review.

How it was checked:

- Read every file above, plus the engine code they must agree with (`src/LevelLoader.ts`,
  `src/GameLevel.ts`, `src/GamePhysics.ts`, `src/MenuManager.ts`, `src/rms/RecordStore.ts`,
  `archive/scripts/repair_mrg_corpus.mjs`).
- `npm test` passes (67 tests).
- Node scripts ran `src/editor/mrg.ts` over the archive (about 3,000 `.mrg` files at the time; another
  agent was adding packs, so counts are a snapshot) and ran the real `GamePhysics` headless against
  generated and archived tracks.
- The editor ran on `vite --host 127.0.0.1 --port 3108` with `GD_EDITOR_DIR` pointed at a scratch
  folder, driven in Chrome in an isolated profile. Canvas clicks were sent as synthetic pointer events
  in the browser's normal event order. The file API was probed with `curl`.
- The fan editor was studied only through its manual (`мануал.txt`), `lang/english.lng`, `opt.ini` and
  the forum threads. No binaries were opened.

Anything marked **(unverified)** was found by reading code and was not reproduced.

## Status (2026-12-20)

Fixed and implemented after this review (commits `22ec6b7` and the one after it):

- **Faults 1-19 and the minor faults** are fixed, except the two noted below. Highlights:
  - Spawn: the physics rides each track's first 60 steps under both 3D settings (`src/editor/engine.ts`).
    Fix start lifts the rider 16 units over the ground under the wheels, the start marker snaps to it
    and draws the bike's wheels and head, and the starter track rides. The game's own Fix track and
    `repair_mrg_corpus.mjs` lift grounded starts too; the repaired archive was regenerated (1,145 starts
    lifted, each kept only if the rider then survives).
  - Undo keeps per-track steps (tracks are replaced, never changed in place), merges typing and nudges,
    is capped by size, and has a clickable history list.
  - Names keep their raw bytes; Western (cp1252) and Cyrillic (cp1251) display.
  - The file API checks the origin, parses packs before writing, keeps 10 timestamped backups plus the
    first original, answers create-only saves with 412 (any letter case) and uses unique temp files.
  - Checks follow the engine exactly (wrapped coordinates, kept points); saving and testing ask the
    game's own loader first.
  - Drafts live in IndexedDB, one per tab, with a Recover dialog; autosave to `tracks/.autosave`.
  - Damaged packs are recovered on open; stand-in tracks are marked; Repair pack fixes everything it
    can in one undoable step.
  - Test ride: bike kept on Restart, 3D toggle, records and theme kept in memory, pause on close,
    errors shown in the test bar, base-path-aware URLs.
- **Features:** pack-wide Problems view, multi-select and box select, shape tools (smooth, simplify,
  subdivide, straighten, taller, flatter, flip), presets, copy and paste of nodes, slope hints and
  dropped-point marks, the ghost of the last test ride, thumbnails, multi-select and drag-reorder in the
  track list with Move to level, Add tracks from a pack, Export track, name search across every pack,
  a level test, test from the cursor, a minimap, touch pinch and pan, colour settings, trackpad-aware
  wheel, recent files, accessibility roles and keyboard navigation, and a shortcuts sheet.

Not done:

- Thumbnails in the Open dialog (each pack would have to be read); the track list has them.
- A separate tree view: the level tabs, multi-select and Move to level cover the same moves.
- `.lev` import: format note written in [lev-format.md](lev-format.md); *Track Red GD*'s 4 samples are raw, headerless `.mrg` delta slices with slicing quirks, while GD Track Editor's own `*.lev` layout remains undocumented (no samples in the archive, `help.chm` unreadable here).
- Interface languages and sharing (both L).
- The Options, Load and Multiplayer menus still show in the test ride; with records, career and theme
  kept in memory they can't touch the player's data.

## Summary

The Builder already does the hard parts right: the codec round-trips every parseable pack in the
archive (0 semantic mismatches in Node), flag placement matches `prepareLevelGeometry`, the test ride
works end to end, and the file API blocks path traversal and DNS rebinding. The editing model is
small and readable.

The biggest problems:

1. **The rider spawns in the ground.** A new track starts the rider at ground level, so every test
   ride of a fresh track crashes at 0:00.00 while the Problems panel says "None: the track can be
   finished." "Fix flags" moves a bad start onto the ground the same way. No check looks at start
   height at all. In the archive, 706 of 65,332 unique tracks fail at once on spawn.
2. **Undo copies the whole pack on every edit.** On the 4,156-track Meds pack that is about 16 MB per
   step, so the 200-step history reaches gigabytes and will crash the tab.
3. **Saving rewrites some track names.** In browsers `TextDecoder('latin1')` is windows-1252, so name
   bytes 0x80-0x9F come back as `?` after a save. Node decodes them differently, which is why the
   tests pass.
4. **Any page on a `localhost` origin can read, list and overwrite packs.** Vite's default CORS
   approves the preflight for `X-GD-Editor`, so the header check in `editorApi.ts` does not stop
   cross-origin writes.
5. **Saved packs can be ones the game refuses outright.** A track with fewer than 2 kept points makes
   the game reject the whole pack. Coordinates past ±32767 wrap in the engine. Neither is checked.
6. Several smaller data-loss and state bugs: inspector edits applied to the wrong node, redo wiped by
   a click, a single shared draft slot, load warnings hidden in the console, and test-ride state that
   leaks into the player's real game data.

The top proposals: run the real physics in the editor for a spawn check with a one-click "Fix start",
keep raw name bytes, validate with the game's own loader before saving, switch undo to per-track
diffs, and harden the file API. After that come multi-select, curve tools, thumbnails and a tree
view, which the original editor and its users asked for.

## Major faults

### 1. The rider spawns inside the ground, and nothing checks for it

- **Severity:** High (every new track is broken, and the checks report the track as fine)
- **Where:** `src/editor/mrg.ts:50-61` (`newTrack` sets `startY: 0` on a flat track at y=0),
  `src/editor/mrg.ts:312-324` (`fixFlags` moves a bad start to `first[1]`, the ground),
  `src/editor/mrg.ts:282-309` (`trackIssues` has no start-height check),
  `src/editor/main.ts:531-534` (dragging the start sets any Y, with no snapping to the ground).
- **What goes wrong:** this is the classic broken fan track: the start sits at or under the track
  line and the rider crashes (or drops through the ground) on every attempt.
- **Repro:** New, then Test ride. The game shows "Crashed" at 0:00.00 (seen in Chrome). Headless:
  `newTrack()` crashes at physics step 5 with the 3D view on and at step 0 with it off. A track whose
  start is past the end, after `fixFlags`, crashes at step 7.
- **The same bug outside the editor:** the game's own pause-menu "Fix track" uses
  `GameLevel.repairedFlagPositions` (`src/GameLevel.ts:74-77`), and
  `archive/scripts/repair_mrg_corpus.mjs:215-218` does the same thing. Both move a start that is past
  the end onto the first point at ground level. The script's start/finish swap
  (`repair_mrg_corpus.mjs:224`) also takes the stored finish Y, which the game ignores and is often
  arbitrary. Of the 18 archive tracks whose start the script moved to the first point, 6 were matched
  by name in a quick check and 5 of those now crash on spawn. The other 12 were not checked.

**The rule, derived from the engine.** Units: one file unit = 8192 engine level units = 16384 F16
world units.

- `GamePhysics.initializeBikeState` (`src/GamePhysics.ts:253-313`) places the parts at the start
  plus fixed offsets: wheels at (±14, 0) with radius 7 (`const175_1_half[0] = 114688`), the frame at
  (0, 0) with radius 4, the upper body at (±8, +12) with radius 4, and the head at (0, +20) with
  radius 2.
- `LevelLoader.detectCollision` (`src/LevelLoader.ts:401-403`) tests every part 8 file units lower
  when the 3D view ("perspective", the default) is on.
- A contact on the head (part 5) sets `isRiderDown` (`src/GamePhysics.ts:832-834`), which is a crash.
  A deep contact that bisects to a zero sub-step also ends the run (`solvePhysicsStep`).
- Collision only triggers while a part moves into a segment, so a bike that starts far enough under
  the line falls straight through it.

Measured with headless `GamePhysics` (100cc, no input, 60 steps), where `d` = start Y minus the
surface height at start X:

| Ground under the start | Lowest safe `d`, 3D view on (default) | Lowest safe `d`, 3D view off |
| --- | --- | --- |
| flat | 14 | 6 |
| ±14° slope | 18 | 10 |
| ±27° slope | 22 | 14 |

- On flat ground with the 3D view on: `d` from -14 to 12 crashes within 0-24 steps, and `d` of -16 or
  lower falls through the ground. With the view off, everything shifts down by 8 units.
- The slope rows fit "the higher of the two wheels' ground plus 14". The uphill wheel sits 14 units
  to the side.
- Too high: a bike dropped with no input onto flat ground survives 250 units and crashes on landing
  from about 260 and up. The exact threshold is noisy (310 happened to survive).

**How common it is.** Simulated over every unique track in `archive/levels/**` and `src/assets`
(2,059 loadable packs, 65,332 tracks after de-duplicating by content), 60 idle steps with the 3D
view on:

- 706 tracks (1.1%) fail at once: 298 fall through the ground and 408 crash within 40 steps. They sit
  in 305 packs. 173 of the 408 crashes happen only when the 3D view is on.
- By start height: `d` < -16 covers 373 tracks (298 fall, 34 crash, 41 survive the first 60 steps).
  `d` from -16 to 5 covers 95 (90 crash). `d` from 6 to 13 covers 98 (95 crash). The remaining failures have `d` of 14 or more and
  crash for other reasons, mostly steep ground under the wheels.
- **The built-in packs are clean:** all 60 tracks in `levels.mrg` and `alt-career.mrg` have `d`
  between 14 and 40 and ride away normally. The original game did not ship this fault.
- 4,277 tracks start more than 250 units above the ground under them. Whether each one survives the
  landing depends on the ground it lands on and was not checked **(unverified)**.

**Suggested fix:**

1. Add a `start-in-ground` issue (error) for `d < 6` (fails with either 3D setting) and a
   `start-too-low` issue (warning) when clearance over the wheelbase, meaning start Y minus the highest
   surface in [start X - 21, start X + 21], is below 14. Tested on the archive, that slope-aware rule
   catches 665 of the 706 failures with 273 false alarms. A plain `d < 14` catches 514 with 52 false
   alarms.
2. Better still, make the check exact: the editor can import `GamePhysics` and `LevelLoader` (they
   run in Node and the browser) and run 60 idle steps with each 3D setting. That costs about 1 ms per
   track, so it can run on every edit, debounced, or for the whole pack on open. Report "the rider
   crashes at the start" or "falls through the ground".
3. Add a "Fix start" button: set start Y to the highest surface under the wheelbase plus 16. On the
   archive this fixes 690 of the 706 failing tracks under both 3D settings (+20 fixes 692).
   `GameLevel.surfaceYAtLevelX` gives the surface height. Use the same rule in `fixFlags`, in
   `GameLevel.repairedFlagPositions` and in the repair script.
4. Change `newTrack` to put the start at y = 20 (or run Fix start on it). Fix the test at
   `server/editorMrg.test.ts:38-44`, which asserts the broken starter has no issues.
5. Let the start marker snap to "ground + 16" while dragging (hold a modifier to place it freely),
   and draw the two wheel circles and the head at the start so the clearance is visible. The original
   editor had a "View moto: Point / Moto model" option for this.
6. Warn when the drop from the start to the ground is more than about 150 units.

### 2. Undo snapshots the whole pack on every edit, which runs out of memory on big packs

- **Severity:** High (the tab crashes; unsaved work since the last draft is lost)
- **Where:** `src/editor/main.ts:80-89` (`checkpoint` clones the full pack; the history is capped at
  200), `src/editor/main.ts:1125-1134` (each arrow-key nudge is one checkpoint).
- **Repro:** open `archive/levels/repaired/motofan/185921_______meds__levels.mrg` (4,156 tracks,
  846 KB) and make 30 "Move track" drags. The JS heap grew from 61 MB to 535 MB, about 16 MB per step.
  Building 200 snapshots in Node hit the 4 GB heap limit and aborted. One Undo took 55 ms. In
  `gravity-defied-forums/forums/seclub/32755.md` (post 118) a user reports the old editor crashing at once on the
  5,203-track Meds file, so big packs are a known pain point.
- **Fix:** keep undo per track (snapshot only the track being changed, plus a list-level entry for
  add, delete and reorder), or record commands. Merge repeated nudges and typing into one step. Cap
  the history by bytes rather than by count.

### 3. Saving turns some name bytes into `?` (browser only, so the tests miss it)

- **Severity:** High (silent data change in every saved pack that has such names)
- **Where:** `src/editor/mrg.ts:43` (`new TextDecoder('latin1')`), `src/editor/mrg.ts:166-174`
  (`encodeName` writes code points 1-255 and turns everything else into `?`),
  `src/editor/mrg.ts:305` (the name check).
- **What goes wrong:** per the Encoding Standard, the label `latin1` means windows-1252. Byte 0x86
  decodes to `†` (U+2020), and `encodeName` then writes `?` (0x3F). Node 22 decodes the label as true
  ISO-8859-1, so `server/editorMrg.test.ts` round-trips fine.
- **Repro (Chrome):** a pack whose first name byte is 0x86 opens as `†`, serializes with 0x3F, and
  the track shows the "name" problem. In the archive, 64 tracks have name bytes in 0x80-0x9F. 4,447
  more have other high bytes, mostly cp1251 Cyrillic shown as Latin-1 mojibake (those survive the
  round trip).
- **Fix:** keep the raw name bytes on `Track` and write them back untouched unless the name was
  edited. Decode and encode through an explicit byte table. Offer a display encoding per pack
  (cp1252, or cp1251 for the Russian packs) without changing the bytes. Add a test that runs the
  windows-1252 mapping explicitly so Node and browsers agree.

### 4. The file API answers any `localhost` origin, so other local pages can read and overwrite packs

- **Severity:** High for a tool that writes to disk (needs another web page open on a localhost
  origin)
- **Where:** `server/editorApi.ts:120-124` (the comment says no preflight is ever granted),
  `server/editorApi.ts:151-158`.
- **What goes wrong:** in Vite 7 the plugin middleware runs after Vite's `cors` and host-check
  middleware (`node_modules/vite/dist/node/chunks/config.js:25592-25603`). The default `server.cors`
  allows any `http(s)://localhost:*`, `127.0.0.1:*` and `[::1]:*` origin and reflects whatever
  request headers are asked for.
- **Repro:**
  - `OPTIONS /__editor/file` with `Origin: http://localhost:5173` and
    `Access-Control-Request-Headers: x-gd-editor` returns 204 with
    `Access-Control-Allow-Headers: x-gd-editor,content-type`.
  - A `PUT` from that origin with 64 random bytes to `path=evil/x.mrg` returned 200, created the
    folder `evil/` and wrote the junk file.
  - `GET /__editor/roots` from that origin is readable and lists absolute paths.
  - DNS rebinding is blocked: a foreign `Host` header gets 403 from Vite's host check.
- **Related:**
  - `PUT` accepts any body of 12 bytes or more (`editorApi.ts:130-133`); nothing parses it.
  - Only one `.old` backup is kept (`editorApi.ts:136`), so the second save replaces the last copy of
    the file as it was before the editor touched it.
  - Two writes to the same file share the temp name `${abs}.tmp-${pid}` (`editorApi.ts:137`).
- **Fix:** reject requests whose `Origin` (or `Sec-Fetch-Site`) is not the editor's own origin, and
  require `Sec-Fetch-Site: same-origin` for `PUT`. Or set `server.cors: false` in the builder's config.
  Parse the body with `parsePack` (or `LevelLoader.loadFromBuffer`) before writing. Keep rotating
  timestamped backups (for example `.old/<name>.<time>.mrg`, last 10) and keep the original from
  before the first edit. Use unique temp names.

### 5. Save and the problem checks do not match what the game accepts

- **Severity:** High (a pack can save cleanly and then fail to load in the game)
- **Where:** `src/editor/mrg.ts:282-309`, `src/editor/mrg.ts:252-271`, `src/editor/mrg.ts:176-209`,
  `src/editor/main.ts:1027`; compare `src/LevelLoader.ts:102-159` and `src/GameLevel.ts:396-418`.
- **What goes wrong:**
  - **One bad track breaks the whole pack.** `loadFromBuffer` throws if any track keeps fewer than 2
    points, so the game refuses every track in the pack. The editor only checks
    `t.points.length < 2`. A track with points `[[0,0],[0,10],[0,20]]` saves fine. Its test ride gets
    "has fewer than 2 valid points" from the game.
  - **Dropped points are under-reported.** The `x-not-increasing` check compares each point with the
    previous raw point, while the engine compares with the previous kept point. For x = 0, 100, 50,
    60, 200 the editor flags only the third point, and the engine drops the third and the fourth.
    Across the archive the number of flagged points differs from the number the engine drops on about
    7,000 track entries (duplicates across sources included).
  - **Coordinates wrap.** The engine stores `(v << 16) >> 3` (`GameLevel.ts:396-398`), so any point
    with |x| or |y| above 32767 wraps around. x = 32768 becomes -268,435,456 in engine units, and
    y = 40000 comes out negative. `engineFlags` uses `x * 8192` and never wraps, so for such a track
    it reports no problems while the engine keeps only 7 of its 12 points (moved past x = 32767). The
    archive's main sources have 642 tracks with coordinates past ±32767. In the editor such values are
    easy to reach with Move track, a far Draw click or a typed number.
  - **Start and finish overflow.** Start and finish are written as raw int32 with no range check
    (`mrg.ts:181`). A finish at x = 300000 is written as 2,457,600,000 and reads back as
    -1,837,367,296.
- **Fix:** model the engine exactly in one shared function: kept points via `(x << 16) >> 3`, flags
  over kept points, `flagIssue` against the last kept point. Better, call `LevelLoader.loadFromBuffer`
  on the serialized pack before every save and test ride, and show its error. Clamp or reject
  coordinates outside -32768..32767 in every input path (drag, nudge, Move track, number fields), and
  add an `out-of-range` issue.

### 6. Typing in the node fields and then clicking another node edits the wrong node

- **Severity:** Medium-High (silent geometry change)
- **Where:** `src/editor/main.ts:717-732` (`bindNumber` applies the value to `state.selected` at
  `change` time), `src/editor/main.ts:440-449` (`pointerdown` changes `state.selected` first).
- **What goes wrong:** `pointerdown` fires before `mousedown`, and focus leaves the field (firing
  `change`) during `mousedown`. So the value typed for node A lands on node B, the node just clicked.
- **Repro (Chrome, synthetic events in that order):** select node 6 in a new track, type 205 into X,
  then click node 9. Node 6 stays at 200 and node 9 moves to x = 205, and Problems reports "Point 9 is
  not to the right of point 8".
- **Fix:** remember which track and node a field belongs to when it gets focus (or commit on `input`
  with a debounce), and apply the value to that target. Also commit any focused field in a
  `pointerdown` capture handler before hit testing.

### 7. Ctrl+S saves without the field being edited **(unverified)**

- **Severity:** Medium
- **Where:** `src/editor/main.ts:1076-1080` (Ctrl+S runs before the typing check), and the `change`
  handlers at `main.ts:717-741`.
- **What goes wrong:** text and number inputs only fire `change` on blur or Enter. Typing a new name
  and pressing Ctrl+S saves the old name and clears the dirty mark. The edit lands later, on blur.
  Closing the tab before blurring loses it with no `beforeunload` prompt, since `dirty` is still false.
- **Fix:** blur the active element (or commit pending fields) at the start of `save()`, and mark the
  pack dirty on `input`.

### 8. Test ride: the in-game Restart switches the bike back to the game's own setting

- **Severity:** Medium
- **Where:** `src/MenuManager.ts:1677` (`startEditorTest` calls `setMotoLeague` but leaves
  `settingsStringLeague` alone), `src/MenuManager.ts:1246-1256` and `1258-1267` (Restart and Fix
  track call `setMotoLeague(settingsStringLeague.getCurrentOptionPos())`).
- **Repro (Chrome):** pick 325cc and test. `GamePhysics.curentMotoLeague` is 3. Then Esc, Restart:
  it becomes 0. Crash respawns keep the bike, since they go through `restart(true)`.
- **Fix:** set `settingsStringLeague` (and its available options) in `startEditorTest`, or keep an
  editor-test league override that Restart respects.

### 9. Test ride writes into the player's real game storage

- **Severity:** Medium
- **Where:** `src/MenuManager.ts:975`, `1038` (`persistenceDisabled` only covers `persistState` and
  `saveCareerState`), `src/rms/RecordStore.ts`, `src/MenuManager.ts:1445-1471`.
- **What goes wrong:**
  - Finishing a test ride stores records under `gravity_defied_record_store:editortest_00` in the
    game's own `localStorage`. Every track ever tested shares that store, so the finish screen shows
    other tracks' times as records **(unverified)**.
  - The iframe's full game menu stays reachable. Options, then reset, calls
    `deleteRecordStores(true)` and deletes **all** of the player's highscores for every pack
    **(unverified, read from code)**.
  - Theme changes made in the iframe persist. Loading another pack from inside the iframe and riding
    it writes real records.
- **Fix:** give the test iframe a memory-only `RecordStore` (or a separate key prefix that nothing
  else reads and that is cleared per test, keyed by a hash of the track). Hide Options, Load and
  Multiplayer in test mode, or make them inert.

### 10. A refused test ride shows the previous track under the new title

- **Severity:** Medium (misleading, and it looks like the edit "did nothing")
- **Where:** `src/editor/main.ts:1027` (only `points.length < 2` blocks), `main.ts:1040` (the title
  updates before the game answers), `main.ts:1059-1061` (the error goes to the status bar under the
  modal).
- **Repro (Chrome):** import a pack whose first track has all points at x = 0, then Test ride. The
  dialog says "Test ride: Same X", the iframe still shows the last track ridden, and the reason only
  appears dimmed in the status bar behind the backdrop.
- **Fix:** validate with the engine before opening the dialog. Show `gd-editor-test-result` errors
  inside the test bar, and blank or pause the game when a test is refused.

### 11. Closing the test dialog leaves the game running

- **Severity:** Medium (CPU and battery, timer keeps running, a crash or finish can happen unseen)
- **Where:** `src/editor/main.ts:1066`; there is no `close` or `cancel` handler on `#dlg-test`.
- **Repro (Chrome):** with focus on the test bar, Esc closes the dialog (the hint says "Esc pauses the
  game"). The hidden iframe keeps running `requestAnimationFrame` at 120 frames a second, unpaused.
- **Fix:** on `close`, post a `gd-editor-pause` message (open the pause menu, or stop the loop), and
  resume or restart on the next test. Handle `cancel` so Esc pauses before it closes.

### 12. Drafts: one slot for every tab, and silent gaps

- **Severity:** Medium (work can be lost) **(unverified, read from code)**
- **Where:** `src/editor/main.ts:42`, `121-134`, `1164-1178`, `815-841`.
- **What goes wrong:**
  - All tabs share one `localStorage` key, so a second tab restores and then overwrites the first
    tab's draft. Opening or New in any tab replaces it with a clean draft.
  - Drafts are skipped silently whenever `serializePack` throws (any level with no tracks, which a
    loaded pack can have) or the quota is full (packs over about 3.7 MB). The user gets no warning
    that their work is unprotected.
  - A restored draft loses its undo history.
  - If the draft fails to parse, `start()` still says "Restored unsaved work".
- **Fix:** one draft per session ID (`sessionStorage` ID plus IndexedDB), a "Recover drafts" list on
  start, a visible "draft saved / not saved" state, and periodic autosave to `tracks/.autosave/` (the
  original editor had "Autosave time ... Min." in its options).

### 13. Damaged packs: warnings hidden, data dropped on save

- **Severity:** Medium
- **Where:** `src/editor/mrg.ts:104-111` (an unreadable track becomes a flat starter track),
  `mrg.ts:131-161` (a wrapped point count is taken as is), `src/editor/main.ts:832-835` (warnings go
  to `console.warn` only).
- **What goes wrong:** opening one of the archive's damaged packs shows "Opened with N problem(s);
  see the console". Saving then replaces each broken track with a 12-point flat starter track and
  truncates tracks whose stored count wrapped (for example "ESHO CHUT CHUT" in `gdmod_ru/mrg/870.mrg`
  has a stored count of -29939). `repair_mrg_corpus.mjs` already recovers those by walking the data up
  to the next offset, and also handles packs written with an extra 0 after 40-byte names.
- **Fix:** show load warnings in the Problems panel and mark the affected tracks. Do not write
  placeholder tracks without asking. Port the repair script's recovery (point-count walk, extra-NUL
  directory) into `parsePack` as an opt-in "Repair" step.

### 14. The start marker hides the node under it

- **Severity:** Medium
- **Where:** `src/editor/main.ts:347-350` (the start is hit-tested before nodes).
- **Repro (Chrome):** in a new track the start sits exactly on node 2. Clicking node 2 grabs the start
  and keeps the old node selected, and dragging moves the start. 1,685 archive track entries (duplicates included) have their start
  exactly on a node.
- **Fix:** prefer nodes, or cycle between handles on repeated clicks. Draw the start offset from the
  line (which item 1 does anyway).

### 15. Putting the finish line on a node moves the flag to the next node

- **Severity:** Medium (easy trap with Snap on)
- **Where:** `src/editor/main.ts:535-537`, `editor.html:91-93`; engine rule at
  `src/LevelLoader.ts:307-309` (the finish flag goes on the first point with x greater than the
  finish).
- **Repro:** a new track with Finish X typed as 440 (the last node) gives `finish-past-end`. On an
  inner node the flag lands one node later than shown.
- **Fix:** have the finish handle snap to nodes and store `x * 8192 - 1`, as `fixFlags` does. Label
  the flag "finish flag on node N" while dragging.

### 16. Redo is cleared by a plain click

- **Severity:** Medium
- **Where:** `src/editor/main.ts:85-89` (`checkpoint` empties `redo`), `main.ts:446`,
  `main.ts:547-549` (a click without a drag pops the undo entry but the redo stack is already gone).
- **Repro (Chrome):** edit, Undo, click any node: Redo turns disabled.
- **Fix:** take the checkpoint lazily on the first real move of a drag.

### 17. The Pages build ships the editor with broken paths **(unverified, no deployed build tested)**

- **Severity:** Medium (only for `npm run deploy`)
- **Where:** `vite.config.ts:19-26` (`editor.html` is a build input), `src/editor/main.ts:1045`
  (`'/?editor-test'`), `main.ts:862`, `907`, `923`, `947`, `1157` (`'/__editor/...'`).
- **What goes wrong:** with `base: '/gravity-defied-web/'` the test iframe loads the site root of the
  host, so the test ride never gets `gd-editor-ready`.
- **Fix:** build URLs from `import.meta.env.BASE_URL`, or leave `editor.html` out of the Pages build.

### 18. Save as: broken name validation, silent case-only overwrite, stale listing

- **Severity:** Low-Medium
- **Where:** `editor.html:128`, `src/editor/main.ts:944-970`.
- **Repro (Chrome):**
  - The `pattern="[^/\\]+"` fails to compile under the `v` flag that Chrome now uses (console:
    "Invalid character in character class"), so no validation runs. `sub/dir.mrg` was accepted and a
    folder was created.
  - Saving `CASE.mrg` after `case.mrg` replaced it on the case-insensitive macOS disk with no "exists"
    prompt, because the check is case-sensitive (`main.ts:967`).
  - The existence check uses the file list from startup or the last Open, so files made since then
    are overwritten without a prompt.
- **Fix:** use the pattern `[^\/\\]+` (or validate in JS). Ask the server whether the file exists
  (`PUT` with `If-None-Match: *`, answering 412), comparing case-insensitively on macOS and Windows.

### 19. Edits made while a save is in flight are marked as saved **(unverified)**

- **Severity:** Low-Medium
- **Where:** `src/editor/main.ts:914-937` (`state.dirty = false` after the `await`).
- **Fix:** keep a change counter. Only clear `dirty` if it has not moved since the bytes were
  serialized.

## Minor faults

- `fixFlags` does not fix `finish-behind-start` when the start is in the last segment
  (`mrg.ts:312-324`). For points at x = 0, 10, 20 with the start at 15, the issue is still there after
  "Fix flags" and the button stays. The game's `repairedFlagPositions` returns null in that case.
- Arrow-key nudges ignore the x-order clamp that dragging applies (`main.ts:1125-1134`), and each key
  press is one full-pack undo step.
- New marks the pack dirty straight away (`main.ts:987-992`), so the next Open asks to discard
  nothing.
- Switching level tabs always jumps to track 1 (`main.ts:749-751`).
- `refresh()` runs on every `pointermove` during a drag (`main.ts:539`). It rebuilds the whole track
  list and calls `trackIssues` twice per track (`main.ts:639-668`). With the Meds Pro level (1,689
  tracks) each move handler took 32 ms on average (43 ms worst) before layout. Redraw on
  `requestAnimationFrame`, update only the changed list row, and cache issues per track.
- `draw()` calls `getComputedStyle` five times per frame, plus once per finish-flag cell
  (`main.ts:189-207`, `336`).
- No `pointercancel` or `lostpointercapture` handling (`main.ts:420-558`). A second finger starts a
  new drag over the first.
- `spaceDown` sticks if the window loses focus while Space is held (`main.ts:1099-1104`, `1141-1146`),
  and every click then pans. Reset it on `blur`.
- The global `keydown` handler calls `preventDefault` on Space even when a button has focus, so Space
  cannot press buttons **(unverified)**. Tool letters, Delete, Ctrl+Z and T still act on the canvas
  while the Open or Save as dialog is open (`main.ts:1086` only checks the test dialog). Ctrl+O and
  Ctrl+S can stack a second dialog. After clicking a toolbar checkbox, every shortcut is swallowed
  until focus moves.
- Double-click inserts the node at the mouse Y rather than on the line (`main.ts:560-574`). Project it
  onto the segment.
- The help text says "Alt+drag lets a node pass its neighbours" (`editor.html:103`), but the node
  keeps its index, so passing a neighbour just makes the game drop it. Either reorder on drop or
  reword the hint.
- Tracks stored with the extended header (marker byte 50) lose their 20 extra bytes on save
  (`mrg.ts:125`, `183`). That is 2 tracks in the archive. Keep them, or warn.
- Only 421 of about 2,990 archive packs write back byte for byte (the writer normalises the delta
  encoding). That is fine for the game but turns every save into a whole-file diff. Worth a note in
  the UI ("pack will be rewritten") when saving over an archive copy.
- `/__editor/roots` walks every root on each Open and returns about 225 KB of JSON; the dialog shows
  only 300 per root (`main.ts:883-898`). Fine today, but it will grow with the archive.
- A `GET` of a folder whose name ends in `.mrg` returns 500 (`editorApi.ts:110-116`).
- Fit ignores the start marker and the finish line (`main.ts:162-183`).
- At a 1,450 px wide window the toolbar wraps and "Medium (10)" breaks over two lines.
- Accessibility: the tools use `role="radiogroup"` with `aria-pressed` buttons (`editor.html:26`);
  the tabs have no `aria-controls` and no arrow-key movement; track list items are not focusable;
  `#st-msg` is not an `aria-live` region; the canvas has no text alternative.
- The `?editor-test` listener in `src/app.ts:321-336` accepts messages when the page is top level
  (`window.parent === window`). Harmless, but `window.parent !== window` is a cheap guard.

## Feature proposals

Effort: S = under a day, M = a few days, L = a week or more.

### Priority 1 (correctness and trust)

1. **Engine in the loop (M).** Import `LevelLoader` and `GamePhysics` in the editor and use them for
   every check: kept points, flags, the pack validation from `loadFromBuffer`, and a 60-step idle
   spawn test under both 3D settings. One source of truth ends the drift in faults 1, 5 and 10.
2. **Fix start and ground snapping (S).** As in fault 1: a "Fix start" button, the start marker
   snapping to ground + 16, and a wheel and head outline at the start.
3. **Raw name bytes and a display encoding (S-M).** Fault 3, plus a per-pack choice between cp1252
   and cp1251 so Russian packs read properly in the editor.
4. **Pack-wide Problems view (S).** List every issue in every track, including load warnings, with
   click-to-jump. Put a badge on the level tabs. Block Save on errors that make the game refuse the
   whole pack, with an explicit "save anyway".
5. **Per-track undo and history (M).** Fault 2, with merged steps and a visible history list.
6. **Backups and autosave (M).** Rotating timestamped backups, autosave every N minutes to
   `tracks/.autosave/` (the original had this), and a "Recover" dialog.
7. **Repair on open (M).** Bring `repair_mrg_corpus.mjs` recovery into the editor (wrapped point
   counts, the extra-NUL directory variant, empty levels, unfinishable flags) as an explicit
   "Repair pack" step that shows its changes.

### Priority 2 (editing power, mostly things the original had or users asked for)

8. **Multi-select (M).** Box select, Shift-click and select-to-end, then move, scale or flip the
   selection and delete a range. Copy and paste a run of nodes within a track or into another track.
9. **Shape tools (M).** Smooth the selection, simplify (fewer nodes within a tolerance), subdivide,
   straighten, and insert presets (ramp, hill, gap jump, staircase, wave). Keep deltas within int8
   where possible so files stay small (the original's "Shift: without limitation the length of line"
   suggests it capped segment length for this).
10. **Physics hints on the canvas (M).** Colour segments by slope, mark very short and very long
    segments, show gaps the bike must jump, mark points the engine drops, and draw the start drop
    height.
11. **Ghost of the last test ride (M).** Have the game post a trace (`getRenderSnapshot` every few
    steps) with `gd-editor-test-result`, and draw it over the track with the crash point marked.
    That turns "where did I crash" into one glance.
12. **Thumbnails and preview (M).** Small track pictures in the list and the Open dialog. The
    original had "Generation pictures tracks" and "Preview track".
13. **Tree view and moving tracks (M).** A pack tree (levels, then tracks) with drag-reorder,
    cross-level moves and multi-select delete ("Are you sure you want to delete %d track(s)?" in the
    original), plus "new track goes to the top or the end of the list" (an original option).
14. **Import and export (M).** "Add track from..." another pack (original), export or import a single
    track, and `.lev` import (original "Add *.lev"). See [lev-format.md](lev-format.md) for the
    clean-room note: *Track Red GD*'s 4 archived `.lev` samples are raw, headerless delta slices,
    while GD Track Editor's own `*.lev` layout remains unverified without GDTE samples or extracted
    `help.chm` pages.
15. **Search (S).** Filter the track list by name, and search names across all packs in the Open
    dialog.
16. **Test ride options (M).** Start from a chosen point, toggle the 3D view, slow motion, auto
    restart on crash, and "test the whole level" in sequence.
17. **Minimap (S).** A strip under the canvas with the whole track and the viewport box, click to
    jump.

### Priority 3

18. **Touch and tablet (M).** Pinch zoom, two-finger pan, bigger hit targets, and a long-press menu.
    The Android "Gravity Defied Editor" in `gravity-defied-forums/forums/4pda/372958.md` sold itself on a
    multi-touch UI with testing inside the editor.
19. **Colour schemes (S).** The original let users set background, line and node colours per mode.
20. **Interface languages (M).** The original shipped English, Russian, Czech, French, German and
    Italian.
21. **Sharing (L).** Publish a pack to the multiplayer server or a link, building on the existing
    `server/share.ts`.

## UX/UI proposals

- **Messages where the eye is.** Show errors next to the action that caused them (Save, Test) as a
  toast, and make `#st-msg` an `aria-live` region. Keep the status bar for coordinates.
- **Start and finish that explain themselves.** Draw the bike outline at the start with its
  clearance in units. Label the real flags "start flag (node 3)" and "finish flag (node 41)", and
  dim the raw finish line once it is placed. The forum threads show users fought with start and
  finish placement more than anything else (`gravity-defied-forums/forums/seclub/32755.md`,
  `gravity-defied-forums/forums/dinedi/dn320.md` posts 21-22 and 45).
- **Trackpad-friendly navigation.** Two-finger scroll pans and pinch (or Ctrl+wheel) zooms. Today any
  scroll zooms. Add Shift+wheel for horizontal pan and a "zoom to selection".
- **Live drag feedback.** Show the segment angle, length and node index next to the cursor while
  dragging, and outline in red a drag that would make the engine drop the node.
- **A calmer toolbar.** Group File, Edit and View into menus. Keep tools as an icon toolbar with
  tooltips that show shortcuts. Keep Test ride always visible on one row. Add a `?` shortcut sheet.
- **Track list.** Show an unsaved dot per track and a problem badge with a tooltip, plus point count
  and length. Support keyboard Up and Down, Enter to rename, and drag-reorder. Remember the selected
  track per level.
- **Inspector.** Add kept and dropped point counts, height range, steepest slope, longest gap, start
  clearance, and Fix buttons next to each issue.
- **Open dialog.** Thumbnails, track counts, sort by date, "Recent", and a clear "read-only, Save as
  makes a copy" note on archive entries.
- **Test dialog.** Inline errors, the selected bike and 3D view in the bar, pause when closed, and
  "Back to editor" returning focus to the canvas.
- **Dark mode.** The node, line, fill and start colours are hard-coded (`main.ts:245-283`); move them to CSS
  variables so dark mode has proper contrast.
- **Accessibility.** Proper roles for tools (`toolbar` with toggle buttons, or a `radio` group with
  `aria-checked`), tabs with `aria-controls`, a focusable `listbox` for tracks, visible focus rings,
  and keyboard-only node editing (select the next or previous node with `[` and `]`).

## Suggested order of work

1. **Stop losing or corrupting data:** raw name bytes (fault 3), file API origin check and body
   validation with backups (4), pre-save validation through `loadFromBuffer` (5), the wrong-node edit
   (6), committing fields before save (7), drafts per session (12), and visible load warnings (13).
2. **Make tracks rideable:** the spawn check, Fix start, the starter track and `fixFlags` (1), the
   finish snapping trap (15), the start marker hit order (14). Fix the same start bug in
   `GameLevel.repairedFlagPositions` and `repair_mrg_corpus.mjs`, then regenerate
   `archive/levels/repaired`.
3. **Make big packs usable:** per-track undo (2), the redo fix (16), and the refresh and redraw
   performance items.
4. **Tidy the test ride:** bike after Restart (8), records isolation and hiding the reset menu (9),
   inline errors (10), pause on close (11), and base paths (17).
5. **Then features:** Problems view, engine-in-the-loop hints and the ghost, multi-select and shape
   tools, thumbnails and the tree view, import and export, touch.
