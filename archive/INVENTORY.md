# Archive inventory

As of 2026-12-20. This is a list of what the archive holds and where each part came from. The
forum transcripts listed in [README.md](README.md) are only the first eight forums; the rest are listed here.

| Collection | Size | Path |
|---|---|---|
| Track packs (`.mrg`) | 1,557 unique playable packs, 110,710 tracks (560 of them repaired copies) | [levels/](levels/), [levels/repaired/](levels/repaired/) |
| Cover art | 221 mod covers from gd-club.at.ua, linked to the packs they cover | [levels/covers/](levels/covers/) |
| Skins | 399 from gdmod.ru, 163 from dinedi.ru; 148 novel sets from gd-club listed (images not in the repo yet) | `levels/gdmod_ru/skins/`, `levels/dinedi_ru/skins/`, `levels/gd_club_at_ua/skins.json` |
| Mod inventory | 409 JAR builds from 265 dinedi.ru downloads, 441 from gd-club.at.ua | `levels/dinedi_ru/mods.json`, `levels/gd_club_at_ua/mods.json` |
| Forum and chat posts | 11,748 posts in 595 files, 19 sources | [forums/](forums/) |
| Level editors and source | 2 GD Track Editor builds (Windows), decompiled game source; more from gd-club listed but kept outside the repo | `forums/motofan/attachments/` |
| Modding docs | gdtr.net handbook, 117 WikiGD articles | `levels/gdtr_net/handbook/`, `levels/gdmod_ru/wiki/` |
| Translation aids | Russian→English phrase table and glossary, C99 `ru2en` | [translations/](translations/), [tools/](tools/) |

## Track packs

Every pack is checked by [scripts/verify_mrg_corpus.mjs](scripts/verify_mrg_corpus.mjs) against the
game's own level-loader rules. The script also deduplicates the packs by SHA-256. Results are in
`levels/mrg_verification_report.json`.

| Source | Files | Valid | Unique SHA-256 | Tracks | Path |
|---|---|---|---|---|---|
| gdtr.net catalog | 996 | 963 | 956 | 57,191 | `levels/gdtr_net/` |
| gdmod.ru catalog | 1,045 | 1,012 | 1,043 | 62,457 | `levels/gdmod_ru/` |
| motofan forum attachments | 330 | 314 | 110 | 24,903 | `forums/motofan/extracted_mrg/` |
| dinedi.ru catalog + gamestyle "1966" | 219 | 211 | 219 | 20,174 | `levels/dinedi_ru/` |
| gd-club.at.ua catalog | 268 | 262 | 268 | 16,542 | `levels/gd_club_at_ua/` |
| **All sources, deduplicated** | 2,858 | | 1,558 (1,506 valid) | 100,656 | |
| **Playable, with repaired copies** | | | 1,557 | 110,710 | `levels/repaired/` |

- **gdtr.net and gdmod.ru overlap heavily.** 939 packs appear in both.
- **dinedi_ru holds only packs that weren't already archived.** Its `catalog.json` lists the original
  download page, author, date and hash for each pack.
- **gd_club_at_ua also holds only what's new.** Its 378 downloads held 512 packs. 244 were already archived or
  repeats, and 30 more were new files made only of tracks already archived. The remaining 268 packs hold 9,107
  tracks found nowhere else (compared by track geometry, not just by file). See
  [levels/gd_club_at_ua/README.md](levels/gd_club_at_ua/README.md) and `scripts/catalog_gd_club.py`.
- **Distinct tracks are fewer than the totals suggest.** Mods copy each other's tracks: before gd-club, the
  archive's 1,291 packs held about 56,000 distinct track geometries.
- **560 packs have repaired copies.** The most common fault is a finish flag past the end of the track: the
  rider rides off the end and falls forever, so the track can't be finished. That affects 1,325 tracks. Others have wrong point counts or empty
  leagues, or their directories were damaged by an editor. The originals are kept as found. See
  [levels/repaired/README.md](levels/repaired/README.md) and `scripts/repair_mrg_corpus.mjs`.
- **The "5,203-track" Meds pack** (`106_meds.jar`, motofan attachments 185921 and 223564, dinedi.ru download
  106, all with identical levels) really has about 4,150 tracks. The rest of its directory is dummy entries.

## Level editors and game source

The first four are forum attachments in `forums/motofan/attachments/`, kept as the original archives. The rest
are gd-club.at.ua downloads: they are not in the repo, but `levels/gd_club_at_ua/manifest.json` lists them with
their SHA-256.

| File | What it is |
|---|---|
| `158781_GDTrackEditor.rar` | GD Track Editor, an early Windows build (`GDTrackEditor.exe`, 248 KB), with a Russian manual (`мануал.txt`) and a sample `levels.mrg` |
| `220935_1_gdtrackeditor.rar` | GD Track Editor, a later Windows build (`gdtrackeditor.exe`, 313 KB), with CHM help and UI language files for English, Russian, Czech, French, German and Italian |
| `193121_PeDaKTOP.rar` | The same later build ("PeDaKTOP" is "Редактор", editor, typed in Latin letters), with its working `.mrg` files |
| `55325_GDTR_source.rar` | Decompiled Java source of the original game: `Micro.java` and the obfuscated classes `a`–`n` |
| `48_48_gdtrackeditor.rar` | GDTrackEditor v2.4 SE ("second edition"), a later Windows build |
| `13_13_gravity_edit.jar`, `13_Gravity_Edit.jar` | *Gravity Edit*, the on-phone J2ME track editor by `peter` (two uploads) |
| `29_29_mrgcollector1.0.exe` | Mrg Collector 1.0, a Windows tool that assembles a `.mrg` pack from easy, medium and hard track sets |
| `328_328_gd_mod_construc.zip` | "Скрипт конструктора": the PHP source of a 2007–2008 online mod builder, with its library of skins and prebuilt class variants |
| `329_329_MobileFonts.rar` | Bitmap Font Editor, for the phone fonts in mods |

The [README](README.md) credits the desktop editor (v2.0–2.3) to `andruxin`, `BlackFan` and `X-ZeY`.
Of `peter`'s on-phone editors, *Gravity Edit* was found on gd-club; *Gravity Remix* was not found. Forum threads about editors include `forums/4pda/372958.md` ("Gravity Defied Editor")
and `forums/dinedi/dn320.md` ("Вопросы по созданию модов").

## Skins and mods

- **Skins** use the game's own asset names: `sprites.png`, `helmet.png`, `bluebody.png`,
  `bluearm.png`, `blueleg.png`, `engine.png`, `fender.png` and `wheel.png`.
  - The dinedi.ru skins store only the custom parts.
  - Most of them match the sizes in `src/assets/` exactly (e.g. 138 of 142 sprite sheets), so they
    can be swapped in file by file.
  - Themes include Super Mario, South Park, STALKER, Harry Potter, a skeleton, a car, BMX, New Year
    and Need for Speed.
- **`levels/dinedi_ru/mods.json`** lists the custom images and custom class files in each JAR.
  "Custom" means the file appears in at most 2 of the 409 JARs.
  - About 160 JARs change code. Most change 1–2 classes, which is usually edited text.
  - About 30 change 5 or more, e.g. GDTR_Max, FAST DEATH, God + Super Speed, Half-Life and
    Reprise. They are listed in [levels/dinedi_ru/about.md](levels/dinedi_ru/about.md).
- **`levels/gd_club_at_ua/mods.json`** does the same for the 441 gd-club JARs, and also marks what is
  *novel*: not in any dinedi.ru JAR or skin, or any gdmod.ru skin. 298 JARs have novel images, 172 novel
  code, 18 of them 5 classes or more (listed in [levels/gd_club_at_ua/README.md](levels/gd_club_at_ua/README.md)),
  and 12 novel music. `skins.json` lists 148 novel skin sets; 127 fit `src/assets/` sizes exactly.
- **Original JARs are not committed,** and neither are the gd-club downloads (they were removed from the
  history too). Only the tracks, cover art and inventories are, plus the dinedi.ru skins. The gd-club skin
  images wait outside the repo until some are chosen for the game.

## Cover art

[levels/covers/](levels/covers/) holds 221 pictures that gd-club mods were published with: title screens,
splash art and promo cards. `covers.json` links each one to every archive copy of the packs in its mod,
including packs first archived from gdtr.net, gdmod.ru, dinedi.ru and motofan (61 covers). Those catalogs
have a `covers` field pointing at them.

## Forums and chat

One markdown file per thread. Each post is headed
`## [n] author — date (post \`id\`)`. Quotes of earlier posts are removed. VK authors are
pseudonymized (`vk-aNN`, `vkl-NNN`).

| Source | Language | Files | Posts | Era | Path |
|---|---|---|---|---|---|
| seclub.org (Sony Ericsson club) | RU | 5 | 2,532 | to 2014 | `forums/seclub/` |
| gd-club.at.ua forum | RU | 108 | 1,360 | 2008–2012 | `forums/gdclub/gdc*.md` |
| gd-club.at.ua mod-page comments | RU | 248 | 1,014 | 2008–2012 | `forums/gdclub/gdcm*.md` |
| gd-club.at.ua off-topic lounge (only lines about the game are used for training) | RU | 45 | 1,621 | 2008–2012 | `forums/gdclub_lounge/` |
| dinedi.ru forum (modders) | RU | 104 | 1,938 | 2008–2012 | `forums/dinedi/` |
| VK boards | RU | 48 | 1,485 | 2007–2025 | `forums/vk/` |
| 4pda.to | RU | 10 | 990 | to 2015 | `forums/4pda/` |
| esato.com | EN | 6 | 348 | to 2012 | `forums/esato/` |
| motofan.ru | RU | 5 | 236 | to 2010 | `forums/motofan/` |
| pikabu.ru | RU | 1 | 60 | 2021–2025 | `forums/pikabu/` |
| annimon.com | RU | 2 | 48 | 2011–2018 | `forums/annimon/` |
| sports.ru | RU | 1 | 31 | 2020 | `forums/sportsru/` |
| reddit, stopgame, trashbox, dimonvideo, github, codeforces, tildes, xda | EN/RU | 11 | 85 | various | `forums/<source>/` |

- **VK boards** come from three communities: the 2008 "Любители Gravity Defied" board (39 topics,
  1,366 posts), gdmodsnet and gdport.
- **Leads** still to check, and pages already checked and skipped, are in
  [forums/leads.md](forums/leads.md).
- **Linked videos** are indexed in [forums/video_links.md](forums/video_links.md).

## Use in the chat model

`ml/prep_corpus.py` turns the forum files into chat lines, and `ml/build_sft.py` builds the
training set for the bot chat model. Current numbers:

- 11,402 posts
- 11,546 chat lines
- 12,744 training samples and 781 validation samples, including synthetic Russian-teen data
