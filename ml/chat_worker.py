#!/usr/bin/env python3
"""Chat model worker for the game server (server/bots/chat/ModelClient.ts), on the GPU via MLX.

stdin/stdout, one JSON object per line.
  in:  {"id", "handle", "card", "lang", "mat", "ctx", "size", "max_tokens", "mix", "temp", "n"?}
       (n: candidates to sample, default by size: CANDIDATES)
  out: {"id", "text", "ms", "tokens"}            (text "" when nothing usable came out)
On start it prints {"ready": true, "run", "load_ms"} or {"ready": false, "error"}.

Run: ml/.venv/bin/python ml/chat_worker.py --run ml/runs/v2
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

ML = Path(__file__).resolve().parent
sys.path.insert(0, str(ML))


def out(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def load_model(run_dir: str):
    """Base model + the run's LoRA adapters and persona tables. Returns (model, tok, persona ctx)."""
    import mlx.core as mx
    from mlx_lm import load
    from mlx_lm.tuner.utils import linear_to_lora_layers

    import persona as P
    from chatfmt import PERSONAS

    run = Path(run_dir)
    cfg = json.loads((run / "config.json").read_text())
    base = Path(cfg["base"])
    if not base.is_absolute() or not base.exists():
        base = ML / "models" / base.name
    model, tok = load(str(base))
    model.freeze()
    linear_to_lora_layers(model, len(model.model.layers), cfg["lora"])
    layers = tuple(cfg.get("inject_layers", P.INJECT_LAYERS))
    ctx = P.attach(model, len(PERSONAS), layers)
    model.load_weights(str(run / "adapters.safetensors"), strict=False)
    P.load_tables(model, run / "persona.safetensors", layers)
    model.eval()
    mx.eval(model.parameters())
    return model, tok, ctx


# Candidates per reply, by prompt size: the most fluent usable one is said (more where the
# server has headroom; the governor only allows full context when generation is fast).
CANDIDATES = {"full": 3, "lite": 2, "min": 1}


def sample_line(model, tok, ctx, prompt: list[int], temp: float, max_tokens: int):
    """One sampled line, up to the first newline. Returns (text, tokens, mean token logprob)."""
    from mlx_lm import stream_generate
    from mlx_lm.sample_utils import make_sampler

    sampler = make_sampler(temp=temp, top_p=0.92)
    text, n, cut, lp = "", 0, False, 0.0
    for r in stream_generate(model, tok, prompt, max_tokens=max_tokens, sampler=sampler):
        text += r.text
        n += 1
        if "\n" in text:
            break
        lp += r.logprobs[r.token].item()
        if r.finish_reason is not None:
            cut = r.finish_reason == "length"
            break
    text = text.split("\n")[0].strip()
    if cut:  # hit the token cap mid-line: drop the partial last word
        text = text.rsplit(" ", 1)[0] if " " in text else ""
    return text.rstrip(" ,-—"), n, lp / max(n, 1)


def generate(model, tok, ctx, msgs: list[dict], mix: list[float] | None, temp: float, max_tokens: int,
             mat: bool = False, n: int = 1):
    """Best of n sampled lines: those a kid may say (profanity.usable), then the highest mean
    token logprob, which favors fluent Russian over word salad. Returns (text, tokens spent);
    text is "" when no candidate is usable, so the server falls back to its canned lines."""
    import mlx.core as mx
    from profanity import usable

    prompt = tok.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True)
    ctx.mix = mx.array([mix], dtype=mx.float32) if mix else None
    best, best_lp, spent = "", float("-inf"), 0
    for _ in range(max(1, n)):
        text, k, lp = sample_line(model, tok, ctx, prompt, temp, max_tokens)
        spent += k
        if usable(text, mat) and lp > best_lp:
            best, best_lp = text, lp
    return best, spent


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True, help="training run dir (adapters + persona tables)")
    args = ap.parse_args()
    t0 = time.time()
    try:
        from chatfmt import messages

        import mlxmem

        mlxmem.cap(cache_gb=0.25, memory_gb=2)  # runs beside the game: stay small
        model, tok, ctx = load_model(args.run)
    except Exception as e:  # noqa: BLE001
        out({"ready": False, "error": f"{type(e).__name__}: {e}"})
        return
    out({"ready": True, "run": args.run, "load_ms": round((time.time() - t0) * 1000)})

    for line in sys.stdin:
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        t = time.time()
        text, n = "", 0
        try:
            msgs = messages(req["handle"], req["card"], req["lang"], bool(req["mat"]), req["ctx"], req.get("size", "full"))
            size = req.get("size", "full")
            text, n = generate(model, tok, ctx, msgs, req.get("mix"), float(req.get("temp", 0.8)),
                               int(req.get("max_tokens", 24)), bool(req["mat"]),
                               int(req.get("n", CANDIDATES.get(size, 1))))
        except Exception as e:  # noqa: BLE001
            sys.stderr.write(f"chat_worker: {type(e).__name__}: {e}\n")
            text = ""
        out({"id": req.get("id"), "text": text, "ms": round((time.time() - t) * 1000), "tokens": n})


if __name__ == "__main__":
    main()
