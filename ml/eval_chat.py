#!/usr/bin/env python3
"""Judge a trained chat run on the held-out situations (ml/data/sft_valid.jsonl).

1. Every validation prompt, sampled the way the server does: empty replies, lobby language,
   swearing when it is off, slurs, lines cut at the token cap, length, repeats, speed.
2. The same situations voiced by contrasting kids, to see whether they can be told apart.

Writes ml/runs/<run>/eval.json and eval.txt (the sample lines). Uses the GPU.

Run: ml/.venv/bin/python ml/eval_chat.py --run ml/runs/v2
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import time
from collections import Counter
from pathlib import Path

ML = Path(__file__).resolve().parent
sys.path.insert(0, str(ML))
from chat_worker import CANDIDATES, generate, load_model  # noqa: E402
from chatfmt import persona_mix, system_prompt  # noqa: E402
from profanity import has_mat, has_never  # noqa: E402

CAP = {"full": 40, "lite": 36, "min": 28}  # server/bots/chat/ChatDirector.ts MAX_TOKENS
CYR = re.compile(r"[а-яёА-ЯЁ]")
LAT = re.compile(r"[a-zA-Z]")
SWAP = {"ru": ["Kolyan_K750", "Katyusha_moto", "MaksimKa", "vovan_siemens", "Zhenek"],
        "en": ["mike_n73", "Emz", "kev_modz", "xXTylerXx"]}


def lang_ok(text: str, lang: str) -> bool:
    c, l = len(CYR.findall(text)), len(LAT.findall(text))
    return c >= l if lang == "ru" else c == 0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    ap.add_argument("--n", type=int, default=0, help="limit validation prompts (0 = all)")
    ap.add_argument("--kinds", default="teacher,synthetic,forum", help="sample kinds to score")
    ap.add_argument("--single", action="store_true", help="one candidate per reply (no best-of)")
    ap.add_argument("--swap", type=int, default=12, help="situations per language for the swap test")
    args = ap.parse_args()
    import mlxmem
    mlxmem.heavy_job(f"eval {args.run}")
    mlxmem.cap(cache_gb=1, memory_gb=4)
    run = Path(args.run)
    rng = random.Random(7)
    kids = {k["handle"]: k for k in json.loads((ML.parent / "server/bots/chat/kids.json").read_text())["kids"]}
    kinds = set(args.kinds.split(","))
    rows = [r for r in (json.loads(l) for l in (ML / "data" / "sft_valid.jsonl").open(encoding="utf-8"))
            if r["kind"] in kinds]
    if args.n:
        rows = rows[: args.n]

    t0 = time.time()
    model, tok, ctx = load_model(str(run))
    print(f"loaded in {time.time() - t0:.1f}s", flush=True)

    import mlx.core as mx
    import mlx.nn as nn

    # Mean token loss of the reference replies: comparable across runs on the same prompts.
    nll, cnt = 0.0, 0
    for r in rows:
        p_ids = tok.apply_chat_template(r["messages"][:-1], add_generation_prompt=True, tokenize=True)
        f_ids = tok.apply_chat_template(r["messages"], tokenize=True)
        if f_ids[: len(p_ids)] != p_ids:
            continue
        ctx.mix = mx.array([r["mix"]], dtype=mx.float32)
        x = mx.array([f_ids])
        logits = model(x[:, :-1]).astype(mx.float32)
        ce = nn.losses.cross_entropy(logits[:, len(p_ids) - 1:], x[:, len(p_ids):])
        nll += ce.sum().item()
        cnt += ce.size
    ref_loss = round(nll / max(cnt, 1), 4)
    print(f"reference loss {ref_loss}", flush=True)

    out_lines: list[str] = []
    gen: list[dict] = []
    ms_tok: list[float] = []
    for i, r in enumerate(rows):
        msgs = r["messages"][:-1]
        handle = msgs[0]["content"].split(",")[0].removeprefix("You are ")
        talk = kids.get(handle, {}).get("talk", 0.5)
        t = time.time()
        cands = 1 if args.single else CANDIDATES[r["size"]]
        text, n = generate(model, tok, ctx, msgs, r["mix"], 0.7 + 0.2 * talk, CAP[r["size"]], r["mat"], cands)
        ms = (time.time() - t) * 1000
        ms_tok.append(ms / max(n, 1))
        gen.append({"text": text, "n": n, "lang": r["lang"], "mat": r["mat"], "size": r["size"],
                    "kind": r["kind"], "who": handle, "ref": r["messages"][-1]["content"]})
        if i % 50 == 0:
            print(f"{i}/{len(rows)}", flush=True)

    def share(pred, of=None) -> float:
        pool = [g for g in gen if of is None or of(g)]
        return round(sum(1 for g in pool if pred(g)) / max(len(pool), 1), 3)

    texts = Counter(g["text"].lower() for g in gen if g["text"])
    report = {
        "run": str(run), "prompts": len(gen), "ref_loss": ref_loss,
        "no_usable_line": share(lambda g: not g["text"]),
        "wrong_language": share(lambda g: g["text"] and not lang_ok(g["text"], g["lang"])),
        "swearing_when_off": share(lambda g: has_mat(g["text"]), lambda g: not g["mat"]),
        "swearing_when_on": share(lambda g: has_mat(g["text"]), lambda g: g["mat"]),
        "slur": share(lambda g: has_never(g["text"])),
        "candidates": "1" if args.single else CANDIDATES,
        "over_160_chars": share(lambda g: len(g["text"]) > 160),
        "chars_mean": round(sum(len(g["text"]) for g in gen) / max(len(gen), 1), 1),
        "ref_chars_mean": round(sum(len(g["ref"]) for g in gen) / max(len(gen), 1), 1),
        "distinct": round(len(texts) / max(sum(texts.values()), 1), 3),
        "top_repeats": [[t, c] for t, c in texts.most_common(8) if c > 1],
        "ms_per_token_median": round(sorted(ms_tok)[len(ms_tok) // 2], 1),
    }
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)

    out_lines.append("# Validation samples (generated | reference)")
    for g in rng.sample(gen, min(60, len(gen))):
        out_lines.append(f"[{g['lang']} {g['size']} mat={int(g['mat'])} {g['kind']}] {g['who']}: {g['text']}")
        out_lines.append(f"    ref: {g['ref']}")

    out_lines.append("\n# Same situation, different kids")
    for lang, handles in SWAP.items():
        pool = [r for r in rows if r["lang"] == lang and r["size"] == "full"]
        for r in rng.sample(pool, min(args.swap, len(pool))):
            user = r["messages"][1]["content"]
            out_lines.append("\n" + "\n".join("  > " + l for l in user.splitlines()))
            for h in handles:
                k = kids[h]
                msgs = [{"role": "system", "content": system_prompt(h, k["card"], lang, r["mat"])},
                        {"role": "user", "content": user}]
                text, _ = generate(model, tok, ctx, msgs, persona_mix(k["persona"]), 0.7 + 0.2 * k["talk"], CAP["full"],
                                   r["mat"], 1 if args.single else CANDIDATES["full"])
                out_lines.append(f"  {h:>14}: {text}")

    tag = ("-single" if args.single else "") + ("" if args.kinds == "teacher,synthetic,forum" else "-" + args.kinds.replace(",", "+"))
    (run / f"eval{tag}.json").write_text(json.dumps(report, ensure_ascii=False, indent=2))
    (run / f"eval{tag}.txt").write_text("\n".join(out_lines) + "\n", encoding="utf-8")
    print(f"wrote {run}/eval{tag}.json and .txt;", mlxmem.report())


if __name__ == "__main__":
    main()
