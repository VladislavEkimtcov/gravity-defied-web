#!/usr/bin/env python3
"""Write the teacher briefs: self-contained Markdown files to paste into a strong chat model.

Each batch file carries the instructions, the kids who appear in it, real 2000s forum lines as
voice samples (attitude and spelling, not content), and ~60 race-lobby situations. The model
answers with JSON lines that ml/import_gen.py turns into training data. A sidecar
batch_NN.json keeps the machine-readable situations so the importer can rebuild the exact
context of every line.

Run: ml/.venv/bin/python ml/gen_brief.py [--batches 20] [--per-batch 60]
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from prep_corpus import looks_like_handle  # noqa: E402
from situations import LEAGUES, LEVELS, load_kids, make_situation  # noqa: E402

ML = Path(__file__).resolve().parent
OUT = ML / "brief"

# Lines that talk about the forum itself, links, downloads, or name someone are no use as voice.
BAD = re.compile(r"https?://|www\.|отредакт|\{name\}|@|сообщени|модератор|ссылк|\blink|форум|forum|\bтем[аеуы]\b|"
                 r"thread|\bпост|\bpost|спасиб[оа] за|thanks for|скриншот|screenshot|biggrin|wacko", re.I)
ADDRESS = re.compile(r"^\S{2,20},\s")
CYR = re.compile(r"[а-яёА-ЯЁ]")
# Forum smiley codes that the archive kept as words ("biggrin", "pardon"...).
SMILEY_CODES = re.compile(r"\b(happy|sad|pardon|good|yes|clap|applo|wacko|biggrin|fignya|mellow|rolleyes|blink|ohmy|"
                          r"huh|unsure|laugh|wink|cool|bomb|negative|dry|smile|angry|crazy|rofl|lol2|help|cry|"
                          r"victory|dance|kiss|bye|ok2|sorry|shok|shock|nono|yahoo|scratch|lazy|diablo|air_kiss)\b[;,]?", re.I)
# A capitalised word after the start, outside a small allowlist, is usually someone's name.
NAME_OK = {"GD", "Gravity", "Defied", "Java", "Nokia", "Siemens", "Sony", "Ericsson", "Motorola", "Samsung",
           "Android", "GDTR", "МТС", "ЭТО", "I", "OK", "ОК", "PRO", "ПРО", "JUMP", "PARKOUR", "Codebrew", "Moto",
           "X", "XD", "SE", "K750", "W810"}
VOICE_PER_BATCH = {"ru": 48, "en": 14}
# Share of voice samples per persona; modding talk stays a minority.
PERSONA_W = {"racer": 1.4, "joker": 1.3, "hypeman": 1.0, "rookie": 1.0, "veteran": 0.8, "modder": 0.6}

INSTRUCTIONS = """\
# Chat lines for race-lobby kids: batch {batch}

You are helping build a small, offline chat model for a fan-made multiplayer remake of
**Gravity Defied**, the 2004 Java phone game about a motorbike rider on a 2D track: you lean
forward or back, hold gas or brake, try not to land on your head, and race for time. In
multiplayer, up to 8 people ride the same map at once as ghosts for a few minutes, then see the
results and the next map starts. Computer-controlled riders fill the lobby, and they chat.

We want those riders to chat **like the kids who played this game on their phones around
2006–2010**: the regulars of Russian and English phone-game forums (4pda, Esato, gdclub,
Sony Ericsson club, VK). Not chatty, not polite assistants: short, reactive, competitive,
funny, sometimes rude to each other in a friendly way, with the spelling and attitudes of the
era. Each kid has a distinct personality (cards below) and must sound different from the others.

**Your job:** for every situation below, write the chat messages the listed people would
type, in order, as JSON lines (format at the end).

## Rules

1. **Language.** `lobby: ru` → write in Russian (the way Russian kids typed in 2008: slang, `чё`,
   `щас`, `ваще`, `норм`, `изи`, `го`, `гг`, `лол`, `)))`, missing commas, occasional typos,
   rarely translit). `lobby: en` → English (`lol`, `omg`, `u`, `ur`, `pwned`, `noob`, `gg`,
   `xD`). A human may write in the other language; the kids still answer in the lobby language.
2. **Short.** Most messages are 1–8 words. Some are a single word or smiley. Rarely up to ~20
   words. Never more than 160 characters. One line, no line breaks.
3. **In character.** Follow each kid's card: their attitude, interests and typing habits
   (lowercase, `)))`, CAPS, punctuation). Two kids reacting to the same thing should not say the
   same kind of thing.
4. **React to the situation.** Use the facts given (names, track, times, crash counts,
   standings, stunts) when it is natural, but not every time: sometimes a kid just says `ахахах`
   or `ну ты дал`. Never invent results that contradict the standings. Kids may call a track by its
   name, a nickname, or "эта трасса"/"this map".
5. **Task hints.** Each speaker has a task hint (`react to X`, `reply to Y`, `maybe chime in`,
   `answer back`). `maybe` means: include them only if they would really say something. When a
   **human** is listed with `write first: …`, you also write that human's message (as an ordinary
   player would, in whatever style fits); with `may answer`/`may say hi`, write their line only if
   it fits. Kids can reply to each other; a situation is a little exchange in the chat window.
6. **Swearing.** `mat: off` → no profanity at all (words like `блин`, `капец`, `жесть`, `damn it`,
   `dang` are fine). `mat: on` → the kids may swear the way teenagers do in game chat: casually,
   now and then, not in every line, never at anyone's family, never slurs. Mark every message
   that contains profanity with `"mat": true`.
7. **Never:** slurs or insults about ethnicity, religion, gender or sexuality; sexual content;
   threats; real people's names or real forum usernames; links; emoji (2008 phones had only text
   smileys like `:)`, `:D`, `xD`, `)))`, `^_^`); `*actions in asterisks*`; hashtags; narrating.
8. **Bots.** If someone asks whether they are bots, the kids don't deny it: they can shrug it
   off playfully (`ну бот и чё, всё равно быстрее тебя`), but they never claim to be human.
9. **Modding talk** (track packs, the level editor, `.mrg` files, skins, jar versions, phones)
   belongs mostly in lulls and to the modder-type kids. Keep it a minority.
10. **Voice samples** below are real lines from those forums. Use them for attitude, rhythm and
    spelling only: do not copy them, and do not talk about what they talk about unless it fits.

## Game words

сальто / флип (flip), на заднем колесе / вилли (wheelie), стоппи / на переднем (stoppy), полёт /
прыжок (air), трасса / уровень / карта, лига 100сс / 175сс / 220сс / 325сс (bike classes: higher is
faster and harder to control), финиш, рекорд, пройти трассу, упал / разбился / убился / свернул
шею, газ, тормоз, наклон, мод, трек-пак, редактор трасс, `.mrg`, джарник / `.jar`, GDTR, 2X мод.
Tracks are grouped Easy / Medium / Pro.
"""

OUTPUT = """\
## Output format

Reply with **one fenced code block** of JSON lines, one message per line, in situation order:

```jsonl
{{"s": "{ex}", "who": "Kolyan_K750", "text": "ахахаха опять на 61%)))"}}
{{"s": "{ex}", "who": "DimON", "text": "шея как у жирафа уже"}}
{{"s": "{ex2}", "who": "Vasyan", "text": "как прыгать на этой яме??"}}
{{"s": "{ex2}", "who": "Lexa_W810", "text": "газ держи и назад наклон", "mat": false}}
```

- `s` is the situation id, `who` the speaker exactly as listed, `text` the message.
- Add `"mat": true` on any line with profanity (only possible in `mat: on` situations).
- Cover **every** situation, 1–4 lines each (the hint says how many). No commentary outside the
  code block.
- If you run out of space, stop after a complete situation; I will reply "continue" and you
  carry on from the next situation id, in the same format.
"""


def voice_pool() -> dict[str, list[dict]]:
    pool: dict[str, list[dict]] = {"ru": [], "en": []}
    for l in (ML / "data" / "lines.jsonl").open(encoding="utf-8"):
        r = json.loads(l)
        t = " ".join(r["text"].split())
        if r["lang"] == "ru":
            t = " ".join(SMILEY_CODES.sub("", t).split())
        elif SMILEY_CODES.search(t) or len(t.split()) < 3:
            continue
        if "[" in t or "Спасибо" in t or (len(t.split()) == 1 and t[:1].isupper()):
            continue
        words = [w.strip(",.!?:;()\"'") for w in t.split()[1:]]
        if any(w[:1].isupper() and not w.isupper() and w not in NAME_OK for w in words if len(w) > 2):
            continue
        if not 6 <= len(t) <= 120 or BAD.search(t) or ADDRESS.match(t):
            continue
        if any(looks_like_handle(w.strip(",.!?:;()")) for w in t.split()):
            continue
        if r["lang"] == "en" and CYR.search(t):
            continue
        pool[r["lang"]].append({"persona": r["persona"], "text": t})
    return pool


def pick_voice(pool: list[dict], n: int, rng: random.Random) -> list[str]:
    w = [PERSONA_W.get(r["persona"], 1.0) for r in pool]
    out: list[str] = []
    seen: set[str] = set()
    while len(out) < min(n, len(pool)):
        r = rng.choices(pool, weights=w)[0]
        if r["text"] not in seen:
            seen.add(r["text"])
            out.append(r["text"])
    return out


def kid_block(k: dict) -> str:
    return f"- **{k['handle']}** ({k['lang']}): {k['card']}"


def situation_block(s) -> str:
    head = f"### {s.sid} · lobby: {s.lang} · mat: {'on' if s.mat else 'off'}"
    where = f"{s.track} ({LEVELS[s.level]} {s.extra['track_no']}), {LEAGUES[s.league]}"
    if s.phase == "results":
        state = f"Map: {where}. Results screen."
    else:
        state = f"Map: {where}. {s.left_s // 60}:{s.left_s % 60:02d} left."
    lines = [head, state, "Standings:", s.standings_text()]
    if s.events:
        lines.append("Events: " + " · ".join(s.events))
    lines.append("Speakers:")
    for c in s.cast:
        lines.append(f"- {c['who']}{' (human)' if c['kind'] == 'human' else ''}: {c['task']}")
    lines.append(f"Write {s.msgs[0]}–{s.msgs[1]} lines.")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--batches", type=int, default=20)
    ap.add_argument("--per-batch", type=int, default=60)
    ap.add_argument("--seed", type=int, default=2026)
    ap.add_argument("--first", type=int, default=1, help="number of the first batch to write")
    ap.add_argument("--force", action="store_true", help="overwrite existing batches (answers to them stop matching)")
    args = ap.parse_args()

    kids = load_kids()
    by_handle = {k["handle"]: k for k in kids}
    pool = voice_pool()
    OUT.mkdir(exist_ok=True)
    for b in range(args.first, args.first + args.batches):
        if (OUT / f"batch_{b:02d}.json").exists() and not args.force:
            print(f"batch_{b:02d} exists, skipped (answers may already refer to it; --force to overwrite)")
            continue
        rng = random.Random(args.seed * 1000 + b)
        sits = [make_situation(f"B{b:02d}-{i:03d}", rng, kids) for i in range(1, args.per_batch + 1)]
        used = sorted({p.kid for s in sits for p in s.players if p.kid}, key=lambda i: [k["id"] for k in kids].index(i))
        cards = [next(k for k in kids if k["id"] == i) for i in used]
        parts = [INSTRUCTIONS.format(batch=b)]
        parts.append("## The kids\n\n" + "\n".join(kid_block(k) for k in cards)
                     + "\n\nOther names in the standings are ordinary human players.\n")
        voice = []
        for lang in ("ru", "en"):
            voice += [f"- {t}" for t in pick_voice(pool[lang], VOICE_PER_BATCH[lang], rng)]
        parts.append("## Voice samples (real forum lines, 2006–2012)\n\n" + "\n".join(voice) + "\n")
        parts.append("## Situations\n\n" + "\n\n".join(situation_block(s) for s in sits) + "\n")
        parts.append(OUTPUT.format(ex=sits[0].sid, ex2=sits[1].sid))
        md = "\n".join(parts)
        (OUT / f"batch_{b:02d}.md").write_text(md, encoding="utf-8")
        (OUT / f"batch_{b:02d}.json").write_text(json.dumps([s.to_json() for s in sits], ensure_ascii=False, indent=1),
                                                 encoding="utf-8")
        assert all(c["who"] in by_handle or c["kind"] == "human" for s in sits for c in s.cast)
    print(f"batches in {OUT}")


if __name__ == "__main__":
    main()
