# Gravity Defied Archive — Translations & Suckless C99 `ru2en` Translator

This directory contains curated, meaning-preserving English pre-translations of the Russian Gravity Defied historical archive alongside the bilingual TSV lexicons that feed the standalone C99 hybrid translator in [`../tools/ru2en.c`](../tools/ru2en.c).

## Architecture Overview

Rather than relying on heavy external NLP toolchains or cloud APIs, archive translation uses a two-layer **pre-translation + suckless native C99** design:

1. **Human-Curated Meaning-Preserving Pre-Translations (`*.en.md`)**
   - [`forums_pretranslated.en.md`](forums_pretranslated.en.md): Natural, faithful English translations of archived threads from `motofan.ru`, `dimonvideo.ru`, `seclub.org`, `4pda.to`, and `annimon.com`, preserving original post numbers, authors, timestamps, technical details, and links.
   - [`wiki_gd.en.md`](wiki_gd.en.md): Complete directory translating all 117 `wiki.gdmod.ru` article titles (including redirect/alias mappings) plus structured, faithful English translations of the core technical specifications (`.mrg` binary format, `.gdlvl` JSON format, `.class` resource map, skin rotation sheets, filled-track rendering, boot-logo patching), history, and bug guides.

2. **Bilingual TSV Lexicons + Compiled Native C99 Translator (`ru2en`)**
   - [`phrases.tsv`](phrases.tsv): Curated pre-translated phrases, forum thread titles, WikiGD titles, forum metadata labels, dates, and historical J2ME/Android expressions (`ru\ten`).
   - [`glossary.tsv`](glossary.tsv): Compact Russian core vocabulary, J2ME/Gravity Defied modding terms, forum slang (`ща`, `спс`, `хз`, `ппц`, `лол`, `норм`, `юзер`, `имхо`, `ящитаю`, `семен`, `нокла`, `сонерик`, `ведро`), and base lemmas/stems (`ru\ten`).
   - [`../tools/gen_table.py`](../tools/gen_table.py): Deterministic generator compiling both TSV files into [`../tools/ru2en_table.h`](../tools/ru2en_table.h) so `ru2en` requires **zero external files at runtime** while still accepting `-d <path.tsv>` for live overrides/extensions.

## `ru2en` Pipeline (`archive/tools/ru2en.c`)

1. **Pass 1 — URL & Markdown/Code Protection:** Leaves fenced code blocks (` ``` `), inline backticks (`` `...` ``), `http://`/`https://`/`ftp://`/`javascript:`/`//` URLs, Markdown link destinations `](...)`, and ASCII untouched (while separating digit-concatenated Cyrillic headers and normalizing dimension `128х128` -> `128x128`).
2. **Pass 2 — Longest Case-Insensitive Phrase Match:** Binary-searches first-codepoint spans across runtime `-d` phrases and compiled `RU2EN_PHRASES` with boundary checks and `ё`/`е` fallback, preserving `UPPER`, `Title`, and `lower` case.
3. **Pass 3 — UTF-8 Token Lookup & Morphological Stemmer:** Binary-searches runtime `-d` and compiled `RU2EN_WORDS` (`ё`/`е` aware), strips reflexive `-ся`/`-сь`, strips Russian noun/adjective/verb/participle suffixes, and reconstructs canonical lemmas (including `-овать`/`-евать` verbs and fleeting-vowel `-ок`/`-ек` -> `-ка` and `-н` -> `-ень` stems).
4. **Pass 4 — Case-Preserving Transliteration Fallback:** Converts untranslatable usernames, nicknames, and niche slang cleanly from Cyrillic to ASCII Latin while preserving character case.

## Build & CLI Usage

Build and run self-tests (zero external libraries, compiles cleanly under `cc -O2 -Wall -Wextra -Werror -std=c99`):

```sh
make -C archive/tools table     # optional: regenerate ru2en_table.h from TSVs
make -C archive/tools clean all test
```

CLI flags:

```sh
./archive/tools/ru2en [-m|-M] [-k|-K] [-t|-T] [-d custom.tsv] [file ...]
```

- `file ...` (or `-` / stdin when omitted): UTF-8 input files or stream; writes UTF-8 to stdout.
- `-m` / `-M`: Enable (default) or disable Markdown code/link-target protection.
- `-k` / `-K`: Enable (default) or disable URL preservation.
- `-t` / `-T`: Enable (default) or disable Cyrillic-to-Latin fallback transliteration.
- `-d path.tsv`: Load runtime `ru\ten` overrides and extensions (checked before built-in tables).
