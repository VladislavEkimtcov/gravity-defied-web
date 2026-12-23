# `.lev` format note (clean-room)

> [!NOTE]
> Written to resolve the open documentation gap noted in [track-builder-review.md](track-builder-review.md) (`- .lev import: the format is undocumented in the archive, so it needs a clean-room format note first`).
> No executable (`.exe`) binary was opened, executed, or disassembled for this note.

## Summary

The archive contains **two separate references to `*.lev`**, and **no written specification** for either:

1. **Four sample `.lev` files from *Track Red GD*** (`archive/levels/motofan/attachments/117845_Track_Red_GD.rar`, files dated 2007-03-16). Byte-for-byte comparison shows they are **raw, headerless slices of the `.mrg` track delta stream** from the bundled original Codebrew `levels.mrg` — with no track name, start/finish coordinates, point count, or initial `(x0, y0)` point, and with three slicing discrepancies around `0xFF` bytes and 9-byte absolute escapes.
2. **GD Track Editor's `Add *.lev` menu item** (`archive/levels/motofan/attachments/220935_1_gdtrackeditor.rar` and `193121_PeDaKTOP.rar`, July 2007). No sample `.lev` files from GD Track Editor are present in the archive, and its `help.chm` could not be extracted in this environment. **Do not assume** GD Track Editor's `.lev` layout is the same as *Track Red GD*'s raw slices.

Until genuine GD Track Editor `.lev` samples (or its extracted `help.chm` pages) are examined, single-track import/export in the Track Builder should continue to use single-track `.mrg` files (`singleTrackPack` in [src/editor/mrg.ts](../src/editor/mrg.ts)).

---

## Archive evidence checked

All `.rar`/`.zip` archives under `archive/levels/motofan/attachments/` were listed, and all text files under `archive/` were searched for `.lev`, `*.lev`, `LevFile`, `GDTrackEditor`, `Track Red`, and related Russian/English terms.

| Source | Date | What it contains about `.lev` |
|---|---|---|
| `archive/levels/motofan/attachments/117845_Track_Red_GD.rar` (posted in `gravity-defied-forums/forums/motofan/139850.md`, post 120) | 2007-03-16 (posted 2007-04-04) | Contains `Track Red GD/levels.mrg` (original 5,123-byte pack), `Project1.exe` (not inspected), and **4 `.lev` files**: `Intro.lev`, `Shorty.lev`, `Slope.lev`, `Crackle.lev`. |
| `archive/levels/motofan/attachments/158781_GDTrackEditor.rar` (v2.0) | 2007-04-17 | Contains `мануал.txt` and `levels.mrg.old`. **No mention of `.lev`.** |
| `archive/levels/motofan/attachments/220935_1_gdtrackeditor.rar` | 2007-07-13 | `lang/english.lng` line 5: `Add *.lev` (`lang/russian.lng` line 5: `Добавить *.lev`). `opt.ini` has `[Options] LevFile=0`. **No `.lev` sample files.** `help.chm` is ITSS/LZX-compressed (not extracted; see below). |
| `archive/levels/motofan/attachments/193121_PeDaKTOP.rar` | 2007-07 | Same build as `220935_1_gdtrackeditor.rar`: `help.chm` SHA-256 is identical (`8c7fccd9cacf867135f8f41ac4043757261dff42a7879085984e10a76053f811`), and `lang/english.lng` is identical. **No `.lev` sample files.** |
| `gravity-defied-forums/forums/dinedi/dn190.md`, post 1 | 2008-08-15 | Feature list for GDTE v2.0–2.4 includes `8. поддержка файлов *.lev;` ("support for `*.lev` files"). **No format details.** |
| Remaining archives in `archive/levels/motofan/attachments/` | — | **No other `.lev` files** exist in any archive attachment. |

### `help.chm` status

The ITSS/CHM directory in `220935_1_gdtrackeditor.rar` (and `193121_PeDaKTOP.rar`) lists these HTML topics:

- `/about.htm`
- `/edittrack.htm`
- `/gdmods.htm`
- `/interface.htm`
- `/newtrack.htm`
- `/usloviya.htm`
- `/whatnew.htm`
- `/TOC.hhc`, `/Index.hhk`

No CHM extractor (`extract_chmLib`, `7z`, `pychm`, etc.) is installed in this environment, so the compressed HTML bodies were not read. There are no uncompressed occurrences of `lev` in the raw `.chm` file bytes.

### Unrelated formats

Forum threads also mention newer, unrelated single-track formats that must not be confused with `.lev`:

- **`.mrg`** — the canonical big-endian multi-track pack format (see [handbook_mrg.md](../archive/levels/gdtr_net/handbook/handbook_mrg.md) and [src/editor/mrg.ts](../src/editor/mrg.ts)).
- **`.gdlvl` / `GDLEVEL`** — used by later Android/C# editors (`gravity-defied-forums/forums/4pda/372958.md`, `gravity-defied-forums/forums/dinedi/dn674.md`).
- **`.json` / `.gdtrack.json`** — used by newer Android and desktop ports (`gravity-defied-forums/forums/4pda/579989.md`).

---

## Byte-level analysis of the *Track Red GD* `.lev` samples

### Reference pack

`Track Red GD/levels.mrg` is byte-for-byte identical to [src/assets/levels.mrg](../src/assets/levels.mrg):

- **Size:** 5,123 bytes
- **SHA-256:** `d8eb402f0bcfc4c09610104c300bd72a8c3b685d372d9328d0734807cae8e0cd`

For reference, each track block in an `.mrg` file has this big-endian layout (from [src/editor/mrg.ts](../src/editor/mrg.ts#L4-L16)):

```text
Offset  Size  Field
+0      1     marker (0x33 in original packs; 0x32 means 20 extra bytes follow)
+1      4     startX (int32, engine units = point units * 8192)
+5      4     startY (int32, engine units)
+9      4     finishX (int32, engine units)
+13     4     finishY (int32, engine units; ignored by engine)
+17     2     pointCount (int16)
+19     4     x0 (int32, file units)
+23     4     y0 (int32, file units)
+27     var   delta body: pointCount - 1 entries, each either:
                - int8 dx, int8 dy (when dx != -1), or
                - int8 -1 (0xFF), int32 absX, int32 absY (9 bytes total)
```

### Exact match against `levels.mrg`

Every `.lev` file in `117845_Track_Red_GD.rar` occurs verbatim as a single contiguous byte slice inside the corresponding track block of `levels.mrg`:

| File | `.lev` size | SHA-256 (prefix) | `.mrg` track range `[start..end)` | `pointCount` | `p0` | Escape points (`dx == -1`, track-rel) | `.lev` slice (track-rel) | Diff vs. delta body `[27..end)` |
|---|---:|---|---|---:|---|---|---|---|
| `Intro.lev` | 88 B | `794814b3609c9728` | `[377..492)` (115 B) | 45 | `(-380, 136)` | none | `[27..115)` (`404..492`) | exact (`+0` / `+0`) |
| `Shorty.lev` | 84 B | `0b15f649d241db4b` | `[492..604)` (112 B) | 40 | `(-438, -7)` | point 39 at `[103..112)`: `(721, -13)` | `[27..111)` (`519..603`) | start `+0`, **end `-1` B** (missing trailing `0xF3`) |
| `Slope.lev` | 162 B | `6685f0eba18a6676` | `[604..802)` (198 B) | 83 | `(-1002, -505)` | point 1 at `[27..36)`: `(-851, -537)` | `[36..198)` (`640..802`) | **start `+9` B** (missing `ff fffffcad fffffde7`), end `+0` |
| `Crackle.lev` | 102 B | `3a2ba1bc70f0eade` | `[802..929)` (127 B) | 51 | `(-640, -44)` | none | `[25..127)` (`827..929`) | **start `-2` B** (includes trailing `0xFFD4` of `p0.y`), end `+0` |

### Observations

1. **No header or metadata.** None of the four files includes a magic marker, track name, start/finish position, `pointCount`, or initial `(x0, y0)` coordinate.
2. **Every discrepancy touches `0xFF` / absolute escapes:**
   - `Intro.lev` has no `0xFF` in `p0` and no `dx == -1` escape; it matches the exact 88-byte delta body (`44` signed `(dx, dy)` pairs).
   - `Shorty.lev` ends with the 9-byte escape `ff 000002d1 fffffff3` (`(721, -13)`), and the final byte `0xF3` is truncated, leaving `ff 000002d1 ffffff` (8 bytes).
   - `Slope.lev` begins with the 9-byte escape `ff fffffcad fffffde7` (`(-851, -537)`) as point 1; that entire 9-byte entry is omitted, leaving 81 `(dx, dy)` pairs starting at point 2.
   - `Crackle.lev` starts 2 bytes early inside `p0.y` (`0xFFFFFFD4` = `-44`), so its first two bytes are `0xFF 0xD4`. Reading those as an `.mrg` escape would consume the next 8 bytes (`30 f4 28 ff 41 09 14 07`) as a bogus absolute coordinate and desync the rest of the stream.
3. **All four lengths are even** (`88`, `84`, `162`, `102`), which suggests the files were sliced/stored as pairs of bytes (possibly manually ripped from `levels.mrg` rather than serialized from a structured encoder). Note that `Intro.lev` and `Slope.lev` still contain `0xFF` at *odd* offsets (where `dy = -1`), not even offsets.
4. **Relationship to GD Track Editor is unverified.** *Track Red GD* (`Project1.exe`, March 2007) predates `GDTrackEditor v2.0` (April 2007, which did not yet mention `.lev`) and the July 2007 `GDTrackEditor` build (which added `Add *.lev` and `LevFile=0`). Because the `.lev` format of *Track Red GD* omits `name`, `startX`/`startY`, `finishX`/`finishY`, `pointCount`, and `x0`/`y0`, it is not self-contained enough to round-trip a full track. GD Track Editor's own `.lev` format may well be a different (headered) layout.

---

## Guidance for Track Builder `.lev` import

Because the archive does not document GD Track Editor's `.lev` format, the Track Builder should **not** advertise full `.lev` compatibility yet. Two concrete paths forward:

1. **Before implementing GD Track Editor `.lev` import:**
   - Obtain at least one `.lev` file exported directly by GD Track Editor v2.x/2.4 SE (not *Track Red GD*), or
   - Extract `/whatnew.htm`, `/interface.htm`, and `/newtrack.htm` from `220935_1_gdtrackeditor.rar`'s `help.chm` (without opening `gdtrackeditor.exe`) to check whether the manual describes `*.lev`.
2. **If adding best-effort import for *Track Red GD*-style raw delta streams:**
   - Treat the input as **geometry only** starting at `(0, 0)`, then warn the user that name, start/finish, and origin were not present in the file.
   - Derive the track name from the filename, place start/finish flags using the track's endpoints, run `fixStart` (from [src/editor/mrg.ts](../src/editor/mrg.ts)) so the rider spawns cleanly above the ground, and validate with `checkedIssues` (from [src/editor/engine.ts](../src/editor/engine.ts)).
   - Guard against both observed quirks from the samples:
     - **Truncated trailing `0xFF` escape** (as in `Shorty.lev`): when fewer than 8 bytes remain after `dx == -1`, stop decoding with a warning instead of reading past EOF.
     - **Leading/stray `0xFF` escape** (as in `Crackle.lev`): if interpreting `0xFF` at offset 0 as an absolute jump fails validation (e.g., remaining bytes misalign or produce out-of-range coordinates outside `-32768..32767`), fall back to skipping the 2-byte prefix or decoding as plain `(int8 dx, int8 dy)` pairs and surface a warning so the user can inspect the result.
   - Do **not** reject even-length files with no header, because `Intro.lev`, `Shorty.lev`, `Slope.lev`, and `Crackle.lev` are all raw byte streams with no magic bytes.
