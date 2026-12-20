# gd-club.at.ua (uCoz "Клуб Gravity Defied TR") File Catalog Archive

Complete archive of the file catalog of **gd-club.at.ua** (also known as
`gd-club.ru`, "Клуб Gravity Defied TR"), a Russian *Gravity Defied* fan site
hosted on uCoz, active 2007–2011. Archived December 2026.

- Master manifest (per-entry metadata, download links, storage URLs, SHA-256,
  screenshots, dead-mirror provenance): [manifest.json](manifest.json)
- Binaries: [files/](files/) — `{entryId}_{originalStorageName}`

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
| Binaries downloaded | **379** files, **83.4 MiB** (`.jar`/`.zip`/`.rar`/`.exe`/`.thm`), all SHA-256-hashed in the manifest |
| Screenshots | **221** entry screenshot PNGs (older 2007-era entries never had any) |
| Categories | `2` авторские моды, `3` редакторы, `4` программы, `5` другое |

Notable content: *Gravity Defied TOXIC Edition* (#312), the *GD Yu-Key*
v1.3–v7.0 series (#205–211), *GravityDefied Meds* with 5,203 tracks (#140),
the *GDTrackEditor v2.4 SE* track editor (#48), *Mrg Collector 1.0* (#29),
and every *BlackRacer/Bbeni/SpawN/Contra/Darius* release.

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
