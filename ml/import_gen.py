#!/usr/bin/env python3
"""Import teacher answers to the briefs (ml/brief/batch_NN.md) into ml/data/teacher.jsonl.

Put each answer, pasted as-is, under ml/gen_out/<teacher>/ (any file name with the batch number
in it, e.g. ml/gen_out/gpt/batch_03.txt; "continue" parts can go in the same file or in
batch_03b.txt). Every line holding a JSON object with s/who/text is read; everything else is
ignored. Lines are checked against the batch's situations and kept or dropped with a reason.

Run: ml/.venv/bin/python ml/import_gen.py
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from profanity import has_mat, has_never  # noqa: E402

ML = Path(__file__).resolve().parent
OBJ = re.compile(r"\{.*\}")
EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]")
CYR = re.compile(r"[а-яёА-ЯЁ]")
LAT = re.compile(r"[a-zA-Z]")
WORD = re.compile(r"[\w']+")


def load_situations() -> dict[str, dict]:
    out = {}
    for f in sorted((ML / "brief").glob("batch_*.json")):
        for s in json.loads(f.read_text(encoding="utf-8")):
            out[s["sid"]] = s
    return out


def check(s: dict, who: str, text: str) -> str | None:
    names = {p["name"] for p in s["players"]} | {c["who"] for c in s["cast"]}
    if who not in names:
        return "unknown speaker"
    if not text or len(text) > 160 or "\n" in text:
        return "length"
    if has_never(text):
        return "slur"
    if has_mat(text) and not s["mat"]:
        return "mat in mat-off situation"
    kid = next((p for p in s["players"] if p["name"] == who), None)
    is_kid = kid is not None and not kid["human"]
    if is_kid:
        # Names of players, tracks and the like are Latin in any lobby: don't count them.
        known = json.dumps(s, ensure_ascii=False).lower()
        bare = " ".join(w for w in WORD.findall(text) if w.lower() not in known)
        c, l = len(CYR.findall(text)), len(LAT.findall(bare))
        if s["lang"] == "ru" and l > c and l > 3:
            return "kid wrote Latin in a ru lobby"
        if s["lang"] == "en" and c > 0:
            return "kid wrote Cyrillic in an en lobby"
    return None


def main() -> None:
    sits = load_situations()
    if not sits:
        sys.exit("no ml/brief/batch_*.json: run gen_brief.py first")
    rows, drops, seen = [], Counter(), set()
    per_sit = defaultdict(int)
    files = sorted(p for p in (ML / "gen_out").rglob("*") if p.is_file()) if (ML / "gen_out").exists() else []
    for f in files:
        teacher = f.relative_to(ML / "gen_out").parts[0]
        for raw in f.read_text(encoding="utf-8", errors="replace").splitlines():
            m = OBJ.search(raw)
            if not m:
                continue
            try:
                r = json.loads(m.group(0))
            except json.JSONDecodeError:
                drops["bad json"] += 1
                continue
            sid, who, text = r.get("s"), r.get("who"), r.get("text")
            if not isinstance(sid, str) or not isinstance(who, str) or not isinstance(text, str):
                drops["missing fields"] += 1
                continue
            if sid not in sits:
                drops["unknown situation"] += 1
                continue
            text = " ".join(EMOJI.sub("", text).split())
            why = check(sits[sid], who, text)
            if why:
                drops[why] += 1
                continue
            key = (teacher, sid, who, text)
            if key in seen:
                drops["duplicate"] += 1
                continue
            seen.add(key)
            idx = per_sit[(teacher, sid)]
            per_sit[(teacher, sid)] += 1
            rows.append({"teacher": teacher, "sid": sid, "idx": idx, "who": who, "text": text,
                         "mat": has_mat(text), "file": str(f.relative_to(ML))})
    out = ML / "data" / "teacher.jsonl"
    out.parent.mkdir(exist_ok=True)
    with out.open("w", encoding="utf-8") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    by_batch = defaultdict(lambda: defaultdict(set))
    for r in rows:
        by_batch[r["teacher"]][r["sid"][:3]].add(r["sid"])
    report = {
        "kept": len(rows), "dropped": dict(drops),
        "coverage": {t: {b: f"{len(v)}/{sum(1 for s in sits if s.startswith(b))}" for b, v in sorted(bb.items())}
                     for t, bb in by_batch.items()},
        "mat_lines": sum(r["mat"] for r in rows),
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
