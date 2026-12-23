# Gravity Defied archive

The tracks, bikes, title screens and music that fans of *Gravity Defied: Trial Racing* made between 2004 and
the 2010s, kept so they can still be ridden, seen and heard. The game shows all of it in its
**Cartridge Museum** (`Singleplayer > Load levels > Cartridge Museum`).

This repo holds the **game data**. What people wrote about it at the time (forum threads, modding guides,
readmes, and a history drawn from them) is in a second repo, [gravity-defied-forums](https://github.com/VladislavEkimtcov/gravity-defied-forums).

| Folder | What it holds |
|---|---|
| [levels/](levels/) | 1,606 distinct track packs from five sites and the mods' own JARs, with who made them and when |
| [levels/repaired/](levels/repaired/README.md) | Fixed copies of the 757 packs that had broken tracks, with a log of every change |
| [levels/covers/](levels/covers/README.md) | 221 pictures the mods were published with, linked to their packs |
| [museum/](museum/README.md) | The mods' own art and sound (3,440 files from 847 mods), the museum's data, and the [curator's prompt](museum/CURATOR.md) |
| [scripts/](scripts/) | What built all this, and rebuilds it |

[INVENTORY.md](INVENTORY.md) has the details and the numbers for each source.

## What is not here

- **The mods' JAR files.** They hold Codebrew's game and the modders' code, so they stay out of the repo and
  its history. The tracks, pictures, sounds and readmes inside them are here; `museum/mods.json` lists every JAR.
- **Eight pictures of private people, some of them children, and six nude or nearly nude ones.** `museum/mods.json` marks them
  as `withheld`, and the museum says so where they belong.
- **Period texts,** except the short quotes and readmes the museum shows. Contact details are removed from those.

## Rebuilding

```sh
node archive/scripts/repair_mrg_corpus.mjs     # levels/repaired/
node archive/scripts/verify_mrg_corpus.mjs     # levels/mrg_verification_report.json
npm run museum                                 # public/museum/ (reads ../gravity-defied-forums if it is there)
```

The museum can be rebuilt without the text repo: it keeps the quotes and dates it already has.
`scripts/extract_mod_assets.py` needs the JARs and only has to run again if they change.

## How the packs were checked

`verify_mrg_corpus.mjs` reads every pack by the game's own rules ([LevelLoader.ts](../src/LevelLoader.ts),
[GameLevel.ts](../src/GameLevel.ts)). Of the 1,606 distinct packs, 60 do not load as found: unfinished
placeholder tracks, point counts that wrapped past 255, empty leagues, truncated files. Loading is not enough,
though. The most common fault is a finish flag past the end of the track, which can never be reached, on
phones either. With the repaired copies, 1,605 packs and 114,667 tracks can be ridden. The one left out is a
12-byte empty file an editor wrote. The originals are kept as found.

[levels/repaired/README.md](levels/repaired/README.md) explains each kind of repair.
