# gd-club.at.ua (uCoz "Клуб Gravity Defied TR") File Catalog Archive

Complete archive of the file catalog of **gd-club.at.ua** (also known as
`gd-club.ru`, "Клуб Gravity Defied TR"), a Russian *Gravity Defied* fan site
hosted on uCoz, active 2007–2011. Archived December 2026.

- Master manifest (per-entry metadata, download links, storage URLs, SHA-256,
  screenshots, dead-mirror provenance): [manifest.json](manifest.json)
- Binaries: [files/](files/) — `{entryId}_{originalStorageName}` (editors and tools only; see below)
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
- `files/` — only the non-mod downloads: the *GDTrackEditor v2.4 SE* (#48) and *Gravity Edit Mobile* (#13)
  editors, *Mrg Collector* (#29), the PHP source of an online mod builder (#328), *Bitmap Font Editor* (#329), the SE phone
  theme (#35), *Cheats Gravity Edition* (#38) and the Counter-Strike map (#68). The mod downloads themselves
  aren't kept in the tree: everything worth keeping was extracted, and they are still in git history (commit
  `af336b9`) and listed with their SHA-256 in `manifest.json`. Skins and code changes in them haven't been
  extracted yet.

The packs with the most new tracks: *GD Anton (Sbornik)* (274), *Gravity Defied Белорусские Дороги* by PIKE
(267), *GD - Bbeni v7.0* (161), and *GD-Buchasty mod*, *GD by MIKE* and *Gravity Defied Real Hills* (150 each).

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
