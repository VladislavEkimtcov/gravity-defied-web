#!/usr/bin/env python3
"""Build the chat fine-tuning set (prompt format v2, chatfmt.py).

Sources, in order of weight:
  teacher   ml/data/teacher.jsonl (import_gen.py): situated lines written to the briefs
  synthetic ml/synthetic/*.jsonl: hand-written reactions, placed into generated situations
  forum     ml/data/lines.jsonl: real 2000s forum lines as idle chatter and mod talk (voice),
            capped so they stay a minority

Each sample: {"messages", "mix" (persona weights), "lang", "mat", "size", "kind", "src"}.
Validation is split by situation (teacher), post (forum) or source line (synthetic).

Run: ml/.venv/bin/python ml/build_sft.py
"""
from __future__ import annotations

import hashlib
import json
import random
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chatfmt import messages, persona_mix  # noqa: E402
from gen_brief import voice_pool  # noqa: E402
from profanity import has_mat, has_never  # noqa: E402
from situations import context, load_kids, make_situation  # noqa: E402

ML = Path(__file__).resolve().parent
DATA = ML / "data"
SIZE_W = {"full": 0.55, "lite": 0.3, "min": 0.15}
FORUM_SHARE = 0.1      # forum lines: this share of teacher + synthetic (v2 had 0.3, min 1500: its idle talk drifted into forum noise)
FORUM_MIN = 300
SYNTH_REPEAT = 2
HISTORY_P = 0.35       # prepend older, unrelated chat lines to the context
SYNTH_TRIGGER = {"flip": "stunt", "wheelie": "stunt", "stoppy": "stunt", "air": "stunt",
                 "crash": "crash_other", "finish": "finish_other", "record": "record", "map": "map_start"}


def is_valid(key: str) -> bool:
    return int(hashlib.sha1(key.encode()).hexdigest(), 16) % 100 < 6


def pick_size(rng: random.Random) -> str:
    return rng.choices(list(SIZE_W), weights=list(SIZE_W.values()))[0]


def mat_flag(text: str, allowed: bool, rng: random.Random) -> bool:
    # A clean line is a valid answer either way; a swearing one only when swearing is on.
    return True if has_mat(text) else (allowed and rng.random() < 0.5)


def sample(kid: dict, mat: bool, ctx: dict, reply: str, rng: random.Random, kind: str, src: str) -> dict:
    size = pick_size(rng)
    return {"messages": messages(kid["handle"], kid["card"], kid["lang"], mat, ctx, size, reply),
            "mix": persona_mix(kid["persona"]), "lang": kid["lang"], "mat": mat, "size": size,
            "kind": kind, "src": src}


def kid_for(kids: list[dict], lang: str, persona: str, rng: random.Random) -> dict:
    pool = [k for k in kids if k["lang"] == lang]
    return rng.choices(pool, weights=[k["persona"].get(persona, 0.0) + 0.05 for k in pool])[0]


def teacher_samples(kids, rng):
    path = DATA / "teacher.jsonl"
    if not path.exists():
        return [], []
    sits = {}
    for f in sorted((ML / "brief").glob("batch_*.json")):
        for s in json.loads(f.read_text(encoding="utf-8")):
            sits[s["sid"]] = s
    by_handle = {k["handle"]: k for k in kids}
    threads = defaultdict(list)
    for l in path.open(encoding="utf-8"):
        r = json.loads(l)
        threads[(r["teacher"], r["sid"])].append(r)
    keys = list(threads)
    train, valid = [], []
    for key in keys:
        teacher, sid = key
        s = sits[sid]
        lines = sorted(threads[key], key=lambda r: r["idx"])
        for i, r in enumerate(lines):
            kid = by_handle.get(r["who"])
            if kid is None or not any(p["name"] == r["who"] and not p["human"] for p in s["players"]):
                continue  # humans' lines are context only
            chat = [[x["who"], x["text"]] for x in lines[:i]]
            if rng.random() < HISTORY_P:
                other = threads[rng.choice(keys)]
                old = [[x["who"], x["text"]] for x in other if sits[x["sid"]]["lang"] == s["lang"]]
                chat = old[: rng.randint(1, 3)] + chat
            ctx = context(s, r["who"], chat)
            smp = sample(kid, mat_flag(r["text"], s["mat"], rng), ctx, r["text"], rng, "teacher", f"{teacher}/{sid}")
            (valid if is_valid(sid) else train).append(smp)
    return train, valid


def synthetic_samples(kids, rng):
    train, valid = [], []
    for f in sorted((ML / "synthetic").glob("*.jsonl")):
        lang = f.stem.rsplit("_", 1)[-1]
        for n, l in enumerate(f.open(encoding="utf-8")):
            r = json.loads(l)
            src = f"synthetic/{f.stem}/{n}"
            evs = r.get("events", [])
            trig = "human_chat" if "chat" in r else (SYNTH_TRIGGER.get(evs[0], "idle") if evs else "idle")
            for rep in range(SYNTH_REPEAT):
                for _ in range(40):
                    s = make_situation(src, rng, kids, lang, trig).to_json()
                    speaker = next(c["who"] for c in s["cast"] if c["kind"] == "kid")
                    kid = next(k for k in kids if k["handle"] == speaker)
                    if kid["persona"].get(r["persona"], 0) > 0:
                        break
                subject = s["events"][-1].split(" ")[0].rstrip(":") if s["events"] else speaker
                text = r["text"].replace("{who}", subject).replace("{map}", s["track"]).replace("{name}", subject)
                chat = []
                if "chat" in r:
                    human = next(c["who"] for c in s["cast"] if c["kind"] == "human")
                    chat = [[human, r["chat"]]]
                ctx = context(s, speaker, chat)
                smp = sample(kid, mat_flag(text, s["mat"], rng), ctx, text, rng, "synthetic", src)
                if is_valid(src):
                    if rep == 0:
                        valid.append(smp)
                else:
                    train.append(smp)
    return train, valid


def forum_samples(kids, rng, n_max):
    pool = voice_pool()
    rows = [(lang, r) for lang in pool for r in pool[lang]]
    rng.shuffle(rows)
    train, valid = [], []
    for i, (lang, r) in enumerate(rows[:n_max]):
        if has_never(r["text"]):
            continue
        kid = kid_for(kids, lang, r["persona"], rng)
        trig = "mods" if r["persona"] == "modder" else "idle"
        s = make_situation(f"forum/{i}", rng, kids, lang, trig).to_json()
        task = ("lull: bring up mods, track packs, skins, editors or phones" if trig == "mods"
                else "nothing is happening; say something idle (in character)")
        if not any(p["name"] == kid["handle"] for p in s["players"]):
            s["players"].append({"name": kid["handle"], "human": False, "kid": kid["id"], "best_cs": None,
                                 "pct": 0, "crashes": 0, "stunt_pts": 0})
        ctx = context(s, kid["handle"], [], task)
        smp = sample(kid, mat_flag(r["text"], rng.random() < 0.6, rng), ctx, r["text"], rng, "forum", f"forum/{hashlib.sha1(r['text'].encode()).hexdigest()[:10]}")
        (valid if is_valid(r["text"]) else train).append(smp)
    return train, valid


def main() -> None:
    rng = random.Random(7)
    kids = load_kids()
    tt, tv = teacher_samples(kids, rng)
    st, sv = synthetic_samples(kids, rng)
    n_forum = max(FORUM_MIN, int(FORUM_SHARE * (len(tt) + len(st))))
    ft, fv = forum_samples(kids, rng, n_forum)
    train, valid = tt + st + ft, tv + sv + fv
    rng.shuffle(train)
    for name, rows in (("sft_train", train), ("sft_valid", valid)):
        with (DATA / f"{name}.jsonl").open("w", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(json.dumps({
        "train": len(train), "valid": len(valid),
        "kind": Counter(r["kind"] for r in train), "lang": Counter(r["lang"] for r in train),
        "mat": Counter(r["mat"] for r in train), "size": Counter(r["size"] for r in train),
    }, indent=2))


if __name__ == "__main__":
    main()
