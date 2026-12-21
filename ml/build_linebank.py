#!/usr/bin/env python3
"""Build server/bots/chat/lines.json: canned lines per language and reaction kind.

The line bank is what kids say when the chat model is off, missing, or the machine is too busy
for it. Sources: the hand-written lines in ml/synthetic/, a few generic replies below, and,
once imported, teacher lines (ml/data/teacher.jsonl) that read as templates: the subject's name
becomes {who}, the track {map}, and lines naming anyone else or quoting numbers are skipped.

Kinds (server/bots/chat/director.ts): crash, crash_self, finish, finish_self, record, lost_lead,
stunt, stunt_self, map, results, last_minute, join, leave, reply, idle, mods, banter.

Run: ml/.venv/bin/python ml/build_linebank.py
"""
from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from profanity import has_never  # noqa: E402

ML = Path(__file__).resolve().parent
OUT = ML.parent / "server" / "bots" / "chat" / "lines.json"
SYNTH_KIND = {"crash": "crash", "flip": "stunt", "wheelie": "stunt", "stoppy": "stunt", "air": "stunt",
              "finish": "finish", "record": "record", "map": "map", "join": "join"}
TRIGGER_KIND = {"crash_other": "crash", "crash_self": "crash_self", "finish_other": "finish",
                "finish_self": "finish_self", "lead_change": "finish", "record": "record", "stunt": "stunt",
                "stunt_minute": "stunt", "map_start": "map", "results": "results", "last_minute": "last_minute",
                "join": "join", "leave": "leave", "human_chat": "reply", "banter": "banter", "idle": "idle",
                "mods": "mods"}
GENERIC = {
    "ru": {
        "reply": ["чё?", "ага", "не знаю", "ну да", "щас", "ну такое", "го гонять", "а?", "согласен", "хз",
                  "сам такой)))", "ну ок", "ага щас", "не, не слышал", "потом скажу, еду"],
        "join": ["прив", "здарова", "о, новенький", "привет)", "ку"],
        "leave": ["пока", "куда пошёл", "бб", "слился)))"],
        "results": ["гг", "гг вп", "ещё раз давай", "в следующий раз сделаю", "норм покатались"],
        "last_minute": ["минута осталась!", "успеть бы", "ааа время", "последняя попытка"],
        "crash_self": ["блин", "ну блин", "опять", "ааа", "шея моя шея", "да ладно"],
        "lost_lead": ["ну ничего, щас верну", "эй это моё место", "ладно, ладно", "не радуйся рано"],
        "finish_self": ["есть!", "финиш", "прошёл наконец", "изи", "ура"],
        "stunt_self": ["видали?)))", "зацените", "вот так надо", "ыыы"],
        "banter": ["ну чё, слабо обогнать?", "смотри и учись", "ты где там застрял?", "догоняй)))"],
    },
    "en": {
        "reply": ["what?", "yeah", "dunno", "ok", "sure", "lol", "brb riding", "same", "nah", "maybe"],
        "join": ["hi", "hey", "sup", "yo", "welcome"],
        "leave": ["bye", "cya", "later", "rage quit lol"],
        "results": ["gg", "gg wp", "again", "next one is mine", "good race"],
        "last_minute": ["1 min left!", "hurry", "last try", "come on come on"],
        "crash_self": ["ugh", "nooo", "again??", "my neck", "oops"],
        "lost_lead": ["not for long", "hey thats my spot", "ok ok", "watch this"],
        "finish_self": ["done!", "finally", "ez", "yesss"],
        "stunt_self": ["did u see that", "check it out", "sick right", "xD"],
        "banter": ["bet u cant beat that", "watch and learn", "where r u stuck lol", "catch me if u can"],
    },
}
NUM = re.compile(r"\d")


def main() -> None:
    bank: dict[str, dict[str, list[dict]]] = {"ru": defaultdict(list), "en": defaultdict(list)}
    seen: set[tuple[str, str, str]] = set()

    def add(lang: str, kind: str, persona: str | None, text: str) -> None:
        text = " ".join(text.split())
        if not text or len(text) > 120 or has_never(text) or (lang, kind, text) in seen:
            return
        seen.add((lang, kind, text))
        bank[lang][kind].append({"p": persona, "t": text})

    for f in sorted((ML / "synthetic").glob("*.jsonl")):
        lang = f.stem.rsplit("_", 1)[-1]
        for l in f.open(encoding="utf-8"):
            r = json.loads(l)
            if "chat" in r:
                continue  # answers to a specific message
            evs = r.get("events", [])
            kind = SYNTH_KIND.get(evs[0], "idle") if evs else ("mods" if r["persona"] == "modder" else "idle")
            add(lang, kind, r["persona"], r["text"].replace("{name}", "{who}"))
    for lang, kinds in GENERIC.items():
        for kind, lines in kinds.items():
            for t in lines:
                add(lang, kind, None, t)

    teacher = ML / "data" / "teacher.jsonl"
    if teacher.exists():
        sits = {}
        for f in sorted((ML / "brief").glob("batch_*.json")):
            for s in json.loads(f.read_text(encoding="utf-8")):
                sits[s["sid"]] = s
        kids = {k["handle"]: k for k in json.loads((ML.parent / "server" / "bots" / "chat" / "kids.json").read_text(encoding="utf-8"))["kids"]}
        for l in teacher.open(encoding="utf-8"):
            r = json.loads(l)
            s = sits[r["sid"]]
            kid = kids.get(r["who"])
            if kid is None or r["mat"]:
                continue
            kind = TRIGGER_KIND.get(s["trigger"], "idle")
            if kind == "reply" and r["idx"] == 0:
                continue
            text = r["text"]
            subject = s["events"][-1].split(" ")[0].rstrip(":") if s["events"] else None
            if subject and subject != r["who"]:
                text = re.sub(re.escape(subject), "{who}", text)
            text = re.sub(re.escape(s["track"]), "{map}", text, flags=re.I)
            names = [p["name"] for p in s["players"]] + [c["who"] for c in s["cast"]]
            if any(n.lower() in text.lower() for n in names) or NUM.search(text):
                continue
            main_persona = max(kid["persona"], key=kid["persona"].get)
            add(s["lang"], kind, main_persona, text)

    out = {lang: dict(sorted(k.items())) for lang, k in bank.items()}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print({lang: {k: len(v) for k, v in kinds.items()} for lang, kinds in out.items()})


if __name__ == "__main__":
    main()
