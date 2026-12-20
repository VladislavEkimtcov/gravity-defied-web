#!/usr/bin/env python3
"""Build chat fine-tuning samples from ml/data/lines.jsonl (+ translations.jsonl when present).

Each sample: {"messages": [...], "persona": str, "lang": str, "kind": "reply"|"event"|"idle", "src": id}
Splits by source post so validation lines never share a post with training lines.

Run: ml/.venv/bin/python ml/build_sft.py
"""
from __future__ import annotations

import hashlib
import json
import random
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chatfmt import EVENT_TEXT, MAP_NAMES, messages, random_event  # noqa: E402
from prep_corpus import fake_handle  # noqa: E402

DATA = Path(__file__).resolve().parent / "data"
SYNTH = Path(__file__).resolve().parent / "synthetic"
SYNTH_REPEAT = 2  # hand-written lines are few; repeat them so they pull their weight
EVENT_MAP = {"flip": ["flip"], "wheelie": ["wheelie"], "stoppy": ["stoppy"], "air": ["air"],
             "crash": ["crash"], "finish": ["finish", "record"], "track": ["map"]}


def is_valid(post_id: str) -> bool:
    return int(hashlib.sha1(post_id.encode()).hexdigest(), 16) % 100 < 6


def fill_names(text: str, rng: random.Random, pool: list[str]) -> str:
    while "{name}" in text:
        text = text.replace("{name}", rng.choice(pool), 1)
    return text


def main() -> None:
    rng = random.Random(7)
    lines = [json.loads(l) for l in (DATA / "lines.jsonl").open(encoding="utf-8")]
    translations: dict[str, str] = {}
    tpath = DATA / "translations.jsonl"
    if tpath.exists():
        for l in tpath.open(encoding="utf-8"):
            r = json.loads(l)
            if r.get("en"):
                translations[r["id"]] = r["en"]

    train, valid = [], []
    for ln in lines:
        me = fake_handle(rng)
        others = [fake_handle(rng) for _ in range(4)]
        variants = [(ln["lang"], ln["text"], ln["context"])]
        if ln["id"] in translations and ln["lang"] == "ru":
            variants.append(("en", translations[ln["id"]], []))

        for lang, text, ctx in variants:
            reply = fill_names(text, rng, others)
            # Thread context becomes recent chat, under invented handles.
            chat = []
            keep = rng.choice([0, 1, 1, 2, 3]) if ctx else 0
            for who, said in ctx[-keep:] if keep else []:
                said = fill_names(said, rng, [me] + others)
                chat.append((rng.choice(others), said[:140]))
            kinds = []
            evs = [e for k in ln["events"] for e in EVENT_MAP.get(k, [])]
            if evs and rng.random() < 0.85:
                kinds.append("event")
            if chat:
                kinds.append("reply")
            if not kinds:
                kinds.append("idle")
            for kind in kinds:
                events = []
                c = chat if kind != "idle" else []
                if kind == "event":
                    pick = rng.sample(evs, k=min(len(evs), rng.choice([1, 1, 2])))
                    events = [random_event(e, rng.choice(others + [me] * 0), rng) for e in pick]
                    if rng.random() < 0.5:
                        c = []
                sample = {
                    "messages": messages(me, lang, events, c, reply),
                    "persona": ln["persona"], "lang": lang, "kind": kind, "src": ln["id"],
                }
                (valid if is_valid(ln["post"]) else train).append(sample)

    # Hand-written synthetic lines (ml/synthetic/*_<lang>.jsonl): {persona, text, events?, chat?}
    for f in sorted(SYNTH.glob("*.jsonl")):
        lang = f.stem.rsplit("_", 1)[-1]
        for n, l in enumerate(f.open(encoding="utf-8")):
            r = json.loads(l)
            src = f"synthetic/{f.stem}/{n}"
            for rep in range(SYNTH_REPEAT):
                me = fake_handle(rng)
                who = fake_handle(rng)
                mp = rng.choice(MAP_NAMES)
                events, chat, kind = [], [], "idle"
                for e in r.get("events", []):
                    ev = random_event(e, who, rng)
                    if e == "map":
                        ev = EVENT_TEXT["map"].format(map=mp)
                    events.append(ev)
                    kind = "event"
                if "chat" in r:
                    chat.append((who, r["chat"]))
                    kind = "reply"
                reply = r["text"].replace("{who}", who).replace("{map}", mp)
                reply = fill_names(reply, rng, [who])
                sample = {"messages": messages(me, lang, events, chat, reply), "persona": r["persona"],
                          "lang": lang, "kind": kind, "src": src}
                if is_valid(src):
                    if rep == 0:
                        valid.append(sample)
                else:
                    train.append(sample)

    rng.shuffle(train)
    for name, rows in (("sft_train", train), ("sft_valid", valid)):
        with (DATA / f"{name}.jsonl").open("w", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(json.dumps({
        "train": len(train), "valid": len(valid), "translations": len(translations),
        "kind": Counter(r["kind"] for r in train), "lang": Counter(r["lang"] for r in train),
        "persona": Counter(r["persona"] for r in train),
    }, indent=2))


if __name__ == "__main__":
    main()
