# Archive inventory

As of 2026-12-22. What the archive holds and where each part came from.

| Collection | Size | Path |
|---|---|---|
| Track packs (`.mrg`) | 1,605 distinct playable packs, 114,667 tracks (757 packs have a repaired copy) | [levels/](levels/), [levels/repaired/](levels/repaired/) |
| Mod assets | 3,440 distinct pictures and sounds from 847 mods: 658 mods with a bike of their own (551 different bikes), 48 with sound (32 different MIDI files), 104 readmes | [museum/files/](museum/files/), [museum/mods.json](museum/mods.json) |
| Cover art | 221 mod covers from gd-club.at.ua, linked to the packs they cover | [levels/covers/](levels/covers/) |
| Skins | 399 from gdmod.ru, 163 from dinedi.ru, as those sites offered them | `levels/gdmod_ru/skins/`, `levels/dinedi_ru/skins/` |
| Mod inventory | 409 JAR builds from 265 dinedi.ru downloads, 441 from gd-club.at.ua | `levels/dinedi_ru/mods.json`, `levels/gd_club_at_ua/mods.json` |
| Level editors and source | 2 GD Track Editor builds (Windows), decompiled game source | `levels/motofan/attachments/` |
| Android mod | *Arty MoD* APK and its JSON levels | `levels/xda/` |

Forum threads, guides and translations moved to [gravity-defied-forums](https://github.com/VladislavEkimtcov/gravity-defied-forums).

## Track packs

Every pack is checked by [scripts/verify_mrg_corpus.mjs](scripts/verify_mrg_corpus.mjs) against the
game's own level-loader rules. The script also deduplicates the packs by SHA-256. Results are in
`levels/mrg_verification_report.json`.

| Source | Files | Valid | Unique SHA-256 | Tracks | Path |
|---|---|---|---|---|---|
| gdtr.net catalog | 996 | 963 | 956 | 57,191 | `levels/gdtr_net/` |
| gdmod.ru catalog | 1,045 | 1,012 | 1,043 | 62,457 | `levels/gdmod_ru/` |
| motofan forum attachments | 330 | 314 | 110 | 24,903 | `levels/motofan/mrg/` |
| dinedi.ru catalog + gamestyle "1966" | 219 | 211 | 219 | 20,174 | `levels/dinedi_ru/` |
| gd-club.at.ua catalog | 268 | 262 | 268 | 16,542 | `levels/gd_club_at_ua/` |
| Packs found only inside mod JARs | 48 | 40 | 48 | 3,508 | `levels/mod_jars/` |
| **All sources, deduplicated** | 2,906 | | 1,606 (1,546 valid) | 104,164 | |
| **Playable, with repaired copies** | | | 1,605 | 114,667 | `levels/repaired/` |

- **gdtr.net and gdmod.ru overlap heavily.** 939 packs appear in both.
- **dinedi_ru holds only packs that weren't already archived.** Its `catalog.json` lists the original
  download page, author, date and hash for each pack.
- **gd_club_at_ua also holds only what's new.** Its 378 downloads held 512 packs. 244 were already archived or
  repeats, and 30 more were new files made only of tracks already archived. The remaining 268 packs hold 9,107
  tracks found nowhere else (compared by track geometry, not just by file). See
  [levels/gd_club_at_ua/README.md](levels/gd_club_at_ua/README.md) and `scripts/catalog_gd_club.py`.
- **mod_jars holds 48 packs that no catalog listed.** They were found by looking at the content of every file in
  the 850 JARs, not its name. Some are tracks a mod replaced and left behind (`levels.mrg.old`), some are parts of
  a "9 in 1" megapack, and four were hidden under another name so nobody would copy them (`7.dll`, `13.M4P`).
- **Distinct tracks are fewer than the totals suggest.** Mods copy each other's tracks: before gd-club, the
  archive's 1,291 packs held about 56,000 distinct track geometries.
- **757 packs have repaired copies.** The most common faults are a finish flag past the end of the track (1,351
  tracks) and a start in or under the ground (1,175 tracks). Others have wrong point counts or empty leagues, or
  their directories were damaged by an editor. The originals are kept as found. See
  [levels/repaired/README.md](levels/repaired/README.md).
- **The "5,203-track" Meds pack** (`106_meds.jar`, motofan attachments 185921 and 223564, dinedi.ru download
  106, all with identical levels) really has about 4,150 tracks. The rest of its directory is dummy entries.

## Level editors and game source

The first four are forum attachments in `levels/motofan/attachments/`, kept as the original archives. The rest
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

The history in the [text repo](https://github.com/VladislavEkimtcov/gravity-defied-forums) credits the desktop editor (v2.0–2.3) to `andruxin`, `BlackFan` and `X-ZeY`.
Of `peter`'s on-phone editors, *Gravity Edit* was found on gd-club; *Gravity Remix* was not found. 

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
- **`museum/mods.json`** is the full list made from the JARs themselves: for each mod its tracks, pictures,
  sounds, bikes and readme, with how many JARs carry the same file. The files are in `museum/files/`, named by
  their SHA-256, so each is stored once.
- **Sounds** are all MIDI. In most mods with sound, `snd.mid` is the menu tune, `snd1.mid` a crash, `snd2.mid` a
  wheelie finish and `snd3.mid` a normal finish, as their code shows. The game plays them at the same moments.
- **Original JARs are not committed,** and neither are the gd-club downloads. They were removed from the history too.

## Cover art

[levels/covers/](levels/covers/) holds 221 pictures that gd-club mods were published with: title screens,
splash art and promo cards. `covers.json` links each one to every archive copy of the packs in its mod,
including packs first archived from gdtr.net, gdmod.ru, dinedi.ru and motofan (61 covers). Those catalogs
have a `covers` field pointing at them.
