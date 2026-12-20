# Cartridge Museum: data and curator's brief

The game's **Cartridge Museum** (`Singleplayer > Load levels > Cartridge Museum`) shows every distinct
track pack in the archive as a cartridge, with box art, the tracks, measurements, the mods' unique
assets, posts from the time, and a curator's note. You can insert any of them into the game.

## How it is built

```sh
# 1. Unique mod assets (only when the JARs change). The JARs and the extracted images stay in ~/Downloads.
D=~/Downloads/gravity-defied-jars
python3 -I archive/scripts/extract_mod_assets.py "$TMPDIR/modassets" $D/mod_assets $D/gd_club $D/dinedi $D/gamestyle

# 2. The museum itself
npm run museum        # node archive/scripts/build_museum.mjs
```

| File | What it is | Committed |
|---|---|---|
| `public/museum/catalog.json` | Exhibits and halls: names, authors, dates, sites, counts, stats, art, fame | yes |
| `public/museum/reviews.json` | Contemporary posts per exhibit (release posts, replies, mentions by name, catalogue notes) | yes |
| `public/museum/assets.json` | Unique images, sounds and code per exhibit | yes |
| `public/museum/names.json` | Every track name, for search | yes |
| `archive/museum/assets.json` | Index made by `extract_mod_assets.py`: per pack SHA, the JARs and their unique files | yes |
| `archive/museum/reflections.json` | **Curator's notes**, written by hand or by an agent (below) | yes |
| `archive/museum/dossiers.jsonl` | One exhibit per line with everything a curator needs | no (rebuilt) |

Packs and cover art are served from the archive itself (`server/museumPlugin.ts`); a production build
copies the files the catalog names to `museum/files/`. Mod images that are not committed (most of them)
are served in dev from `~/Downloads/gravity-defied-jars/mod_assets` (or `GD_MOD_ASSETS`); a deployed
build shows "kept with the JAR" for those until they are chosen for the repo.

### How the data is put together

- **One exhibit per original file** (by SHA-256). If the original does not load, the exhibit plays the
  restored copy from `levels/repaired/`. If it loads but has dead ends, both copies are offered.
  Packs holding exactly the same tracks are **editions** of each other and share their posts.
- **Titles and authors** come from gdtr.net, dinedi.ru, gdmod.ru, gd-club.at.ua and the motofan
  attachments, in that order. When a site entry holds several packs (a megapack), its title and uploader
  are shown as **Carried by … (compiled by …)**, not as the pack's name and author.
- **Contemporary voices** are read from the 11,747 archived forum posts:
  - A *release post* is a motofan post with an attachment of at most two packs. Archives holding
    dozens of mods don't count as anyone's release.
  - A *reply* is one of the next 6 posts in the thread, if it sounds like a verdict.
  - A *mention* is a post that contains a distinctive part of the pack's name. The exhibit shows the
    words that matched, since a few may be about a namesake.
  - A *catalogue note* is the uploader's own description on dinedi.ru.
  - uCoz smiley codes (`fignya`, `good`, `biggrin`…) are removed from posts.
- **Unique assets** are files found in at most two of the 850 archived JARs. A splash or logo becomes
  the cartridge label only if it comes from the pack's own JAR: the only one carrying it, or one that
  shares a word with its names. Cover art drawn for a collection is shown as that collection's box art.
- **Featured** means the 48 exhibits with the highest *fame*. Fame counts the sites a pack appears on
  (×3), its copies (up to 12), its posts (×2), its editions, and whether it has box art and unique assets.

## Curator's notes: the brief

Each exhibit has a slot for a short reflection, still empty. To fill it, read the exhibit's line in
`dossiers.jsonl`, and look at its cover and assets and, if useful, its tracks (`file` is the playable
pack). Then add an entry to `reflections.json`:

```json
{
  "0a251610e15a": { "note": "…", "by": "AGY curator", "verdict": "landmark" }
}
```

- `note`: 60 to 140 words, in English, plain prose. Write it as a museum placard by someone who
  knows the scene. Say what the pack is and what stands out from the data: its scale, its shape (the
  measurements and the track-name style), its art, and what people said about it at the time. Quote at
  most one short phrase from a post, translated, with its author.
- Say only what the dossier supports. Don't guess at a person's age, life or motives. If the record is
  thin, say what is unknown.
- `verdict` (optional): one of `landmark`, `curiosity`, `craft`, `marathon`, `prank`, `restored`, `minor`.
- Keys are exhibit ids (`id` in the dossier). Run `npm run museum` afterwards; the notes go into the
  catalog, and the game shows them on the exhibit.
- Work in priority order: the `featured` hall first, then `talked`, `assets` and `code`, then the rest.
