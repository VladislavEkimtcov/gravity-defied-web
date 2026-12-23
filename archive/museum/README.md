# Cartridge Museum: how it is built

The game's **Cartridge Museum** (`Singleplayer > Load levels > Cartridge Museum`) shows every distinct track
pack in the archive as a cartridge. An exhibit has the pack's box art, a phone that runs the mod (splash, logo,
then its own bike riding the first track), its bikes and sounds, the tracks with every repair marked,
measurements, the files from inside the JAR, posts from the time, and a curator's note. Any of them can be
inserted into the game.

**Writing the notes?** Read [CURATOR.md](CURATOR.md).

```sh
# Only when the JARs change. SCRATCH is any empty folder; the others hold the downloaded JARs and archives.
python3 -I archive/scripts/extract_mod_assets.py SCRATCH JARS/gd_club JARS/dinedi JARS/gamestyle

npm run museum        # node archive/scripts/build_museum.mjs, about 8 seconds
```

| File | What it is | Committed |
|---|---|---|
| `archive/museum/files/` | The mods' pictures and sounds, named by the start of their SHA-256 | yes |
| `archive/museum/mods.json` | Per JAR: tracks, pictures, sounds, bikes, readme (from `extract_mod_assets.py`) | yes |
| `archive/museum/reflections.json` | **The curator's notes** | yes |
| `archive/museum/dossiers.jsonl` | One exhibit per line with everything a curator needs | no (rebuilt) |
| `public/museum/catalog.json` | Exhibits and halls | yes |
| `public/museum/assets.json` | Per exhibit, the mods that carried it and what is in them | yes |
| `public/museum/fixes.json` | Per exhibit, the tracks its restored copy mends | yes |
| `public/museum/reviews.json` | Posts from the time | yes |
| `public/museum/names.json` | Track, mod and file names, for search | yes |

Packs, art and sounds are served from `archive/` itself. `server/museumPlugin.ts` does that in development, and
copies the files the museum names into a build, so the museum also works on GitHub Pages.

## How the data is put together

- **One exhibit per original file** (by SHA-256). If the original does not load, the exhibit plays the restored
  copy and says so. If it loads but has dead ends, both copies are offered. Packs holding exactly the same tracks
  are **editions** of each other and share their posts.
- **A mod that kept Codebrew's tracks** and changed only the look or the sound has an exhibit of its own
  (ids starting `mod-`).
- **Titles and authors** come from gdtr.net, dinedi.ru, gdmod.ru, gd-club.at.ua, motofan and gamestyle, in that
  order. When a site entry holds several packs, its title and uploader are shown as **Carried by … (compiled by …)**.
- **Posts from the time** are read from the text repo, [gravity-defied-forums](https://github.com/VladislavEkimtcov/gravity-defied-forums),
  checked out next to this one or in `GD_FORUMS`. Without it, the posts already in the museum are kept.
  - A *release post* has an attachment of at most two packs. A *reply* is one of the next six posts, if it sounds
    like a verdict. A *catalogue note* is the uploader's own description.
  - A *mention* contains a distinctive part of the pack's name. A few may be about a namesake, so the exhibit
    shows the words that matched.
- **Shared art.** Mod builders added the same stock pictures to many mods. A file found in more than 12 JARs does
  not count as a mod's own. A splash or logo becomes the cartridge's label only if its JAR is clearly this pack's.
- **Bikes** are eight sprite sheets. The museum draws them with the game's own renderer and physics
  (`src/museum/bikeStage.ts`); a part the mod left alone is the original's.
- **Withheld pictures.** `WITHHELD` in `extract_mod_assets.py` names pictures that are not published: nudes, and
  photos of private people. `BARRED` names those shown only as a copy with black bars. Look at new pictures before
  adding them.
- **Featured** means the 48 exhibits with the highest *fame*: sites a pack appears on (×3), copies (up to 12),
  posts (×2), editions, box art and its own assets.
