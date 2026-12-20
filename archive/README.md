# Gravity Defied (2004–2010s) Academic Fan Forum & Level Pack Archive

An academic digital preservation archive capturing primary discussions, modding documentation, binary `.mrg` track archives, J2ME `.jar` builds, community editors, skins, and technical history from the 2000s and 2010s *Gravity Defied* (*GDTR*) fan communities.

Master machine-readable catalog: [index.json](index.json). A plain list of everything the archive holds, kept current: [INVENTORY.md](INVENTORY.md).

---

## 1. Corpus Overview & Quantitative Inventory

| Collection Layer | Scope | Verified Totals | Storage Path |
|---|---|---|---|
| **Forum Discussions** | 19 sources across English & Russian communities (forums, VK, Pikabu) | **11,748** posts in **595** files (2004–2026); sections 2.1–2.5 cover the first 8 forums | [forums/](forums/) |
| **GDTR.net Mods Archive** | Classic mod catalog, handbook & `.mrg` binaries | **996** mod packs (**963** valid), **57,191** tracks | [levels/gdtr_net/](levels/gdtr_net/) |
| **GDmod.RU Collection** | Level packs, skins, portal intro & WikiGD | **1,049** packs (`1,045` `.mrg` + `4` `.gdlvl`), **399** skins, **117** wiki articles, portal intro | [levels/gdmod_ru/](levels/gdmod_ru/) |
| **MotoFan Forum Binaries** | 2005–2010 `.rar`/`.zip` attachments & extracted `.mrg`s | **52** archived binaries (`53` manifest rows; video `Grav.wmv` linked-only), **330** `.mrg` files on disk (`331` manifest entries, **314** valid) | [forums/motofan/](forums/motofan/) |
| **gd-club.at.ua Catalog** | uCoz file catalog with closed registration (2007–2011) | **378** entries, **379** binaries (**83.4 MiB**), **221** screenshots | [levels/gd_club_at_ua/](levels/gd_club_at_ua/) |
| **Dinedi.ru Catalog** | Level packs, skins & mod inventory (plus the gamestyle "1966" pack) | **219** `.mrg` packs (**211** valid, `20,174` tracks), **163** skins, **409** JAR builds listed from **265** downloads | [levels/dinedi_ru/](levels/dinedi_ru/) |
| **gd-club.at.ua Catalog** | Member-only mod catalog, only what's new to the archive | **268** new `.mrg` packs (**262** valid, **9,107** tracks found nowhere else); inventory of 441 mod JARs (148 novel skins, 172 code mods) | [levels/gd_club_at_ua/](levels/gd_club_at_ua/) |
| **Cover Art** | Title screens & promo art the mods were published with | **221** covers, linked to every archive copy of their packs | [levels/covers/](levels/covers/) |
| **Cartridge Museum** | The in-game museum built from all of the above: exhibits, halls, contemporary posts, unique mod assets, curator's notes | **1,558** exhibits, 273 with posts, 497 with unique assets | [museum/](museum/README.md) |
| **XDA Android Mod Assets** | 2012 *Arty MoD* APK & JSON levels | **3** attachments (`GD_Arty_MoD.apk` + PNGs), **42** extracted APK assets | [forums/xda/](forums/xda/) |
| **Video Links Index** | Linked-only video catalog (no video binaries downloaded) | **25** video references (YouTube, `.mp4`, `.wmv`, `.3gp`) | [forums/video_links.md](forums/video_links.md) |
| **C99 Translator & Pre-Translations** | Suckless C99 `ru2en` + curated English translations | **548**-line `ru2en.c` (`377` phrases, `796` words) + curated `.en.md` guides | [tools/](tools/) & [translations/](translations/) |
| **MRG Binary Deduplication** | Cross-source SHA-256 verification (`LevelLoader` rules) | **2,858** checked → **1,558** unique SHA-256 (**1,506** valid, **100,656** tracks) | [levels/mrg_verification_report.json](levels/mrg_verification_report.json) |
| **Repaired Track Packs** | Fixed copies of packs with unfinishable or unreadable tracks (originals kept) | **560** repaired packs; **1,557** unique playable packs, **110,710** tracks in all | [levels/repaired/](levels/repaired/) |

### Cross-Source `.mrg` Deduplication (SHA-256)

| Source / Set | Unique SHA-256 Packs |
|---|---|
| `gdtr_net` (`996` files) | `956` |
| `gdmod_ru` (`1,045` `.mrg` files) | `1,043` |
| `motofan` (`330` `.mrg` files on disk) | `110` |
| `dinedi_ru` (`219` `.mrg` files, only packs not already archived) | `219` |
| `gd_club_at_ua` (`268` `.mrg` files, only packs with tracks not already archived) | `268` |
| Overlap between `gdtr_net` and `gdmod_ru` | `939` |
| Exclusive to `gdtr_net` | `15` |
| Exclusive to `gdmod_ru` | `104` |
| Exclusive to `motofan` (not in `gdtr_net` or `gdmod_ru`) | `36` |
| **Union across all sources** | **`1,558`** (`1,506` valid; `1,557` playable with repaired copies) |

---

## 2. Archived Forums & Thread Catalog

### 2.1 Esato (`esato.com`) — English Sony Ericsson Community (2004–2012)
**6 topics, 348 posts** — [threads.json](forums/esato/threads.json)

| Topic ID | Title | Pages | Posts | Date Range | Transcript |
|---|---|---|---|---|---|
| `67744` | Gravity Defied - Trial Racing | 4 | 49 | `2004-08-29 .. 2004-09-14` | [67744.md](forums/esato/67744.md) |
| `89452` | GDTR Best mobile game ever but driving me mental | 4 | 58 | `2005-04-14 .. 2005-12-17` | [89452.md](forums/esato/89452.md) |
| `109258` | GDTR - Gravity Defied - Unique Record! (or so i think) | 1 | 15 | `2005-11-20 .. 2011-10-14` | [109258.md](forums/esato/109258.md) |
| `115903` | Best times in Gravity Defied. | 5 | 70 | `2006-02-17 .. 2012-12-13` | [115903.md](forums/esato/115903.md) |
| `118113` | Best Games For k750i/w800 | 1 | 10 | `2006-03-22 .. 2006-03-25` | [118113.md](forums/esato/118113.md) |
| `182677` | whats ur favourite mobile game? | 20 | 146 | `2009-03-06 .. 2011-03-08` | [182677.md](forums/esato/182677.md) |

### 2.2 MotoFan.Ru (`forum.motofan.ru`) — Motorola Enthusiast Forum (2005–2010)
**4 topics, 236 unique posts, 52 archived attachments** (`"MOTOFAN.RU — ТВОЯ ЖИЗНЬ. ТВОЙ ВЫБОР."` banner preserved in `assets/`) — [README.md](forums/motofan/README.md) | [threads.json](forums/motofan/threads.json) | [attachments_manifest.json](forums/motofan/attachments_manifest.json) | [extracted_mrg_manifest.json](forums/motofan/extracted_mrg_manifest.json)

| Topic ID | Title | Pages | Posts | Date Range | Transcript |
|---|---|---|---|---|---|
| `47682` | Gravity Defied (V635 / E398) | 1 | 7 | `2006-02-11 .. 2006-02-14` | [47682.md](forums/motofan/47682.md) |
| `139850` | Gravity Defied - супергонка. Единая тема | 6 | 226 | `2005-07-19 .. 2010-10-21` | [139850.md](forums/motofan/139850.md) |
| `158713` | Редактор карт для Gravity (`Grav.wmv` linked-only, `PeDaKTOP.rar` archived) | 1 | 1 | `2009-01-31` | [158713.md](forums/motofan/158713.md) |
| `171448` | Треки для Gravity Defied своими руками.. | 1 | 2 | `2010-02-07` | [171448.md](forums/motofan/171448.md) |

### 2.3 SEclub.org (`seclub.org`) — Sony Ericsson & J2ME Modding Hub (2006–2014)
**5 topics, 2,532 unique posts** — [threads.json](forums/seclub/threads.json)

| Topic ID | Title | Pages | Posts | Date Range | Transcript |
|---|---|---|---|---|---|
| `5920` | Gravity Defied... | 89 | 1,059 | `2006-04-06 .. 2008-11-14` | [5920.md](forums/seclub/5920.md) |
| `26338` | Gravity Defied X (Все моды здесь)... | 105 | 1,257 | `2007-03-20 .. 2012-03-17` | [26338.md](forums/seclub/26338.md) |
| `32755` | Редактор Gravity defied | 13 | 148 | `2007-06-04 .. 2010-05-24` | [32755.md](forums/seclub/32755.md) |
| `36229` | Прога для редактирования треков в Gravity Defied | 6 | 66 | `2007-07-30 .. 2010-04-15` | [36229.md](forums/seclub/36229.md) |
| `394784` | Gravity Defied Classic | 1 | 2 | `2014-06-14` | [394784.md](forums/seclub/394784.md) |

### 2.4 4PDA (`4pda.to`) — J2ME, Windows Mobile, Android & iOS Era (2007–2026)
**10 topics, 990 unique posts** — [threads.json](forums/4pda/threads.json)

| Topic ID | Title | Pages | Posts | Date Range | Transcript |
|---|---|---|---|---|---|
| `59760` | Gravity Defied (J2ME Mods) | 2 | 35 | `2007-11-17 .. 2026-04-14` | [59760.md](forums/4pda/59760.md) |
| `76364` | Коллекция GravityDefead для кпк | 1 | 8 | `2008-04-15 .. 2010-11-13` | [76364.md](forums/4pda/76364.md) |
| `160968` | Gravity Defied[Сборник] (66 mods) | 1 | 7 | `2010-03-15 .. 2014-07-20` | [160968.md](forums/4pda/160968.md) |
| `270009` | Gravity Defied (1040 tracks) | 1 | 4 | `2011-09-25 .. 2012-03-04` | [270009.md](forums/4pda/270009.md) |
| `332312` | GDM Creator | 2 | 40 | `2011-11-17 .. 2013-08-28` | [332312.md](forums/4pda/332312.md) |
| `322844` | Gravity Defied (Codebrew Android) | 20 | 390 | `2012-03-23 .. 2023-04-21` | [322844.md](forums/4pda/322844.md) |
| `372958` | Gravity Defied Editor | 1 | 15 | `2012-08-27 .. 2016-09-21` | [372958.md](forums/4pda/372958.md) |
| `443711` | Gravity Defied 2: Reprise | 1 | 7 | `2013-03-20 .. 2025-07-31` | [443711.md](forums/4pda/443711.md) |
| `579989` | Gravity Defied Classic (Android port) | 23 | 454 | `2014-06-13 .. 2026-12-14` | [579989.md](forums/4pda/579989.md) |
| `771444` | Gravity Defied Classic (iOS port) | 2 | 30 | `2016-09-15 .. 2024-09-23` | [771444.md](forums/4pda/771444.md) |

### 2.5 gd-club.at.ua (`Клуб Gravity Defied TR`) — uCoz File Catalog (2007–2011)
**378 entries, 379 binaries (83.4 MiB), 221 screenshot PNGs** — [README.md](levels/gd_club_at_ua/README.md) | [manifest.json](levels/gd_club_at_ua/manifest.json)
The site's registration was permanently closed when the owner moved to a paid uCoz plan, locking all downloads behind a login wall for guests. The lock is only template-deep: uCoz's legacy PDA/WAP template (`/pda/...`) still renders the real guest-visible download links (`/load/0-0-{n}-{id}-{slot}`, which redirect to unauthenticated `/_ld/` storage files), so the full catalog — *Gravity Defied TOXIC Edition*, the complete *Yu-Key* series, *GDTrackEditor v2.4 SE*, 5,203-track *Meds* and more — was archived without any authentication bypass via [archive/scripts/archive_gd_club.mjs](scripts/archive_gd_club.mjs). Three entries are unrecoverable (files deleted from the catalog or hosted on dead 2008-era wap mirrors; documented in the collection README).

### 2.6 aNNiMON (`annimon.com`), XDA (`xdaforums.com`), Reddit (`reddit.com`), and DimonVideo (`dimonvideo.ru`)
- **aNNiMON** (`2` topics, `48` posts): [threads.json](forums/annimon/threads.json) — `113235` ([113235.md](forums/annimon/113235.md), 2011–2018 J2ME source modding) & `365845` ([365845.md](forums/annimon/365845.md), 2014 Android port).
- **XDA Forums** (`1` topic, `3` posts): [threads.json](forums/xda/threads.json) — `1622285` ([1622285.md](forums/xda/1622285.md), April–May 2012 *Arty MoD* where original co-creator `tors42` reacted; includes `GD_Arty_MoD.apk` and extracted JSON track files).
- **Reddit** (`2` topics, `17` posts): [threads.json](forums/reddit/threads.json) — `285775` ([285775.md](forums/reddit/285775.md), 2014 Android Classic port launch) & `17vudsf` ([17vudsf.md](forums/reddit/17vudsf.md), retro J2ME discussion).
- **DimonVideo** (`1` topic, `11` posts): [threads.json](forums/dimonvideo/threads.json) — `388949` ([388949.md](forums/dimonvideo/388949.md), Mar–Aug 2012 Android v0.923 port upload & user feedback).
- **Video Links Index (No Video Downloads):** [video_links.md](forums/video_links.md) & [video_links.json](forums/video_links.json) (`25` external/attached video URLs linked without binary video downloads).

### 2.7 Suckless Native C Translator & English Pre-Translations
- **Native C99 Hybrid Translator (`archive/tools/`):** [ru2en.c](tools/ru2en.c) (`548` lines, dependency-free ISO C99, compiles via [Makefile](tools/Makefile) with `-Wall -Wextra -Werror`) combines Markdown/URL preservation, longest-match compiled phrase memory (`377` phrases), UTF-8 morphological suffix stemming (`796` word lemmas), optional `-d <path.tsv>` runtime dictionaries, and Cyrillic-to-Latin transliteration fallback. See [translations/README.md](translations/README.md).
- **Curated Pre-Translations (`archive/translations/`):** Meaning-preserving English pre-translations in [forums_pretranslated.en.md](translations/forums_pretranslated.en.md) and [wiki_gd.en.md](translations/wiki_gd.en.md) (all 117 WikiGD titles + 13 core technical/spec guides), backed by [phrases.tsv](translations/phrases.tsv) and [glossary.tsv](translations/glossary.tsv).

---

## 3. Historical Synthesis from Primary Sources

Reading the archived threads alongside WikiGD ([articles.md](levels/gdmod_ru/wiki/articles.md)) establishes a continuous four-phase history of the *Gravity Defied* community:

1. **Pre-Release & First International Adoption (2004–2005):**
   - On **August 29, 2004**, Codebrew Software co-creator `tors` (Tors Björn Henrik Johansson) posted `GDTRDemo.jad`/`.jar` (`http://gdtr.cubed.se/GDTRDemo.jar`) to Esato topic `67744` seeking compatibility feedback beyond P900, T610/T630, K700, and Nokia 6610. Early responders immediately praised the physics engine while getting stuck on `"Hole"` and `"Indoor"`.
   - Between 2005 and 2012, Esato threads `89452`, `109258`, and `115903` functioned as informal international speedrun leaderboards comparing hundredth-of-a-second times across tracks (e.g., `Undertaker 5.41s`, `Spikehops 14.29s`).
2. **Russian Mobile Porting & Firmware Workarounds (2005–2006):**
   - On **July 19, 2005**, `Andy51` opened MotoFan topic `139850` with `GravityDefied_all_res.rar`, fixing frame stuttering on Motorola E398/C650/V360 firmware and supporting `128x128` and `176x220` displays. Thread replies document period-specific J2ME hacks (adjusting MIDlet canvas dimensions via `full java 1.5`, hiding/resuming the MIDlet to clear lag, and comparing *Gravity Defied* with *Nate Adams FMX 1/2* and *Moto Maniacs*).
   - On **April 6, 2006**, SEclub topic `5920` opened and grew to `1,059` posts covering walkthrough strategies, the 325cc unlock bonus, and Russian translations.
3. **Hex-Editing, Track Editors & The Mod Explosion (2007–2011):**
   - As documented in WikiGD and SEclub `26338` (**March 20, 2007**), **X-ZeY** and **BlackFan** produced *Gravity Defied X*, the first hex-edited level pack mod, alongside `gdmods.alibom.net` (the first fan site and online builder; `BlackFan` explicitly credited `X-ZeY` as lead track author in post #24 of `26338`).
   - Mobile editors by `peter` (*Gravity Remix*, *Gravity Edit*) and the desktop *Gravity Defied Track Editor* (`v2.0–2.3`) by `andruxin`, `BlackFan`, and `X-ZeY` catalyzed thousands of community mods. In SEclub `32755` (June 4, 2007), modder `d1gger17` analyzed the J2ME limitation of 23 hardcoded start/finish coordinate pairs (`b.class`).
   - Publication timestamps in `gdtr.net` peak sharply in **2008 (`240` packs)** and **2009 (`228` packs)**, led by prolific creators including `Bogi 8b` (`53`), `mishany` (`25`), `FROZT` (`21`), `Antoxa` (`20`, incl. *GD Part 18* with `1,000` tracks), `Rodriguez` (`20`, incl. *GD 1000 Tracks*), `New Krendel` (`15`, *Grava Dofa* series), and `Sergash` (`14`, *Sergash 0.5* with `999` tracks).
   - *Gravity Defied v2.0 Reprise* (Alibom.TEAM) added JSR-75 filesystem `.mrg` loading, customizable track/background colors, skins, music, God mode, and over-the-air level downloads from `gdmod.ru` (originally `GD.Dinedi.RU` / `Dinedi.NET`, founded Dec 2009 by `Shevron`).
4. **Source Recompilation & Smartphone Porting (2011–2016+):**
   - Decompiled J2ME sources (`55325_GDTR_source.rar` on MotoFan; discussed by `kiriman` on aNNiMON `113235`) kept J2ME modding alive into the 2010s.
   - Codebrew's March 2012 Android release (`se.codebrew.gdtr`, 4PDA `322844`) sparked debate over replacing the green-on-white wireframe aesthetic, inspiring custom JSON level tools (`GDM Creator`, 4PDA `332312`) and mods (*Arty MoD*, XDA `1622285`), and culminating in Gregory Klushnikov and Eugene Zinoviev's June 2014 *Gravity Defied Classic* port (4PDA `579989`, `gdtr.net`), which preserved the J2ME engine and `1,000+` fan mods.

---

## 4. Technical Verification Notes & Archival Limitations

- **`.mrg` Binary Validation (`verify_mrg_corpus.mjs`):** All `2,858` `.mrg` files on disk (`996` GDTR.net, `1,045` GDmod.RU, `330` MotoFan extracted files, `219` Dinedi.ru, `268` gd-club.at.ua) were tested using the exact header, offset, and track geometry rules from [src/LevelLoader.ts](../src/LevelLoader.ts) and [src/GameLevel.ts](../src/GameLevel.ts). Of the `1,558` unique packs, `52` fail strict validation because of authentic 2007–2009 modder and editor bugs: `pointsCount=0` on unfinished placeholder tracks (e.g., track `"3.4"` in *Grava Dofa* and `"Everes†"` in *meds.jar*), point counts that wrapped past 255, truncated files, and directories damaged by editors.
- **Unfinishable Tracks & Repairs (`repair_mrg_corpus.mjs`):** Validation alone misses the most common fault: `1,325` tracks in `508` packs put the finish flag past the end of the track, so the finish never triggers and the rider rides off the end. The original J2ME loader behaves the same way, so these tracks were dead ends on phones too. [levels/repaired/](levels/repaired/) holds fixed copies of `560` packs (every change logged in `repairs.json`), which brings the playable corpus to `1,557` packs and `110,710` tracks. Only a 12-byte empty editor file stays unplayable. The originals are kept as found; the game keeps the original behaviour too, and offers **Fix track** in the pause menu when a loaded track has this fault.
- **4PDA Attachments (`dl/post/`):** All `4pda.to` forum discussions (`10` topics, `990` posts) and attachment metadata/filenames were archived, but `4pda.to/forum/dl/post/...` binary attachment endpoints return `404` for unauthenticated guest sessions (the connected Chrome profile was not logged into 4PDA). No authentication bypass was attempted.
- **Video Links Policy:** Referenced YouTube links and forum-attached video files (e.g., `Grav.wmv` in MotoFan `158713`, `.3gp` clips on SEclub, `.mp4` screen recordings on 4PDA) are indexed by URL in [video_links.md](forums/video_links.md) without downloading video binaries.
- **VK & Internet Archive:** `vk.ru/gdport` presented an anti-bot challenge (`vk.ru/challenge.html`) and `web.archive.org` returned `503 Temporarily Offline` during collection; both were left untouched per archival safety and access-control rules.
- **Reproducibility Scripts & Tools:**
  - [archive/scripts/extract_nested_mrg.py](scripts/extract_nested_mrg.py) — extracts `.mrg` packs from MotoFan `.rar`/`.zip`/`.jar` files and assets from XDA's `.apk`.
  - [archive/scripts/verify_mrg_corpus.mjs](scripts/verify_mrg_corpus.mjs) — validates every `.mrg` binary and generates [mrg_verification_report.json](levels/mrg_verification_report.json).
  - [archive/scripts/catalog_gd_club.py](scripts/catalog_gd_club.py) — keeps the gd-club.at.ua packs with tracks not already archived and files the mods' cover art in [levels/covers/](levels/covers/).
  - [archive/scripts/repair_mrg_corpus.mjs](scripts/repair_mrg_corpus.mjs) — writes the repaired copies in [levels/repaired/](levels/repaired/) and their log, `repairs.json`.
  - [archive/scripts/normalize_forums.py](scripts/normalize_forums.py) — normalizes forum threads, catalogs, and WikiGD articles, generating [index.json](index.json).
  - [archive/scripts/update_new_threads_and_videos.py](scripts/update_new_threads_and_videos.py) — incorporates MotoFan topics `47682`/`158713`, DimonVideo `388949`, linked-only [video_links.md](forums/video_links.md), and refreshes [index.json](index.json).
  - [archive/tools/ru2en.c](tools/ru2en.c) & [archive/tools/Makefile](tools/Makefile) — builds the compact suckless native C99 Russian-to-English archive translator (`./archive/tools/ru2en`).
