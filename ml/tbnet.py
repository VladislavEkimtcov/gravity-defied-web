"""The Rainbow Road track builder and road critic in MLX (GPU), for ml/track_builder_v2.py.

Same network, features and weights file (ANET) as native/gd_track_model.hpp, so what is trained here
runs in the game's ANE worker unchanged. `python ml/tbnet.py --check` compares the two.
"""
from __future__ import annotations

import json
import math
import os
import struct
from pathlib import Path

import mlx.core as mx
import mlx.nn as nn
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
LEAD, PIECE = 16, 32
DX_BOS, DY_BOS = 64, 128
DXT = np.array([*range(1, 33), *range(34, 65, 2), *range(68, 125, 4), 127], np.int32)
DYT = np.array([-128, *range(-126, -65, 4), *range(-62, -33, 2), *range(-32, 33), *range(34, 63, 2), *range(66, 123, 4), 127], np.int32)
assert len(DXT) == 64 and len(DYT) == 128


def _nearest(table: np.ndarray, values: np.ndarray) -> np.ndarray:
    d = np.abs(values[:, None] - table[None]) * 1000 + np.abs(table)[None]  # ties go to the smaller magnitude
    return d.argmin(1).astype(np.int32)


BIN_DX = _nearest(DXT, np.arange(0, 128))   # index: raw dx
BIN_DY = _nearest(DYT, np.arange(-128, 128))  # index: raw dy + 128
_DXT, _DYT = mx.array(DXT.astype(np.float32)), mx.array(DYT.astype(np.float32))


# ---------------------------------------------------------------- corpus

class Corpus:
    def __init__(self, path: Path = ROOT / "runs/track_builder/corpus.bin"):
        b = Path(path).read_bytes()
        n = struct.unpack_from("<I", b, 8)[0]
        t = np.frombuffer(b, count=n, offset=64, dtype=np.dtype([
            ("off", "<u8"), ("len", "<u4"), ("level", "u1"), ("split", "u1"), ("flags", "<u2"),
            ("mean_dx", "<f4"), ("rough", "<f4")]))
        self.off, self.len = t["off"].astype(np.int64), t["len"].astype(np.int64)
        self.level, self.split = t["level"].astype(np.int32), t["split"]
        self.mean_dx, self.rough = t["mean_dx"].copy(), t["rough"].copy()
        s = np.frombuffer(b, dtype=np.uint8, offset=64 + n * 24).reshape(-1, 2)
        self.dx, self.dy = s[:, 0].astype(np.int32), s[:, 1].view(np.int8).astype(np.int32)
        self.bdx, self.bdy = BIN_DX[self.dx], BIN_DY[self.dy + 128]
        self.train, self.val = np.where(self.split == 0)[0], np.where(self.split == 1)[0]


# ---------------------------------------------------------------- features (fill_cont_features)

def features(bdx, bdy, bos, ang0, level, mean_dx, rough, bias, diff):
    """bdx, bdy [B,S]: the previous segment's bins at each position (ignored at position 0 where bos).
    ang0 [B]: angle of the segment before position 0, NaN when none. diff [B,S]: < 0 = unknown."""
    B, S = bdx.shape
    first = mx.arange(S)[None] == 0
    is_bos = first & bos[:, None]
    live = 1.0 - is_bos.astype(mx.float32)
    dx = mx.take(_DXT, mx.minimum(bdx, 63))
    dy = mx.take(_DYT, mx.minimum(bdy, 127))
    rel = mx.cumsum(mx.where(first, 0.0, dy), axis=1)
    ang = mx.arctan2(dy, dx) * live
    prev = mx.concatenate([mx.where(mx.isnan(ang0), ang[:, 0], ang0)[:, None], ang[:, :-1]], 1)
    after_bos = (mx.arange(S)[None] == 1) & bos[:, None]
    curv = mx.where(after_bos | is_bos, 0.0, (ang - prev) / math.pi)
    known = (diff >= 0).astype(mx.float32)
    wide = lambda v: mx.broadcast_to(v[:, None], (B, S))
    f = [dx / 32 * live, dy / 32 * live, mx.log1p(dx) / 5 * live, ang / (math.pi / 2),
         mx.sqrt(dx * dx + dy * dy) / 48 * live, mx.clip(rel / 256, -4, 4) * live, 1 - live,
         *[wide((level == k).astype(mx.float32)) for k in range(3)],
         wide(mx.clip(mean_dx / 32, 0, 4)), wide(mx.clip(rough / 4, 0, 2)), wide(mx.clip(bias, -1, 1)),
         curv, mx.abs(curv), mx.sign(dy) * live, mx.clip(diff, 0, 1), known]
    tok_dx = mx.where(is_bos, DX_BOS, bdx)
    tok_dy = mx.where(is_bos, DY_BOS, bdy)
    return tok_dx, tok_dy, mx.stack([mx.broadcast_to(v, (B, S)) for v in f], -1)


# ---------------------------------------------------------------- network

ARCH = dict(ctx=64, d=384, layers=6, heads=6, ff=768, cont=18)
E, DH = 32, 128


def shapes(a):
    d, f = a["d"], a["ff"]
    s = [("dx_emb", (65, E)), ("dy_emb", (129, E)), ("w_in", (2 * E + a["cont"], d)), ("b_in", (d,)), ("pos_emb", (a["ctx"], d))]
    for l in range(a["layers"]):
        s += [(f"L{l}.ln1_g", (d,)), (f"L{l}.w_qkv", (d, 3 * d)), (f"L{l}.w_o", (d, d)),
              (f"L{l}.ln2_g", (d,)), (f"L{l}.w1", (d, f)), (f"L{l}.w2", (f, d))]
    return s + [("ln_f_g", (d,)), ("w_dx", (d, 64)), ("b_dx", (64,)), ("dx_out_emb", (64, E)), ("w_dy_h", (d, DH)),
                ("w_dy_dx", (E, DH)), ("b_dy_h", (DH,)), ("w_dy_o", (DH, 128)), ("b_dy_o", (128,))]


def init(a, seed=1):
    mx.random.seed(seed)
    res = 1 / math.sqrt(2 * a["layers"])
    p = {}
    for name, sh in shapes(a):
        k = name.split(".")[-1]
        if k.startswith("ln"):
            p[name] = mx.ones(sh)
        elif k.startswith("b_"):
            p[name] = mx.zeros(sh)
        else:
            std = {"w_in": sh[0] ** -.5, "w_qkv": sh[0] ** -.5, "w1": sh[0] ** -.5, "w_o": res * sh[0] ** -.5, "w2": res * sh[0] ** -.5,
                   "w_dy_h": sh[0] ** -.5, "w_dy_dx": sh[0] ** -.5}.get(k, 0.02)
            p[name] = mx.random.normal(sh) * std
    mx.eval(p)
    return p


def save_anet(path, a, p, f16=True):
    head = [0x54454E41, 1, 4 if f16 else 3, a["ctx"], a["d"], a["layers"], a["heads"], a["ff"], 64, 128, E, E, a["cont"], DH]
    path = Path(path)
    tmp = path.with_name(path.name + ".tmp")
    with tmp.open("wb") as f:
        f.write(struct.pack("<14I", *head))
        for name, _ in shapes(a):
            f.write(np.array(p[name]).astype("<f2" if f16 else "<f4").tobytes())
        f.flush()
        os.fsync(f.fileno())
    tmp.rename(path)


def load_anet(path):
    b = Path(path).read_bytes()
    h = struct.unpack_from("<14I", b)
    assert h[0] == 0x54454E41 and h[8:12] == (64, 128, E, E) and h[13] == DH, h
    a = dict(ctx=h[3], d=h[4], layers=h[5], heads=h[6], ff=h[7], cont=h[12])
    dt, at, p = np.dtype("<f2" if h[2] == 4 else "<f4"), 56, {}
    for name, sh in shapes(a):
        n = int(np.prod(sh))
        p[name] = mx.array(np.frombuffer(b, dt, n, at).astype(np.float32).reshape(sh))
        at += n * dt.itemsize
    assert at == len(b)
    return a, p


def _embed(a, p, tdx, tdy, cont, at=0):
    x = mx.concatenate([p["dx_emb"][tdx], p["dy_emb"][tdy], cont[..., :a["cont"]]], -1)
    return x @ p["w_in"] + p["b_in"] + p["pos_emb"][at:at + x.shape[1]]


def trunk(a, p, x, drop=0.0, cache=None):
    """x [B,S,D] -> final hidden states. With `cache` (a list of (k, v) per layer), x continues it."""
    B, S, D = x.shape
    H = a["heads"]
    dropout = (lambda v: v * mx.random.bernoulli(1 - drop, v.shape) / (1 - drop)) if drop else (lambda v: v)
    new = []
    for l in range(a["layers"]):
        w = lambda k: p[f"L{l}.{k}"]
        qkv = mx.fast.rms_norm(x, w("ln1_g"), 1e-5) @ w("w_qkv")
        q, k, v = [u.reshape(B, S, H, D // H).transpose(0, 2, 1, 3) for u in mx.split(qkv, 3, -1)]
        if cache:
            k, v = mx.concatenate([cache[l][0], k], 2), mx.concatenate([cache[l][1], v], 2)
        new.append((k, v))
        o = mx.fast.scaled_dot_product_attention(q, k, v, scale=(D // H) ** -.5, mask="causal" if S > 1 else None)
        x = x + dropout(o.transpose(0, 2, 1, 3).reshape(B, S, D) @ w("w_o"))
        x = x + dropout(nn.silu(mx.fast.rms_norm(x, w("ln2_g"), 1e-5) @ w("w1")) @ w("w2"))
    return mx.fast.rms_norm(x, p["ln_f_g"], 1e-5), new


def head_dx(p, h):
    return h @ p["w_dx"] + p["b_dx"]


def head_dy(p, h, bdx):
    return nn.silu(h @ p["w_dy_h"] + p["b_dy_h"] + p["dx_out_emb"][bdx] @ p["w_dy_dx"]) @ p["w_dy_o"] + p["b_dy_o"]


def logits(a, p, feats, tgt_dx, drop=0.0):
    h, _ = trunk(a, p, _embed(a, p, *feats), drop)
    return head_dx(p, h), head_dy(p, h, tgt_dx)


# ---------------------------------------------------------------- sampling, as the server does it

def _pick(lg, temp, top_p, greedy):
    if greedy:
        return lg.argmax(-1)
    pr = mx.softmax(lg / temp, -1)
    order = mx.argsort(-pr, -1)
    s = mx.take_along_axis(pr, order, -1)
    keep = (mx.cumsum(s, -1) - s) < top_p
    c = mx.random.categorical(mx.where(keep, mx.log(s + 1e-20), -mx.inf))
    return mx.take_along_axis(order, c[:, None], -1)[:, 0]


def generate(a, p, lead_dx, lead_dy, level, mean_dx, rough, bias, diff, temp=0.75, top_p=0.92, count=PIECE, greedy=False):
    """lead_* [B,16] bins -> (bdx, bdy) [B,count]. The vertical bias is fixed for the whole chunk."""
    B, n = lead_dx.shape
    z = mx.zeros((B, 1), mx.int32)
    bdx, bdy = mx.concatenate([z, lead_dx], 1), mx.concatenate([z, lead_dy], 1)
    bos, nan = mx.ones((B,), mx.bool_), mx.full((B,), mx.nan)
    d = lambda s: mx.broadcast_to(diff[:, None], (B, s))
    cache, start = None, 0
    for k in range(count):
        # Features need the whole history (height so far, last angle); only the new rows go through the net.
        f = features(bdx, bdy, bos, nan, level, mean_dx, rough, bias, d(bdx.shape[1]))
        x = _embed(a, p, *[v[:, start:] for v in f], at=start)
        h, cache = trunk(a, p, x, cache=cache)
        start = bdx.shape[1]
        nx = _pick(head_dx(p, h[:, -1]), temp, top_p, greedy)
        ny = _pick(head_dy(p, h[:, -1], nx), temp, top_p, greedy)
        bdx, bdy = mx.concatenate([bdx, nx[:, None].astype(mx.int32)], 1), mx.concatenate([bdy, ny[:, None].astype(mx.int32)], 1)
        mx.async_eval(bdx, bdy, cache)
    return bdx[:, n + 1:], bdy[:, n + 1:]


# ---------------------------------------------------------------- AdamW

def adam_init(p):
    return {"m": {k: mx.zeros_like(v) for k, v in p.items()}, "v": {k: mx.zeros_like(v) for k, v in p.items()}, "t": mx.array(0.0)}


def adam_step(p, g, s, lr, wd=0.01, clip=1.0, b1=0.9, b2=0.95):
    norm = mx.sqrt(sum((v * v).sum() for v in g.values()))
    ok = mx.isfinite(norm)  # a bad step changes nothing
    c = mx.minimum(1.0, clip / (norm + 1e-6))
    t = s["t"] + ok
    out, m2, v2 = {}, {}, {}
    fix = mx.sqrt(1 - b2 ** t) / mx.maximum(1 - b1 ** t, 1e-8)
    for k, w in p.items():
        gk = mx.where(ok, g[k] * c, 0.0)
        m = b1 * s["m"][k] + (1 - b1) * gk
        v = b2 * s["v"][k] + (1 - b2) * gk * gk
        decay = wd if k.split(".")[-1].startswith("w") or k.endswith("weight") else 0.0
        out[k] = mx.where(ok, w * (1 - lr * decay) - lr * fix * m / (mx.sqrt(v) + 1e-8), w)
        m2[k], v2[k] = mx.where(ok, m, s["m"][k]), mx.where(ok, v, s["v"][k])
    return out, {"m": m2, "v": v2, "t": t}, norm


# ---------------------------------------------------------------- road critic (server/bots/RoadCritic.ts)

RIDERS = 4


def critic_features(dx, dy, mask):
    """[B,48,8] from raw deltas: the lead right-aligned in the first 16, the piece after it, mask 0 on gaps."""
    dx = mx.maximum(dx, 1.0)
    lead = mx.broadcast_to(mx.arange(LEAD + PIECE)[None] < LEAD, dx.shape).astype(mx.float32)
    f = mx.stack([dx / 32, mx.log(dx) / 3, dy / 32, mx.sign(dy) * mx.log1p(mx.abs(dy)) / 3, mx.arctan(dy / dx), lead,
                  mx.ones_like(dx), ((dx <= 2) & (mx.abs(dy) >= 8)).astype(mx.float32)], -1)
    return f * mask[..., None]


def critic_init(seed, channels=64, hidden=96):
    mx.random.seed(seed)
    c = channels
    u = lambda sh, fan: mx.random.uniform(-1, 1, sh) / math.sqrt(fan)
    p = {}
    for i, n in enumerate([8, c, c]):
        p[f"conv.{i}.weight"], p[f"conv.{i}.bias"] = u((c, 5, n), 5 * n), u((c,), 5 * n)
    p["hidden.weight"], p["hidden.bias"] = u((hidden, 4 * c), 4 * c), u((hidden,), 4 * c)
    p["out.weight"], p["out.bias"] = u((11, hidden), hidden), u((11,), hidden)
    p["riders.weight"], p["riders.bias"] = u((RIDERS, hidden), hidden), u((RIDERS,), hidden)       # does each bot finish
    p["falls.weight"], p["falls.bias"] = u((RIDERS, c), c), mx.full((RIDERS,), -3.0)               # does it crash on this segment
    return p


def critic(p, x, drop=0.0):
    """-> (11 band logits, 4 finish logits, [B,32,4] crash logits per segment)."""
    dropout = (lambda v: v * mx.random.bernoulli(1 - drop, v.shape) / (1 - drop)) if drop else (lambda v: v)
    h = None
    for i in range(3):
        y = nn.silu(mx.conv1d(x if h is None else h, p[f"conv.{i}.weight"], padding=2 << i, dilation=1 << i) + p[f"conv.{i}.bias"])
        h = y if h is None else h + y
    lead, piece = h[:, :LEAD], h[:, LEAD:]
    pool = mx.concatenate([piece.mean(1), piece.max(1), lead.mean(1), lead.max(1)], 1)
    z = dropout(nn.silu(dropout(pool) @ p["hidden.weight"].T + p["hidden.bias"]))
    lin = lambda k, v: v @ p[f"{k}.weight"].T + p[f"{k}.bias"]
    return lin("out", z), lin("riders", z), lin("falls", piece)


def critic_score(p, x, target, tol=0.15):
    """-> RoadCritic.score (chance of passable and within tol of the target, plus a quarter of passable), chance of
    passable, chance of near the target, expected miss, expected difficulty (impassable = 1)."""
    full = mx.softmax(critic(p, x)[0], -1)
    mid = mx.concatenate([mx.arange(10) * 0.1 + 0.05, mx.ones((1,))])
    miss, hard = (full * mx.abs(mid[None] - target[:, None])).sum(-1), (full * mid[None]).sum(-1)
    pr = full[:, :10]
    b = mx.arange(10)[None]
    lo, hi = (target[:, None] - tol) * 10, (target[:, None] + tol) * 10
    near = (pr * mx.maximum(0, mx.minimum(hi, b + 1) - mx.maximum(lo, b))).sum(-1)
    return near + 0.25 * pr.sum(-1), pr.sum(-1), near, miss, hard


def save_critic(path, p, channels, hidden, scores):
    lead = [[20, 0], [16, 6], [2, 12], [30, -4]]
    piece = [[8 + 3 * (i % 5), [0, 9, -7, 25, -30, 3, 1][i % 7]] for i in range(PIECE)]
    d = np.zeros((1, 48, 2), np.float32)
    m = np.zeros((1, 48), np.float32)
    d[0, 12:16], d[0, 16:], m[0, 12:] = lead, piece, 1
    out, riders, falls = critic(p, critic_features(mx.array(d[..., 0]), mx.array(d[..., 1]), mx.array(m)))
    r6 = lambda v: np.round(np.array(v, np.float64), 6).tolist()
    w = {k: np.array(v).transpose(0, 2, 1) if k.startswith("conv") and k.endswith("weight") else np.array(v) for k, v in p.items()}
    head = json.dumps({"format": 1, "channels": channels, "hidden": hidden, "scores": scores,
                       "tensors": [[k, list(v.shape)] for k, v in w.items()],
                       "example": {"lead": lead, "piece": piece, "probs": r6(mx.softmax(out, -1)[0]),
                                   "riders": r6(mx.sigmoid(riders)[0]), "falls": r6(mx.sigmoid(falls)[0])}}).encode()
    head += b" " * (-len(head) % 4)
    path = Path(path)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(struct.pack("<I", len(head)) + head + b"".join(v.astype("<f4").tobytes() for v in w.values()))
    tmp.rename(path)
