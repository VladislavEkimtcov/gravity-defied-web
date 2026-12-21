#!/usr/bin/env python3
"""LoRA + persona-vector fine-tune of Qwen2.5-0.5B-Instruct on the forum chat set (MLX, GPU).

Writes ml/runs/<name>/: adapters.safetensors (LoRA), persona.safetensors (persona tables,
gain folded in), config.json, metrics.jsonl (train/valid curves, persona ablations).

Run: ml/.venv/bin/python ml/train.py --name v1 [--epochs 3]
"""
from __future__ import annotations

import argparse
import json
import math
import random
import sys
import time
from pathlib import Path

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
import numpy as np
from mlx.utils import tree_flatten, tree_map
from mlx_lm import load
from mlx_lm.tuner.utils import linear_to_lora_layers

sys.path.insert(0, str(Path(__file__).resolve().parent))
import persona as P  # noqa: E402
from chatfmt import PERSONAS  # noqa: E402

ML = Path(__file__).resolve().parent
LORA_KEYS = ["self_attn.q_proj", "self_attn.k_proj", "self_attn.v_proj", "self_attn.o_proj",
             "mlp.gate_proj", "mlp.up_proj", "mlp.down_proj"]


def encode(tok, rows, max_len):
    out = []
    for r in rows:
        msgs = r["messages"]
        prompt = tok.apply_chat_template(msgs[:-1], add_generation_prompt=True, tokenize=True)
        full = tok.apply_chat_template(msgs, tokenize=True)
        if full[: len(prompt)] != prompt:
            continue
        full = full[:max_len]
        if len(full) <= len(prompt):
            continue
        out.append({"ids": full, "start": len(prompt), "p": r["mix"], "lang": r["lang"], "kind": r["kind"]})
    return out


def batches(data, bs, rng, shuffle=True):
    """Yields (tokens, pos, tgt, w, mixes). The loss is taken only on the reply: pos are the
    hidden-state positions that predict the reply tokens tgt (w = 0 on padding), so the
    152k-wide vocabulary projection runs on ~40 positions per sample instead of ~360."""
    idx = list(range(len(data)))
    if shuffle:
        rng.shuffle(idx)
    for i in range(0, len(idx), bs):
        chunk = [data[j] for j in idx[i:i + bs]]
        L = max(len(c["ids"]) for c in chunk)
        R = max(len(c["ids"]) - c["start"] for c in chunk)
        x = np.zeros((len(chunk), L), dtype=np.int32)
        pos = np.zeros((len(chunk), R), dtype=np.int32)
        tgt = np.zeros((len(chunk), R), dtype=np.int32)
        w = np.zeros((len(chunk), R), dtype=np.float32)
        for k, c in enumerate(chunk):
            ids = c["ids"]
            x[k, : len(ids)] = ids
            n = len(ids) - c["start"]
            pos[k, :n] = np.arange(c["start"] - 1, len(ids) - 1)
            tgt[k, :n] = ids[c["start"]:]
            w[k, :n] = 1.0
        yield mx.array(x), mx.array(pos), mx.array(tgt), mx.array(w), [c["p"] for c in chunk]


def mix_for(mixes, n, mode, rng, drop):
    """Persona weights per sample: the kid's own ("true", zeroed with prob `drop`), none ("zero"),
    or the kid's weights rotated to other archetypes ("wrong")."""
    mix = np.zeros((len(mixes), n), dtype=np.float32)
    for k, p in enumerate(mixes):
        if mode == "true":
            if rng.random() >= drop:
                mix[k] = p
        elif mode == "wrong":
            mix[k] = np.roll(p, 1 + rng.randrange(n - 1))
    return mx.array(mix)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="v1")
    ap.add_argument("--base", default=str(ML / "models" / "qwen2.5-0.5b-instruct"))
    ap.add_argument("--epochs", type=float, default=3)
    ap.add_argument("--bs", type=int, default=16)
    ap.add_argument("--lr", type=float, default=5e-5)  # 2e-4 diverged (LoRA scale 10, persona gain 8)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--max-len", type=int, default=320)
    ap.add_argument("--persona-drop", type=float, default=0.3)
    ap.add_argument("--eval-every", type=int, default=150)
    ap.add_argument("--micro", type=int, default=4, help="micro-batch size (gradients accumulated to --bs); bounds GPU memory")
    ap.add_argument("--clip", type=float, default=1.0, help="gradient norm clip")
    ap.add_argument("--max-steps", type=int, default=0, help="stop early (smoke tests)")
    args = ap.parse_args()
    import mlxmem
    mlxmem.heavy_job(f"train {args.name}")
    mlxmem.cap(cache_gb=2, memory_gb=10)

    out = ML / "runs" / args.name
    out.mkdir(parents=True, exist_ok=True)
    rng = random.Random(0)
    mx.random.seed(0)

    model, tok = load(args.base)
    model.freeze()
    lora_cfg = {"rank": args.rank, "scale": 10.0, "dropout": 0.05, "keys": LORA_KEYS}
    linear_to_lora_layers(model, len(model.model.layers), lora_cfg)
    ctx = P.attach(model, len(PERSONAS))
    n_train = sum(v.size for _, v in tree_flatten(model.trainable_parameters()))
    print(f"trainable params: {n_train / 1e6:.2f}M", flush=True)

    load_rows = lambda n: [json.loads(l) for l in (ML / "data" / f"{n}.jsonl").open(encoding="utf-8")]
    train = encode(tok, load_rows("sft_train"), args.max_len)
    valid = encode(tok, load_rows("sft_valid"), args.max_len)
    print(f"train {len(train)} valid {len(valid)}", flush=True)

    steps = math.ceil(len(train) / args.bs * args.epochs)
    if args.max_steps:
        steps = min(steps, args.max_steps)
    sched = optim.join_schedules([optim.linear_schedule(1e-6, args.lr, 50),
                                  optim.cosine_decay(args.lr, max(1, steps - 50), 1e-5)], [50])
    opt = optim.AdamW(learning_rate=sched, weight_decay=0.0)

    def head(h):
        if model.args.tie_word_embeddings:
            return model.model.embed_tokens.as_linear(h)
        return model.lm_head(h)

    def loss_fn(model, x, pos, tgt, w, mix):
        ctx.mix = mix
        h = model.model(x[:, :-1])
        h = mx.take_along_axis(h, pos[..., None], axis=1)
        logits = head(h).astype(mx.float32)
        ce = nn.losses.cross_entropy(logits, tgt) * w
        return ce.sum() / w.sum(), w.sum()

    vg = nn.value_and_grad(model, loss_fn)

    def evaluate(mode):
        tot, cnt = 0.0, 0.0
        erng = random.Random(1)
        for x, pos, tgt, w, pids in batches(valid, args.micro, erng, shuffle=False):
            ctx.mix = None
            l, n = loss_fn(model, x, pos, tgt, w, mix_for(pids, len(PERSONAS), mode, erng, 0.0))
            mx.eval(l, n)
            tot += l.item() * n.item()
            cnt += n.item()
        return tot / max(cnt, 1)

    metrics = (out / "metrics.jsonl").open("w")
    model.eval()
    base = {"step": 0, **{f"valid_{k}": evaluate(k) for k in ("true", "zero", "wrong")}}
    print(base, flush=True)
    metrics.write(json.dumps(base) + "\n")
    model.train()

    best = {"loss": float("inf"), "step": 0}

    def save(at_step: int) -> None:
        """Write the run's weights and config: called at each eval that beats the best so far."""
        lora = {k: v for k, v in tree_flatten(model.trainable_parameters()) if "lora_" in k}
        mx.save_safetensors(str(out / "adapters.safetensors"), lora)
        mx.save_safetensors(str(out / "persona.safetensors"), P.tables(model))
        (out / "config.json").write_text(json.dumps({
            "base": args.base, "lora": lora_cfg, "personas": PERSONAS, "inject_layers": list(P.INJECT_LAYERS),
            "epochs": args.epochs, "bs": args.bs, "lr": args.lr, "clip": args.clip, "steps": steps, "saved_step": at_step,
            "persona_drop": args.persona_drop, "train_samples": len(train), "valid_samples": len(valid),
        }, indent=2))

    step, t0, run_loss = 0, time.time(), []
    done = False
    while not done:
        for x, pos, tgt, w, pids in batches(train, args.bs, rng):
            mix = mix_for(pids, len(PERSONAS), "true", rng, args.persona_drop)
            # Accumulate over micro-batches, weighting each by its reply tokens: the same gradient
            # as the whole batch at once, with a quarter of the activations (peak ~14 GB at 16).
            grads, loss, total = None, mx.array(0.0), w.sum()
            for j in range(0, x.shape[0], args.micro):
                s = slice(j, j + args.micro)
                (l, n), g = vg(model, x[s], pos[s], tgt[s], w[s], mix[s])
                share = n / total
                g = tree_map(lambda a: a * share, g)
                grads = g if grads is None else tree_map(mx.add, grads, g)
                loss = loss + l * share
                mx.eval(grads, loss)
            grads, _ = optim.clip_grad_norm(grads, args.clip)
            opt.update(model, grads)
            mx.eval(model.trainable_parameters(), opt.state, loss)
            run_loss.append(loss.item())
            step += 1
            if step % 25 == 0:
                rate = step / (time.time() - t0)
                print(f"step {step}/{steps} loss {np.mean(run_loss[-25:]):.3f} {rate:.2f} it/s", flush=True)
            if step % args.eval_every == 0 or step == steps:
                model.eval()
                rec = {"step": step, "train": float(np.mean(run_loss[-args.eval_every:])),
                       **{f"valid_{k}": evaluate(k) for k in ("true", "zero", "wrong")},
                       "elapsed_s": round(time.time() - t0)}
                model.train()
                print(rec, mlxmem.report(), flush=True)
                metrics.write(json.dumps(rec) + "\n")
                metrics.flush()
                if rec["valid_true"] < best["loss"]:
                    best.update(loss=rec["valid_true"], step=step)
                    save(step)
                    print(f"saved best (step {step})", flush=True)
            if step >= steps:
                done = True
                break

    print(f"done: best valid {best['loss']:.3f} at step {best['step']}, saved in {out}", flush=True)


if __name__ == "__main__":
    main()
