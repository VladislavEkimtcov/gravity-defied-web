# gd-club.at.ua (uCoz "Клуб Gravity Defied TR") File Catalog Archive

Complete archive of the file catalog of **gd-club.at.ua** (also known as
`gd-club.ru`, "Клуб Gravity Defied TR"), a Russian *Gravity Defied* fan site
hosted on uCoz, active 2007–2011. Archived December 2026.

- Master manifest (per-entry metadata, download links, storage URLs, SHA-256,
  screenshots, dead-mirror provenance): [manifest.json](manifest.json)
- Binaries: not in the repo (see below); `manifest.json` names them `files/{entryId}_{originalStorageName}`
- New track packs: [catalog.json](catalog.json), [mrg/](mrg/)

## Why this archive needed a special approach

The site's registration is **permanently closed**: when the owner switched to a
paid uCoz plan, new signups were disabled, and the desktop template replaces
every download link with a *"register or log in"* notice for guests. No account
can be created, so the files were locked behind a registration catch-22.

The lock is only template-deep, however:

1. **The legacy PDA/WAP template leaks the links.** uCoz ships a parallel
   lightweight template at `/pda/...` that was never updated with the
   guest-lock. `https://gd-club.at.ua/pda/load/2-1-0-312` renders the same
   entry with a plain download link for anonymous guests.
2. **Download links are deterministic**: `/load/0-0-{n}-{entryId}-{slot}`
   (`n=0` uploaded file, `n=1` remote-URL file). They `301`-redirect to the
   real storage file under `/_ld/{bucket}/...`, which the server hands to
   anyone with no auth check.
3. Pre-uCoz-era entries link static files directly from their description
   bodies (`http://gd-club.at.ua/mods/*.jar`), harvestable from the same PDA
   pages.
4. uCoz wraps `.exe` downloads in a virus-warning confirmation page (a POST
   form with a `ses` token); confirming it yields the file.

No authentication bypass was involved — every URL fetched is publicly served
to guests; the desktop template simply chooses not to render the links.
Archiver: [../../scripts/archive_gd_club.mjs](../../scripts/archive_gd_club.mjs)
(resume-safe, ~1.5–2.5 s politeness delay, backoff on dropped connections).

## Contents

| | |
|---|---|
| Catalog entries archived | **378** (370 mods, 2 editors, 2 programs, 4 other) |
| Downloads | **379** files, **83.4 MiB**, all SHA-256-hashed in [manifest.json](manifest.json) |
| Track packs found in them | **512**, of which **268** are new to the archive, with **9,107** tracks not found anywhere else |
| Cover screenshots | **221**, in [../covers/gd_club/](../covers/gd_club/) (older 2007-era entries never had any) |
| Categories | `2` авторские моды, `3` редакторы, `4` программы, `5` другое |

Notable content: *Gravity Defied TOXIC Edition* (#312), the *GD Yu-Key*
v1.3–v7.0 series (#205–211), *GravityDefied Meds* with 5,203 tracks (#140),
the *GDTrackEditor v2.4 SE* track editor (#48), *Mrg Collector 1.0* (#29),
and every *BlackRacer/Bbeni/SpawN/Contra/Darius* release.

## Only what's new is kept

[../../scripts/catalog_gd_club.py](../../scripts/catalog_gd_club.py) takes every track pack out of the downloads
(JARs, and JARs inside `.zip`/`.rar` bundles) and compares it with the rest of the archive (gdtr.net, gdmod.ru,
dinedi.ru, motofan, and the game's own levels) twice: by the SHA-256 of the whole pack, and track by track, by
the track's geometry (start, finish and points, ignoring its name). Besides `levels.mrg` it also finds packs
under other names, such as the `levels.mrg.old` backups editors left inside 17 JARs, `trek.mx` in
*Gravity Defied MX* (#214), and `d1gger17_PRO.YPOBHU`.

| Packs found | |
|---|---|
| Already archived (same SHA-256) | 204 |
| New file, but every track is already archived | 30 |
| Repeats of another gd-club download | 10 |
| **New: kept in `mrg/`** | **268** (262 load as they are; the rest have repaired copies in `../repaired/gd_club_at_ua/`) |

- `catalog.json` — one entry per new pack: file, SHA-256, title, author, the site's level counts, tracks per
  league, `new_tracks` (tracks found nowhere else), page, the JARs it was found in, and its cover.
- `mrg/<entry id>.mrg` — the new packs (`<id>-N.mrg` when one download held several).
- `packs.json` — every pack found in every download, and which archive copy it matched.
- `mods.json` and `skins.json` — the inventory of code and assets in the mod JARs (below).

None of the downloads themselves are in the repo, not even the editors and tools: only the tracks, the cover
art and the mods' own pictures and sounds are. They are kept outside it under the same file names, and
`manifest.json` lists every one with its SHA-256, so they can be checked and the scripts rerun.

The packs with the most new tracks: *GD Anton (Sbornik)* (274), *Gravity Defied Белорусские Дороги* by PIKE
(267), *GD - Bbeni v7.0* (161), and *GD-Buchasty mod*, *GD by MIKE* and *Gravity Defied Real Hills* (150 each).

## Code and assets in the mods

[../../scripts/inventory_mod_jars.py](../../scripts/inventory_mod_jars.py) lists what each of the 441 JARs in the
downloads changes, in `mods.json`, the same way `../dinedi_ru/mods.json` does. A file is *custom* when its
bytes occur in at most 2 of the 845 gd-club and dinedi.ru JARs together, so stock files from any original build
don't count. It is *novel* when it's custom and no dinedi.ru JAR or skin, and no gdmod.ru skin, has the same
bytes.

| | JARs |
|---|---|
| Novel images | 298 (287 with their own splash screen or logo) |
| Novel code (class files) | 172 |
| 5 or more novel classes | 18 |
| Novel music or sound (`.mid`, `.mp3`, `.amr`) | 12 |
| Neither novel images nor novel code: track packs only | 129 |

**Skins.** `skins.json` lists 148 novel bike and rider image sets from 142 mods, under the game's own file names
(`sprites.png`, `helmet.png`, `bluebody.png`, `bluearm.png`, `blueleg.png`, `engine.png`, `fender.png`,
`wheel.png`). 127 of them match the sizes of `src/assets/` exactly, so they can be swapped in file by file. The
images are in `archive/museum/files/`; `archive/museum/mods.json` says which mod has which.

**Code mods** with 5 or more novel classes: *Gravity Defied: Mega Pack* (#14) and *8 модов Gravity Defied TR в 1*
(#17), which bundle several mods each (108 classes); *GDTR 2: Remix* (#46, 53); *GravityDefied2-Reprise (beta)*
(#32, 40); *GD championship v1.3* (#45, 25); *Gravity Defied EX* (#318, 8); *Master Pro v3.2* (#325, 7);
*^GrDeFun^* (#121), *GDK-3* (#286) and *GDK-IV* (#287) (6 each); and with 5: *Grova Mega Party RemiX* (#119),
*GravityDefied kosmos* 1 and 2 (#184, #185), *GD by Mobile-centeR* (#190), *Gravity Defied "Мото" 1.5* (#256),
*Gravity Defied Hard* (#58) and *Grava Parkour* (#69). Changing 1–2 classes is usually edited text; 15 JARs
also carry Russian translation files (`*.rus`).

## Known losses (not recoverable from the live site)

| Entry | Title | Reason |
|---|---|---|
| #4 | GRAVITY NEFTEYGANSK by ZioN | Only link was a remote JAD on `tracers.ru` — host dead |
| #37 | GD Pro Street | File deleted from catalog (empty download section) |
| #42 | Gravity Defied Pike Edition 2 (3 версии!) | File deleted from catalog |

Entries #19, #397, #402, #409, #411 have their main JAR archived, but their
secondary `0-0-1` remote-URL JAD links pointed at 2008-era wap mirrors
(`gd-cent.ucoz.ru`, `soft4se.org.ua`, `gravitudefied.wen.ru`, `gd-mishany.at.ua`,
`moob.in`) that are dead today — recorded as `error` provenance in the manifest.

## Technical notes

- uCoz sets a `2gd-clubpda=1` cookie after any `/pda/` visit, which makes the
  site serve the PDA template for *every* URL, including desktop ones — the
  archiver fetches desktop pages cookie-free to reach the screenshot links.
- Some entries appear twice in the crawl (the PDA sidebar's "Последний мод"
  link); the manifest is deduplicated by entry ID.
- The site throttles aggressively: bursts of ~700+ requests lead to connection
  drops and temporary IP blocks. The archiver backs off exponentially and is
  resume-safe via the manifest.
