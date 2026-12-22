#!/usr/bin/env python3
"""Rainbow Road track builder v2: the GPU half of the night (docs/neural-track-builder.md §11).

  1. pretrain  imitate real tracks, with the bots' difficulty as an input
  2. rounds    a) critics learn the bots' verdicts (labels/*.jsonl, written by scripts/label_riders.ts)
               b) the builder practices: it drafts road, the critics score it (would the bots pass it, and
                  find it as hard as asked?), and it moves toward the better drafts. A penalty keeps it
                  close to the pretrained model, so the road still looks like Gravity Defied.
               c) the real bots ride fresh drafts: that measures the round, and corrects the critics
                  wherever the builder found road that only fools them
  3. final     picks the best round by (c), and compares it with v1 the way the server serves road

Everything is saved as it goes and `night` skips what is done, so it can be killed and run again.

  ml/.venv/bin/python ml/track_builder_v2.py night --until 08:00       (the whole thing; see scripts/v2_night.sh)
  ml/.venv/bin/python ml/track_builder_v2.py pretrain --name test --mins 5 [--drop 0.1 --d 384 --layers 6 ...]
  ml/.venv/bin/python ml/track_builder_v2.py drafts --weights W --name N --n 3000
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from datetime import datetime, timedelta
from functools import partial
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mlxmem  # noqa: E402

mlxmem.cap(2, 10)
import mlx.core as mx  # noqa: E402
import mlx.nn as nn  # noqa: E402
import numpy as np  # noqa: E402

import tbnet as T  # noqa: E402
from tbnet import LEAD, PIECE, ROOT  # noqa: E402

DIR = Path(os.environ.get("V2_DIR") or ROOT / "runs/track_builder_v2").resolve()
FAST = float(os.environ.get("V2_FAST", 1))  # dry runs: divides minutes and draft counts
V1 = ROOT / "runs/track_builder_v1/best_f16.bin"  # not the shipped file: that is a later model now
OLD_LABELS = ROOT / "runs/track_builder/difficulty.tsv"
TOL = 0.15  # RAINBOW_AI_TOLERANCE


def log(*a):
    print(f"[v2 {datetime.now():%H:%M:%S}]", *a, flush=True)


_load = [0.0, 1.0]


def breathe(t0):
    """Fan control: `echo 50 > runs/track_builder_v2/load` keeps the GPU busy half the time (the bots use half
    their threads). Read every few seconds; 100 or no file = full speed. t0: when this step's work began."""
    now = time.time()
    if now - _load[0] > 5:
        try:
            _load[:] = [now, min(1.0, max(0.1, float((DIR / "load").read_text()) / 100))]
        except (OSError, ValueError):
            _load[:] = [now, 1.0]
    if _load[1] < 1:
        time.sleep(min(5, (now - t0) * (1 / _load[1] - 1)))


def write_json(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(obj, indent=1))
    tmp.rename(path)


def read_json(path: Path):
    return json.loads(path.read_text()) if path.exists() else None


def read_lines(path: Path):
    out = []
    if path.exists():
        for l in path.read_text().splitlines():
            try:
                out.append(json.loads(l))
            except json.JSONDecodeError:
                pass  # cut short by a kill, or still being written
    return out


def save_state(path: Path, tensors: dict, meta: dict):
    """Weights and meta in one file, replaced whole: a crash leaves the previous one."""
    tmp = path.with_name("tmp_" + path.name)
    mx.save_safetensors(str(tmp), tensors, {"meta": json.dumps(meta)})
    tmp.rename(path)


def load_state(path: Path):
    if not path.exists():
        return None, None
    t, m = mx.load(str(path), return_metadata=True)
    return t, json.loads(m["meta"])


def flat(prefix, d):
    return {f"{prefix}/{k}": v for k, v in d.items()}


def unflat(prefix, t):
    return {k[len(prefix) + 1:]: v for k, v in t.items() if k.startswith(prefix + "/")}


# ---------------------------------------------------------------- the bots' labels

def panel(r):
    """(difficulty 0..1, passable) as RoadJudge.panelDifficulty and judgePiece have it."""
    return sum(0.0 if x[0] else 1 - 0.5 * x[1] for x in r) / len(r), bool(r[-1][0])


def segment_labels(c: T.Corpus) -> np.ndarray:
    """Difficulty per corpus segment (impassable = 1), -1 = unknown. Old labels (difficulty.tsv) count only
    where passable: their "impassable" also covers road that was fine behind a lead-in that wasn't."""
    lab = np.full(len(c.dx), -1, np.float32)

    def put(t, w, v):
        a = c.off[t] + w * PIECE
        lab[a:min(a + PIECE, c.off[t] + c.len[t])] = v

    if OLD_LABELS.exists():
        for l in OLD_LABELS.read_text().splitlines():
            if l and l[0] != "#":
                t, w, v = map(int, l.split())
                if v <= 100:
                    put(t, w, v / 100)
    for d in read_lines(DIR / "labels/corpus.jsonl"):
        v, ok = panel(d["r"])
        put(d["t"], d["w"], v if ok else 1.0)
    return lab


# ---------------------------------------------------------------- 1. pretraining

class Sampler:
    """Training windows as fill_batch_from_corpus makes them, plus what the server really asks for: a
    start marker followed by the middle of a track (`mid`), since it seeds the model with 16 segments."""

    def __init__(self, c: T.Corpus, ctx: int, mid=0.4):
        self.c, self.S, self.mid = c, ctx, mid
        self.lab = segment_labels(c)

    def batch(self, rng, B, pool, mid=None, p_bos=0.25, drop_label=0.3, serve=False):
        c, S = self.c, self.S
        t = pool[rng.integers(0, len(pool), B)]
        n = c.len[t]
        bos = (n <= S) | (rng.random(B) < p_bos)
        start = np.where(bos, 0, 1 + (rng.random(B) * np.maximum(1, n - S)).astype(np.int64))
        fake = ~bos & (rng.random(B) < (self.mid if mid is None else mid))
        if serve:  # the pool holds tracks of at least LEAD + PIECE; score the piece after a 16-segment lead
            start = (rng.random(B) * (n - LEAD - PIECE + 1)).astype(np.int64)
            fake[:] = True
        bos = bos | fake
        o = c.off[t][:, None]
        pos = start[:, None] + np.arange(S)[None]
        mask = pos < n[:, None]
        if serve:
            mask &= (np.arange(S) >= LEAD) & (np.arange(S) < LEAD + PIECE)
        tgt = o + np.minimum(pos, n[:, None] - 1)
        prev = o + np.clip(pos - 1, 0, n[:, None] - 1)
        inside = pos < n[:, None]
        bias = np.clip((c.dy[tgt] * inside).sum(1) / np.maximum(1, (c.dx[tgt] * inside).sum(1)), -1, 1)
        p2 = c.off[t] + np.maximum(0, start - 2)
        ang0 = np.where((start >= 2) & ~bos, np.arctan2(c.dy[p2], c.dx[p2]), np.nan)
        diff = self.lab[tgt]
        if drop_label > 0:
            win = pos // PIECE - (start // PIECE)[:, None]
            gone = rng.random((B, S // PIECE + 2)) < drop_label
            diff = np.where(np.take_along_axis(gone, win, 1), -1, diff)
        f = lambda v: mx.array(np.asarray(v, np.float32))
        i = lambda v: mx.array(np.asarray(v, np.int32))
        return [i(c.bdx[prev]), i(c.bdy[prev]), mx.array(bos), f(ang0), i(c.level[t]), f(c.mean_dx[t]), f(c.rough[t]), f(bias), f(diff)], \
            i(c.bdx[tgt]), i(c.bdy[tgt]), f(mask)


def nll(a, p, x, tx, ty, m, drop=0.0):
    lx, ly = T.logits(a, p, T.features(*x), tx, drop)
    per = nn.losses.cross_entropy(lx, tx) + nn.losses.cross_entropy(ly, ty)
    return (per * m).sum() / mx.maximum(1, m.sum())


def validate(a, p, s: Sampler, batches=24):
    """std: as the C++ trainer measures it (v1: 6.558). serve: the 32 segments after a 16-segment lead, as
    in the game. label: how much knowing the bots' difficulty helps on labeled road, in nats per segment."""
    f = mx.compile(partial(nll, a, p))
    c, out = s.c, {}
    rng = np.random.default_rng(5)
    out["std"] = float(np.mean([f(*s.batch(rng, 128, c.val, mid=0, drop_label=1.1)).item() for _ in range(batches)]))
    long = c.val[c.len[c.val] >= LEAD + PIECE]
    rng = np.random.default_rng(6)
    out["serve"] = float(np.mean([f(*s.batch(rng, 128, long, drop_label=1.1, serve=True)).item() for _ in range(batches)]))
    rng, gain, w = np.random.default_rng(7), 0.0, 0.0
    for _ in range(batches):
        x, tx, ty, m = s.batch(rng, 128, long, drop_label=0, serve=True)
        m = m * (x[-1] >= 0)
        n = m.sum().item()
        gain += n * (f([*x[:-1], mx.full(x[-1].shape, -1.0)], tx, ty, m).item() - f(x, tx, ty, m).item())
        w += n
    out["label"] = gain / max(1, w)
    return {k: round(v, 4) for k, v in out.items()}


def pretrain(name, mins, arch=None, drop=0.1, lr=8e-4, B=128, seed=1, wd=0.05, stop_at=None):
    d = DIR / name
    d.mkdir(parents=True, exist_ok=True)
    done = read_json(d / "done.json")
    if done:
        return done
    a = {**T.ARCH, **(arch or {})}
    c = T.Corpus()
    s = Sampler(c, a["ctx"])
    st, meta = load_state(d / "state.safetensors")
    if st:
        p, ema, opt = unflat("p", st), unflat("e", st), {"m": unflat("m", st), "v": unflat("v", st), "t": st["t"]}
        log(f"{name}: resuming at step {meta['step']}, {meta['active'] / 60:.0f} of {mins} min done")
    else:
        p = T.init(a, seed)
        ema, opt, meta = dict(p), T.adam_init(p), {"step": 0, "active": 0.0, "best": 1e9}
        log(f"{name}: {sum(v.size for v in p.values()) / 1e6:.1f}M parameters, {mins} min, dropout {drop}")
    rng = np.random.default_rng(seed * 1000 + meta["step"])
    keys = [mx.random.state]

    @partial(mx.compile, inputs=keys, outputs=keys)
    def step(p, ema, opt, lr, x, tx, ty, m):
        loss, g = mx.value_and_grad(lambda q: nll(a, q, x, tx, ty, m, drop))(p)
        p, opt, _ = T.adam_step(p, g, opt, lr, wd)
        return p, {k: 0.999 * ema[k] + 0.001 * p[k] for k in p}, opt, loss

    metrics = (d / "metrics.jsonl").open("a")
    pool, losses, tick, saved = c.train, [], time.time(), time.time()
    every = min(180, mins * 60 / 6)
    next_eval = meta["active"] + every

    def snapshot():
        save_state(d / "state.safetensors", {**flat("p", p), **flat("e", ema), **flat("m", opt["m"]), **flat("v", opt["v"]), "t": opt["t"]}, meta)

    while True:
        # Progress is active seconds, so an interruption only stops the clock.
        now = time.time()
        meta["active"] += min(30, now - tick)
        tick = now
        frac = meta["active"] / (mins * 60)
        late = stop_at is not None and now >= stop_at
        if meta["active"] >= next_eval or frac >= 1 or late:
            v = validate(a, ema, s)
            best = v["serve"] < meta["best"]
            if best:
                meta["best"], meta["best_val"] = v["serve"], v
                T.save_anet(d / "best.bin", a, ema, f16=False)
                T.save_anet(d / "best_f16.bin", a, ema)
            log(f"{name}: step {meta['step']} ({frac:.0%}) train {np.mean(losses[-400:]) if losses else math.nan:.3f} val {v}{' *' if best else ''}")
            metrics.write(json.dumps({"step": meta["step"], "active": round(meta["active"]), **v}) + "\n")
            metrics.flush()
            s.lab = segment_labels(c)  # the bots keep labeling
            snapshot()
            saved = tick = time.time()
            next_eval = meta["active"] + every
            if frac >= 1 or late:
                break
        elif now - saved > 90:
            snapshot()
            saved = time.time()
        warm = min(1.0, (meta["step"] + 1) / 300)
        rate = lr * warm * (0.03 + 0.97 * 0.5 * (1 + math.cos(math.pi * min(1, frac))))
        t0 = time.time()
        p, ema, opt, loss = step(p, ema, opt, mx.array(rate), *s.batch(rng, B, pool))
        mx.eval(p, ema, opt, loss)
        losses.append(loss.item())
        meta["step"] += 1
        breathe(t0)
    done = {"arch": a, "steps": meta["step"], "drop": drop, "mins": mins, **meta["best_val"]}
    write_json(d / "done.json", done)
    return done


# ---------------------------------------------------------------- prompts and drafts

class Prompts:
    """Lead-ins the server could really meet: the strongest bot got through them. Half are real track, half
    (once there are drafts) the ends of drafts the bots passed, since the road mostly grows on itself."""

    def __init__(self, c: T.Corpus):
        rows = [(d["t"], d["w"]) for d in read_lines(DIR / "labels/corpus.jsonl") if d["w"] >= 1 and not d.get("alone")]
        t, w = np.array(rows).T
        i = (c.off[t] + w * PIECE - LEAD)[:, None] + np.arange(LEAD)
        cols = [c.dx[i], c.dy[i], c.level[t], c.mean_dx[t], c.rough[t], t]
        own = []
        for q in sorted((DIR / "queue").glob("*.jsonl")):
            drafts = read_lines(q)
            for l in read_lines(DIR / "labels" / q.name):
                d = drafts[l["i"]]
                if l["r"][-1][0]:
                    own.append((d["piece"][-LEAD:], d["level"], d["mean_dx"], d["rough"], d["track"]))
        val = c.split[t] == 1
        self.real = [v[~val] for v in cols]
        self.val = [v[val] for v in cols]
        self.own = None
        if len(own) > 500:
            e = np.array([o[0] for o in own])
            o = [e[..., 0], e[..., 1], *[np.array([x[k] for x in own]) for k in range(1, 5)]]
            keep = c.split[o[5]] == 0
            self.own = [v[keep] for v in o]

    def take(self, rng, n, val=False):
        def pick(cols, k):
            # Levels in equal parts, as maps come.
            i = np.concatenate([rng.choice(np.where(cols[2] == lv)[0], (k + lv) // 3) for lv in range(3)])
            return [v[i] for v in cols]

        if val:
            cols = pick(self.val, n)
        elif self.own is None:
            cols = pick(self.real, n)
        else:
            cols = [np.concatenate(z) for z in zip(pick(self.real, n - n // 2), pick(self.own, n // 2))]
        n = len(cols[0])
        base = np.array([0.25, 0.4, 0.55])[cols[2]]
        wave = base + 0.15 * np.sin(rng.random(n) * 2 * np.pi)  # RainbowAi.targetDifficulty
        target = np.where(rng.random(n) < (0 if val else 0.25), rng.uniform(0.05, 0.8, n), wave)
        bias = np.where(rng.random(n) < 0.5, 0, rng.uniform(-0.35, 0.35, n))
        return dict(dx=cols[0], dy=cols[1], level=cols[2], mean_dx=cols[3], rough=cols[4], track=cols[5], target=target, bias=bias)


def gen_args(q):
    f = lambda k: mx.array(np.asarray(q[k], np.float32))
    return [mx.array(T.BIN_DX[q["dx"]]), mx.array(T.BIN_DY[q["dy"] + 128]), mx.array(q["level"].astype(np.int32)), f("mean_dx"), f("rough"), f("bias"), f("target")]


def drafts(name, a, p, n, val=False, temps=(0.75,), seed=0):
    """Queues n drafts for the bots (scripts/label_riders.ts), once."""
    path = DIR / "queue" / f"{name}.jsonl"
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    c = T.Corpus()
    rng = np.random.default_rng(seed + 77)
    mx.random.seed(seed + 77)
    q = Prompts(c).take(rng, n, val)
    n, lines = len(q["level"]), []
    order = rng.permutation(n)
    q = {k: v[order] for k, v in q.items()}
    for k, idx in enumerate(np.array_split(np.arange(n), max(1, n // 400))):
        part = {key: v[idx] for key, v in q.items()}
        temp = temps[k % len(temps)]
        gx, gy = T.generate(a, p, *gen_args(part), temp=temp)
        gx, gy = T.DXT[np.array(gx)], T.DYT[np.array(gy)]
        for i in range(len(idx)):
            lines.append(json.dumps({"lead": np.stack([part["dx"][i], part["dy"][i]], 1).tolist(), "piece": np.stack([gx[i], gy[i]], 1).tolist(),
                                     "target": round(float(part["target"][i]), 3), "level": int(part["level"][i]), "mean_dx": round(float(part["mean_dx"][i]), 3),
                                     "rough": round(float(part["rough"][i]), 3), "track": int(part["track"][i]), "temp": temp}, separators=(",", ":")))
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text("\n".join(lines) + "\n")
    tmp.rename(path)
    log(f"queued {n} drafts as {name}")


def wait_labels(name, share=1.0, timeout=3600):
    n = len(read_lines(DIR / "queue" / f"{name}.jsonl"))
    t0 = time.time()
    while len(read_lines(DIR / "labels" / f"{name}.jsonl")) < share * n:
        if time.time() - t0 > timeout:
            log(f"gave up waiting for {name}: is scripts/label_riders.ts running?")
            return
        time.sleep(5)


def measure(name):
    """What the bots said about a set of drafts. score is RoadCritic.score with the bots' own verdicts."""
    q = read_lines(DIR / "queue" / f"{name}.jsonl")
    rows = [(q[l["i"]], *panel(l["r"])) for l in read_lines(DIR / "labels" / f"{name}.jsonl")]
    ok = np.array([r[2] for r in rows])
    d, t = np.array([r[1] for r in rows]), np.array([r[0]["target"] for r in rows])
    near = ok & (np.abs(d - t) <= TOL)
    s = [np.array(r[0]["piece"]) for r in rows]
    rng_ = np.array([np.ptp(np.concatenate([[0], np.cumsum(x[:, 1])])) for x in s])
    # One-trick road: the share of three-segment patterns that are not repeats of another (same n each time).
    grams = [tuple(x[i:i + 3].ravel()) for x in s for i in range(len(x) - 2)]
    got = [v[6] for r, k in zip(read_lines(DIR / "labels" / f"{name}.jsonl"), ok) if k for v in r["r"] if len(v) > 6 and v[6] is not None]
    return {"fun": round(float(np.mean(got)), 3) if got else None, "variety": round(len(set(grams)) / len(grams), 3), "n": len(rows), "pass": round(float(ok.mean()), 3), "on_target": round(float(near.mean()), 3),
            "score": round(float((near + 0.25 * ok).mean()), 3), "miss": round(float(np.abs(d - t)[ok].mean()), 3) if ok.any() else None,
            "follow": round(float(np.corrcoef(d, t)[0, 1]), 3), "flat": round(float((rng_ < 20).mean()), 3), "range": round(float(np.median(rng_))),
            "len": round(float(np.mean([x[:, 0].sum() for x in s]))), "walls": round(float(np.mean([((x[:, 0] <= 2) & (np.abs(x[:, 1]) >= 8)).sum() for x in s])), 2)}


# ---------------------------------------------------------------- 2a. critics

def critic_data(c: T.Corpus):
    """Every judged piece: features' inputs, the band (10 = impassable), who finished, where they crashed."""
    dx, dy, m, band, fin, crash, tries, held, own = [], [], [], [], [], [], [], [], []

    def add(lead, piece, r, track, draft):
        x = np.zeros((48, 2), np.float32)
        k = np.zeros(48, np.float32)
        if len(lead):
            x[LEAD - len(lead):LEAD] = lead
        x[LEAD:LEAD + len(piece)] = piece
        k[LEAD - len(lead):LEAD + len(piece)] = 1
        d, ok = panel(r)
        n_, c_ = np.zeros((PIECE, 4), np.float32), np.zeros((PIECE, 4), np.float32)
        for j, (done, _, _, _, falls, stall, *_) in enumerate(r):
            for f in [*falls, *([] if stall is None else [stall])]:
                if f >= 0:
                    n_[:f + 1, j] += 1
                    c_[f, j] += 1
            if done:
                n_[:len(piece), j] += 1
        dx.append(x[:, 0]); dy.append(x[:, 1]); m.append(k)
        band.append(min(9, int(d * 100 + 1e-6) // 10) if ok else 10)
        fin.append([x_[0] for x_ in r]); crash.append(c_ / np.maximum(1, n_)); tries.append(n_ / np.maximum(1, n_.max(0)))
        held.append(track % 6 == 0 or c.split[track] == 1)
        own.append(draft)

    for d in read_lines(DIR / "labels/corpus.jsonl"):
        t, a = d["t"], d["w"] * PIECE
        b = min(c.len[t], a + PIECE)
        o = c.off[t]
        seg = lambda i, j: np.stack([c.dx[o + i:o + j], c.dy[o + i:o + j]], 1)
        add([] if d.get("alone") else seg(max(0, a - LEAD), a), seg(a, b), d["r"], t, False)
    for q in sorted((DIR / "queue").glob("*.jsonl")):
        rows = read_lines(q)
        for l in read_lines(DIR / "labels" / q.name):
            r = rows[l["i"]]
            add([] if l.get("alone") else r["lead"], r["piece"], l["r"], r["track"], True)
    return [np.array(v) for v in (dx, dy, m, band, fin, crash, tries, held, own)]


def auc(score, truth):
    r = np.argsort(np.argsort(score))
    return float((r[truth].mean() - (truth.sum() - 1) / 2) / max(1, (~truth).sum()))


def fit_critic(data, seed, channels, hidden, steps, B=256):
    dx, dy, m, band, fin, crash, tries, held, own = data
    tr = np.where(~held)[0]
    # Half of every batch is the builder's own drafts: that is what the critic gets to judge.
    pr = np.where(own[tr], 0.5 / max(1, own[tr].sum()), 0.5 / max(1, (~own[tr]).sum()))
    pr = np.cumsum(pr / pr.sum())
    X, Y, F, C, N = T.critic_features(mx.array(dx), mx.array(dy), mx.array(m)), mx.array(band.astype(np.int32)), mx.array(fin.astype(np.float32)), mx.array(crash), mx.array(tries)
    mx.eval(X)
    mx.eval(Y, F, C, N)
    p = T.critic_init(seed, channels, hidden)
    mx.eval(p)
    opt, rng, keys = T.adam_init(p), np.random.default_rng(seed), [mx.random.state]

    def loss(p, i):
        o, r, f = T.critic(p, X[i], 0.2)
        w = N[i]
        return nn.losses.cross_entropy(o, Y[i]).mean() + 0.5 * nn.losses.binary_cross_entropy(r, F[i]).mean() \
            + 3 * (nn.losses.binary_cross_entropy(f, C[i], reduction="none") * w).sum() / mx.maximum(1, w.sum())

    @partial(mx.compile, inputs=keys, outputs=keys)
    def step(p, opt, lr, i):
        l, g = mx.value_and_grad(loss)(p, i)
        p, opt, _ = T.adam_step(p, g, opt, lr, wd=0.03, b2=0.999)
        return p, opt, l

    te = np.where(held)[0]
    parts = [mx.array(b.astype(np.int32)) for b in np.array_split(te, max(1, len(te) // 1024))]
    # The held-out loss with real windows and drafts counted alike, as in training.
    side = [mx.array((s_ / max(1, s_.sum())).astype(np.float32)) for s_ in (own[te], ~own[te])]

    @mx.compile
    def held_loss(p):
        return [nn.losses.cross_entropy(T.critic(p, X[i])[0], Y[i]) for i in parts]

    best, best_p = 1e9, p
    for k in range(steps):
        if k % (steps // 15) == 0 and k > 0 or k == steps - 1:
            l = mx.concatenate(held_loss(p))
            v = sum((l * w).sum().item() for w in side)
            if v < best:
                best, best_p = v, p
        f = k / steps
        lr = 2e-3 * (min(1, f / 0.2) if f < 0.2 else 0.5 * (1 + math.cos(math.pi * (f - 0.2) / 0.8)))
        t0 = time.time()
        p, opt, l = step(p, opt, mx.array(lr), mx.array(tr[np.minimum(len(tr) - 1, np.searchsorted(pr, rng.random(B)))].astype(np.int32)))
        mx.eval(p, opt)
        breathe(t0)
    p = best_p
    out = [T.critic(p, X[i]) for i in parts]
    q = np.array(mx.concatenate([mx.softmax(o[0], -1) for o in out]))
    rd = np.array(mx.concatenate([mx.sigmoid(o[1]) for o in out]))
    ok, sc = band[te] < 10, {}
    for name, sel in [("real", ~own[te]), ("drafts", own[te])]:
        if sel.sum() > 100:
            guess = (q[sel, :10] * (np.arange(10) * 0.1 + 0.05)).sum(1) / (q[sel, :10].sum(1) + 1e-9)
            k = ok[sel]
            sc[name] = {"n": int(sel.sum()), "loss": round(float(-np.log(q[sel, band[te][sel]] + 1e-9).mean()), 4), "auc": round(auc(1 - q[sel, 10], k), 4),
                        "difficultyCorr": round(float(np.corrcoef(guess[k], band[te][sel][k])[0, 1]), 3),
                        "riderAuc": [round(auc(rd[sel, j], fin[te][sel][:, j] == 1), 3) for j in range(4)]}
    return p, {"labels": len(tr), **sc}


def critics(name):
    """Three wide critics to practice against, and a small one for the server."""
    d = DIR / "critics" / name
    if (d / "done.json").exists():
        t, _ = load_state(d / "reward.safetensors")
        return [unflat(str(i), t) for i in range(3)]
    d.mkdir(parents=True, exist_ok=True)
    data = critic_data(T.Corpus())
    steps = int(np.clip(len(data[0]) * 14 / 256, 1500, 6000))
    wide, scores = [], []
    for i in range(3):
        p, s = fit_critic(data, 10 + i, 128, 128, steps)
        wide.append(p)
        scores.append(s)
    small, s = fit_critic(data, 1, 64, 96, steps)
    T.save_critic(d / "road_critic.bin", small, 64, 96, s)
    save_state(d / "reward.safetensors", {k: v for i, p in enumerate(wide) for k, v in flat(str(i), p).items()}, {})
    write_json(d / "done.json", {"served": s, "reward": scores})
    log(f"critics {name}: small {s}")
    log(f"critics {name}: wide #0 {scores[0]}")
    return wide


# ---------------------------------------------------------------- 2b. practice against the critics

class Human:
    """Pieces of real track behind their own lead-in that the strongest bot got through, on the builder's grid of
    values (else the taste critic would just learn to spot numbers the builder can't write)."""

    def __init__(self, c: T.Corpus):
        rows = [(d["t"], d["w"]) for d in read_lines(DIR / "labels/corpus.jsonl")
                if d["w"] >= 1 and not d.get("alone") and d["r"][-1][0] and (d["w"] + 1) * PIECE <= c.len[d["t"]] and c.split[d["t"]] == 0]
        t, w = np.array(rows).T
        i = (c.off[t] + w * PIECE - LEAD)[:, None] + np.arange(LEAD + PIECE)
        self.dx, self.dy = T.DXT[c.bdx[i]].astype(np.float32), T.DYT[c.bdy[i]].astype(np.float32)
        self.by_level = [np.where(c.level[t] == lv)[0] for lv in range(3)]

    def take(self, rng, n):
        i = np.concatenate([rng.choice(self.by_level[lv], (n + lv) // 3) for lv in range(3)])
        return mx.array(self.dx[i]), mx.array(self.dy[i])


def fun_data(c: T.Corpus):
    """Pieces with a lively-ride label: (features' inputs [n,48], fun 0..1, held out)."""
    dx, dy, m, fun, held = [], [], [], [], []

    def add(lead, piece, r, track):
        got = [x[6] for x in r if len(x) > 6 and x[6] is not None]
        if not got or not r[-1][0]:
            return
        x, k = np.zeros((LEAD + PIECE, 2), np.float32), np.zeros(LEAD + PIECE, np.float32)
        if len(lead):
            x[LEAD - len(lead):LEAD] = lead
        x[LEAD:LEAD + len(piece)] = piece
        k[LEAD - len(lead):LEAD + len(piece)] = 1
        dx.append(x[:, 0]); dy.append(x[:, 1]); m.append(k)
        fun.append(float(np.mean(got))); held.append(track % 6 == 0 or c.split[track] == 1)

    for d in read_lines(DIR / "labels/corpus.jsonl"):
        t, a = d["t"], d["w"] * PIECE
        o, b = c.off[t], min(c.len[t], a + PIECE)
        seg = lambda i, j: np.stack([c.dx[o + i:o + j], c.dy[o + i:o + j]], 1)
        add([] if d.get("alone") else seg(max(0, a - LEAD), a), seg(a, b), d["r"], t)
    for q in sorted((DIR / "queue").glob("*.jsonl")):
        rows = read_lines(q)
        for l in read_lines(DIR / "labels" / q.name):
            r = rows[l["i"]]
            add([] if l.get("alone") else r["lead"], r["piece"], l["r"], r["track"])
    return [np.array(v) for v in (dx, dy, m, fun, held)]


def fit_fun(seed, steps=2500, B=256):
    """A critic that guesses how lively the bots' rides will be. -> (net, held-out correlation, labels)."""
    dx, dy, m, fun, held = fun_data(T.Corpus())
    X, Y = T.critic_features(mx.array(dx), mx.array(dy), mx.array(m)), mx.array(fun.astype(np.float32))
    p, tr, te = T.critic_init(seed, 64, 96), np.where(~held)[0], np.where(held)[0]
    opt, rng = T.adam_init(p), np.random.default_rng(seed)
    mx.eval(X, Y, p)
    guess = mx.compile(lambda p, x: mx.sigmoid(T.critic(p, x)[0][:, 0]))

    @partial(mx.compile, inputs=[mx.random.state], outputs=[mx.random.state])
    def step(p, opt, lr, i):
        g = mx.grad(lambda q: ((mx.sigmoid(T.critic(q, X[i], 0.2)[0][:, 0]) - Y[i]) ** 2).mean())(p)
        p, opt, _ = T.adam_step(p, g, opt, lr, wd=0.03, b2=0.999)
        return p, opt

    def corr(p):
        return float(np.corrcoef(np.array(guess(p, X[mx.array(te.astype(np.int32))])), fun[te])[0, 1])

    best, best_p = -1.0, p
    for k in range(steps):
        t0 = time.time()
        p, opt = step(p, opt, mx.array(2e-3 * min(1, (k + 1) / 200) * 0.5 * (1 + math.cos(math.pi * k / steps))), mx.array(rng.choice(tr, B).astype(np.int32)))
        mx.eval(p, opt)
        breathe(t0)
        if k % 250 == 249 and (v := corr(p)) > best:
            best, best_p = v, p
    return best_p, best, len(tr)


TASTE_WARM = 150  # steps the taste critic trains alone before the builder starts to move


def practice(name, a, base, start, wide, mins, kl_target, lr=1e-4, P=32, K=16, temp=0.75, seed=1, stop_at=None, miss_weight=1.0, taste=0.0, fun=0.0, fun_nets=()):
    """Policy gradient: K drafts per prompt, each scored against its siblings. beta moves so that the
    builder stays about kl_target nats per segment from the pretrained model. "follow" in the log: how much
    the critics' difficulty rises per unit of difficulty asked for (1 = does as told, v1 = 0).
    taste > 0 also pays for road that a "taste critic", trained alongside, takes for real track. Without it the
    builder finds one safe shape and repeats it (§11.2). "human" in the log: how often it is fooled (0.5 = can't tell).
    fun > 0 also pays for lively rides, as guessed by fun_nets (fit_fun): the lowest guess counts."""
    d = DIR / "policy" / name
    d.mkdir(parents=True, exist_ok=True)
    if (d / "done.json").exists():
        return T.load_anet(d / "policy.bin")[1]
    st, meta = load_state(d / "state.safetensors")
    if st:
        p, opt = unflat("p", st), {"m": unflat("m", st), "v": unflat("v", st), "t": st["t"]}
        log(f"{name}: resuming at step {meta['step']}")
    else:
        p, meta = dict(start), {"step": 0, "active": 0.0, "beta": 0.3}
        opt = T.adam_init(p)
    mx.eval(p, opt, base, wide, T._DXT, T._DYT)
    corpus = T.Corpus()
    pool = Prompts(corpus)
    human = Human(corpus) if taste else None
    tp = T.critic_init(seed + 500) if taste else {}  # not saved: it warms up again after a restart
    topt, warm = (T.adam_init(tp), TASTE_WARM) if taste else (None, 0)
    mx.eval(tp)
    rng = np.random.default_rng(seed * 7919 + meta["step"])
    mx.random.seed(seed * 7919 + meta["step"])

    def reward(x, target, length, height):
        s = mx.stack([mx.stack(T.critic_score(w, x, target)) for w in wide])  # [critics, 5, B]
        # The miss is what teaches it to listen: unlike "near", it pays for every bit closer.
        each = s[:, 0] - miss_weight * s[:, 3]
        r = each.mean(0) - 0.5 * mx.sqrt(each.var(0) + 1e-9)                  # doubt where they disagree
        # Very short road is useless (the riders catch up with it), and flat road is dull; both are easy to get right.
        r = r - 0.5 * mx.maximum(0, 1 - length / 400) - 0.4 * mx.maximum(0, 1 - height / 40)
        return r, s[:, 1].mean(0), s[:, 2].mean(0), s[:, 4].mean(0)

    def loss(p, feats, tx, ty, adv, beta, bx, by):
        cut = lambda v: v[:, LEAD:]
        hx, hy = T.logits(a, p, feats, tx)
        hx, hy, bx, by, tx, ty = map(cut, (hx, hy, bx, by, tx, ty))
        lp = -(nn.losses.cross_entropy(hx / temp, tx) + nn.losses.cross_entropy(hy / temp, ty))
        kl = 0
        for h, b in ((hx, bx), (hy, by)):
            h, b = nn.log_softmax(h, -1), nn.log_softmax(b, -1)
            kl = kl + (mx.exp(h) * (h - b)).sum(-1).mean()
        return -(adv[:, None] * lp).mean() + beta * kl, kl

    # Frozen nets (critics, pretrained model) and the gradient step are compiled apart: together, MLX 0.33
    # refuses ("uncaptured inputs").
    @mx.compile
    def judge(tp, lx, ly, gx, gy, lv, md, ro, bi, tg):
        z = mx.zeros((lx.shape[0], 1), mx.int32)
        bx, by = mx.concatenate([z, lx, gx], 1), mx.concatenate([z, ly, gy], 1)
        B, S = bx.shape[0], bx.shape[1] - 1
        feats = T.features(bx[:, :-1], by[:, :-1], mx.ones((B,), mx.bool_), mx.full((B,), mx.nan), lv, md, ro, bi, mx.broadcast_to(tg[:, None], (B, S)))
        dx, dy = mx.take(T._DXT, bx[:, 1:]), mx.take(T._DYT, by[:, 1:])
        hi = mx.cumsum(dy[:, LEAD:], 1)
        height = mx.maximum(hi.max(1), 0) - mx.minimum(hi.min(1), 0)
        x = T.critic_features(dx, dy, mx.ones_like(dx))
        r, ok, near, hard = reward(x, tg, dx[:, LEAD:].sum(1), height)
        real = mx.zeros_like(r)
        if taste:
            real = T.critic(tp, x)[0][:, 0]
            r = r + taste * mx.clip(real, -4, 4) / 4
        lively = mx.zeros_like(r)
        if fun:
            lively = mx.stack([mx.sigmoid(T.critic(w, x)[0][:, 0]) for w in fun_nets]).min(0)
            r = r + fun * lively
        cov = ((hard - hard.mean()) * (tg - tg.mean())).mean()
        g = r.reshape(P, K)
        adv = ((g - g.mean(1, keepdims=True)) / (mx.sqrt(g.var(1).mean()) + 0.05)).reshape(-1)
        return (feats, bx[:, 1:], by[:, 1:], mx.clip(adv, -3, 3), *T.logits(a, base, feats, bx[:, 1:])), mx.stack([r.mean(), ok.mean(), near.mean(), mx.array(0.0), (height < 20).mean(), dx[:, LEAD:].sum(1).mean(), mx.sqrt(g.var(1)).mean(), cov / (tg.var() + 1e-6), mx.sigmoid(real).mean(), lively.mean()]), x

    @mx.compile
    def update(p, opt, lr, beta, feats, tx, ty, adv, rx, ry):
        (_, kl), gr = mx.value_and_grad(loss)(p, feats, tx, ty, adv, beta, rx, ry)
        p, opt, _ = T.adam_step(p, gr, opt, lr, wd=0.0, clip=0.5)
        return p, opt, kl

    @partial(mx.compile, inputs=[mx.random.state], outputs=[mx.random.state])
    def learn_taste(tp, topt, made, hx, hy):
        x = mx.concatenate([T.critic_features(hx, hy, mx.ones_like(hx)), made])
        y = mx.concatenate([mx.full((hx.shape[0],), 0.9), mx.full((made.shape[0],), 0.1)])
        g = mx.grad(lambda q: nn.losses.binary_cross_entropy(T.critic(q, x, 0.2)[0][:, 0], y).mean())(tp)
        tp, topt, _ = T.adam_step(tp, g, topt, 1e-3, wd=0.03, b2=0.999)
        return tp, topt

    stats, tick, saved, shown = [], time.time(), time.time(), time.time()

    def snapshot():
        save_state(d / "state.safetensors", {**flat("p", p), **flat("m", opt["m"]), **flat("v", opt["v"]), "t": opt["t"]}, meta)

    while meta["active"] < mins * 60 and (stop_at is None or time.time() < stop_at):
        t0 = time.time()
        q = pool.take(rng, P)
        q = {k: np.repeat(v, K, 0) for k, v in q.items()}
        args = gen_args(q)
        gx, gy = T.generate(a, p, *args, temp=temp)
        rate = lr * min(1, (meta["step"] + 1) / 20)
        seen, s, x = judge(tp, args[0], args[1], gx, gy, *args[2:])
        if taste:
            # Only drafts behind real lead-ins (the first half): the critic must judge the piece, not the lead-in.
            n = (P - P // 2) * K
            tp, topt = learn_taste(tp, topt, x[:n], *human.take(rng, n))
            mx.eval(tp, topt)
            if warm > 0:
                warm -= 1
                tick = time.time()
                continue
        p, opt, kl = update(p, opt, mx.array(rate), mx.array(meta["beta"]), *seen)
        mx.eval(p, opt, s, kl)
        stats.append(np.array(s))
        stats[-1][3] = kl.item()
        kl = float(np.mean([x[3] for x in stats[-10:]]))
        meta["beta"] = float(np.clip(meta["beta"] * (1.03 if kl > 1.1 * kl_target else 0.97 if kl < 0.9 * kl_target else 1), 0.02, 20))
        meta["step"] += 1
        breathe(t0)
        now = time.time()
        meta["active"] += min(30, now - tick)
        tick = now
        if now - shown > 60:
            m = np.mean(stats[-40:], 0)
            log(f"{name}: step {meta['step']} reward {m[0]:.3f} pass {m[1]:.3f} on target {m[2]:.3f} kl {m[3]:.3f} beta {meta['beta']:.2f} flat {m[4]:.2f} len {m[5]:.0f} spread {m[6]:.3f} follow {m[7]:.2f}" + (f" human {m[8]:.2f}" if taste else "") + (f" fun {m[9]:.2f}" if fun else ""))
            shown = now
        if now - saved > 90:
            snapshot()
            saved = now
    m = np.mean(stats[-40:], 0) if stats else np.zeros(10)
    T.save_anet(d / "policy.bin", a, p, f16=False)
    T.save_anet(d / "policy_f16.bin", a, p)
    write_json(d / "done.json", {"steps": meta["step"], "kl_target": kl_target, "critics_say": dict(zip(["reward", "pass", "on_target", "kl", "flat", "len"], [round(float(v), 3) for v in m[:6]]))})
    (d / "state.safetensors").unlink(missing_ok=True)
    return p


# ---------------------------------------------------------------- the night

def usable(m, base):
    """Rounds that got their score by making dull, short or repetitive road don't count."""
    return m["flat"] <= 0.25 and m["len"] >= 340 and m["variety"] >= 0.7 * base["variety"]


def night(until, mins_pre, arch, drop):
    end = datetime.now().replace(hour=int(until[:2]), minute=int(until[3:]), second=0)
    saved = read_json(DIR / "night.json")
    if saved:
        end = datetime.fromisoformat(saved["end"])
    elif end < datetime.now():
        end += timedelta(days=1)
    write_json(DIR / "night.json", {"end": end.isoformat()})
    stop = end.timestamp() - 50 * 60 / FAST  # the final comparison takes most of an hour
    left = lambda: (stop - time.time()) / 60
    log(f"practicing until {datetime.fromtimestamp(stop):%H:%M}, done by about {end:%H:%M}")

    log("pretraining:", pretrain("base", mins_pre / FAST, arch, drop, stop_at=stop - 3 * 3600 / FAST))
    a, base = T.load_anet(DIR / "base/best.bin")
    results = read_json(DIR / "rounds.json") or {}

    def judged(name, p, n=int(900 / FAST)):
        """The real bots on n drafts for held-out lead-ins: the only score that picks a winner."""
        if name not in results:
            drafts(f"{name}_val", a, p, n, val=True)
            wait_labels(f"{name}_val")
            results[name] = measure(f"{name}_val")
            write_json(DIR / "rounds.json", results)
        log(f"BOTS ON {name}: {results[name]}")
        return results[name]

    drafts("base_train", a, base, int(3000 / FAST), temps=(0.6, 0.75, 0.9))
    judged("base", base)
    wait_labels("base_train")

    # Round 1 tries three leashes; later rounds keep the best one, and try a longer one next to it.
    wide = critics("r1")
    for kl in (0.12, 0.25, 0.5):
        name = f"r1_kl{kl}"
        p = practice(name, a, base, base, wide, 10 / FAST, kl)
        drafts(f"{name}_train", a, p, int(1000 / FAST), temps=(0.6, 0.75, 0.9), seed=int(kl * 100))
        judged(name, p)
    kl_of = lambda n: read_json(DIR / "policy" / n / "done.json")["kl_target"]
    best = lambda: max((n for n in results if n != "base"), key=lambda n: (usable(results[n], results["base"]), results[n]["score"]))
    r = 2
    while left() > 35 / FAST or (DIR / "policy" / f"r{r}").exists():
        for q in (DIR / "queue").glob(f"r{r - 1}*_train.jsonl"):
            wait_labels(q.stem, 0.95)
        wide = critics(f"r{r}")
        top = best()
        kl = kl_of(top) * (1.5 if r % 2 == 0 else 1.0)
        kl = min(kl, 1.0)
        name = f"r{r}"
        log(f"round {r}: from {top}, leash {kl:.3f}, {left():.0f} min left")
        p = practice(name, a, base, T.load_anet(DIR / "policy" / top / "policy.bin")[1], wide, 14 / FAST, kl, seed=r)
        drafts(f"{name}_train", a, p, int(2500 / FAST), temps=(0.6, 0.75, 0.9), seed=r)
        judged(name, p)
        r += 1
    top = best()
    log(f"best round: {top} {results[top]}")
    write_json(DIR / "winner.json", {"round": top, "weights": str(DIR / "policy" / top / "policy_f16.bin"), **results[top]})
    critics("final")
    log("GPU part done")


def day(until, base_weights, taste, fun, kl, mins=14):
    """Rounds of practice for difficulty, taste and fun at once, each from the last (docs §11.3). The bots ride every
    round's drafts while the next one trains, and the critics learn from them. No winner is picked here."""
    end = datetime.now().replace(hour=int(until[:2]), minute=int(until[3:]), second=0).timestamp()
    a, base = T.load_anet(base_weights)
    p, r = base, 1
    while time.time() + (mins + 6) * 60 < end or (DIR / "policy" / f"day{r}").exists():
        name = f"day{r}"
        if not (DIR / "policy" / name / "done.json").exists():
            if r > 1:
                wait_labels(f"day{r - 1}_train", 0.5)
            wide = critics(name)
            nets = [fit_fun(s) for s in (r * 10, r * 10 + 1)]
            log(f"{name}: fun critics, held-out correlation {[round(n[1], 3) for n in nets]} from {nets[0][2]} labels")
            p = practice(name, a, base, p, wide, mins, kl, seed=100 + r, taste=taste, fun=fun, fun_nets=[n[0] for n in nets])
        else:
            p = T.load_anet(DIR / "policy" / name / "policy.bin")[1]
        drafts(f"{name}_train", a, p, 1500, temps=(0.6, 0.75, 0.9), seed=200 + r)
        drafts(f"{name}_val", a, p, 900, val=True)
        r += 1
    for k in range(1, r):
        wait_labels(f"day{k}_val")
        log(f"BOTS ON day{k}: {measure(f'day{k}_val')}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["night", "pretrain", "drafts", "critics", "practice", "measure", "day"])
    ap.add_argument("--name", default="test")
    ap.add_argument("--mins", type=float, default=75)
    ap.add_argument("--until", default="08:00")
    ap.add_argument("--drop", type=float, default=0.1)
    ap.add_argument("--n", type=int, default=3000)
    ap.add_argument("--weights", default=str(V1))
    ap.add_argument("--critics", default="test")
    ap.add_argument("--kl", type=float, default=0.12)
    ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--taste", type=float, default=0.0)
    ap.add_argument("--fun", type=float, default=0.0)
    for k in ("d", "layers", "heads", "ff"):
        ap.add_argument(f"--{k}", type=int, default=T.ARCH[k])
    x = ap.parse_args()
    arch = {k: getattr(x, k) for k in ("d", "layers", "heads", "ff")}
    if x.cmd == "measure":
        return print(measure(x.name))
    mlxmem.heavy_job(f"track builder v2 {x.cmd}")
    if x.cmd == "night":
        night(x.until, x.mins, arch, x.drop)
    elif x.cmd == "day":
        day(x.until, x.weights, x.taste, x.fun, x.kl)
    elif x.cmd == "pretrain":
        print(pretrain(x.name, x.mins, arch, x.drop))
    elif x.cmd == "drafts":
        drafts(x.name, *T.load_anet(x.weights), x.n, temps=(0.6, 0.75, 0.9, 1.05))
    elif x.cmd == "critics":
        critics(x.name)
    elif x.cmd == "practice":
        a, p = T.load_anet(x.weights)
        practice(x.name, a, p, p, critics(x.critics), x.mins, x.kl, x.lr, taste=x.taste)


if __name__ == "__main__":
    main()
