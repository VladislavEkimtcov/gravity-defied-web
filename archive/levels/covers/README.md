# Cover art

Pictures that mods were published with: title screens, splash art and promo cards, to use as covers or
thumbnails for track packs. So far all of them come from gd-club.at.ua, where each catalog entry had one.

- `gd_club/<entry id>.<png|jpg|gif>` — 221 images, one per gd-club entry that had one. The site served every
  one as `.png`; 10 are really JPEG and 2 GIF, and they keep their real extension here. Most are phone-screen
  sized: 240×320 (28), 150×150 (21), 176×220 (12), 116×95 (10), 132×176 (9).
- `covers.json` — for each image: size, source page and URL, title and author of the mod, and the track packs
  in that mod, each with every copy of it in the archive (`gdtr_net`, `gdmod_ru`, `dinedi_ru`, motofan,
  `gd_club_at_ua`, and `repaired/`).

219 covers belong to a mod with track packs. 61 of them also cover packs that were already archived from
other sources: those catalogs (`gdtr_net/catalog.json`, `gdmod_ru/catalog.json`, `dinedi_ru/catalog.json`,
`forums/motofan/extracted_mrg_manifest.json`) have a `covers` field with paths to the images. The stock game
levels are left out: mods that only changed something else ship them unchanged, so their covers don't
describe those tracks.

Some covers are just text, such as the author's name or contact details from 2008–2010. They are kept as
published.

Regenerate with `python3 -I archive/scripts/catalog_gd_club.py <scratch dir> <dir with the gd-club mod downloads>`.
