# dinedi.ru mod catalog + gamestyle.3dn.ru "1966" pack

- **Sources:** https://dinedi.ru/load/ (public uCoz download catalog, 277 entries, 2008–2012; companion
  of gdmod.ru) and https://gamestyle.3dn.ru/load/0-0-0-17 ("Gravity Defied 1966").
- **Captured:** 2026-12-20 by direct download (1 request/s). 265 downloads, 409 JARs (some archives
  hold several builds).
- The original JARs are not committed; everything below was extracted from them.

## Files

- `catalog.json` — one entry per **track pack not already archived** from gdtr.net, gdmod.ru or
  motofan (deduplicated by SHA-256 of `levels.mrg`): 219 packs, 211 pass
  `archive/scripts/verify_mrg_corpus.mjs`. Fields: file, sha256, size, source, title, author,
  uploader, date, page, download, description, found_in (JAR names), midlet.
- `mrg/<catalog id>.mrg` — the packs (`<id>-N.mrg` when one download held several).
- `mods.json` — inventory of every JAR: midlet name, `levels_sha256`, `custom_images` and
  `custom_classes`. "Custom" means the file's SHA-256 occurs in at most 2 of the 409 JARs, so stock
  files from any of the original builds are not counted.
- `skins/<id>/` — 163 distinct custom bike/rider image sets. Only the custom parts are stored, and
  they use the game's own file names (`sprites.png`, `helmet.png`, `bluebody.png`, `bluearm.png`,
  `blueleg.png`, `engine.png`, `fender.png`, `wheel.png`). Most of them match the sizes of
  `src/assets/*` exactly, so a skin can be applied by overriding just those files.
  `skins/skins.json` lists title, author, date and which parts each one changes.

## Code mods

About 160 JARs change a class file. Changing 1–2 classes is usually a translated or edited text
string. These changed 5 or more classes and are worth a look later:
GDTR_Max (103), Борщиха 2 (135), GD FAST DEATH (183), South Park (221), Peace Death 2011 (2833),
God + Super Speed (2851), GDTR 2: Reprise (97, 2854), Гравити ночь/закат (2857/2858),
Миссия выполнима (2863), Half-Life (2886), Ghost (2890), 300 Tracks (2892), Reprise RoMZeS 2in1 (409),
ВОСТАНИЕ МАШИН (450), Гравити на машине (520, a car sprite sheet).
