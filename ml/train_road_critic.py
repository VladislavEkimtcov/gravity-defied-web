#!/usr/bin/env python3
"""Trains the road critic: a small conv net that predicts what the bot panel will say about a piece of
road, from its 32 segments and the 16 before them (docs/neural-track-builder.md). The server drafts many
Rainbow Road candidates, and only sends the ones the critic likes to the (slow) bots.

Labels: runs/track_builder/difficulty.tsv (scripts/label_track_difficulty.ts). Output classes: passable
with difficulty in [0, .1), [.1, .2) ... [.9, 1], and impassable. A sixth of the labeled tracks is held out.

Output, read by server/bots/RoadCritic.ts: u32 header length, JSON header (sizes, held-out scores, and an
example with its expected output, checked by the tests), then the fp32 tensors in the header's order.

Run (about a minute, CPU): ml/.venv/bin/python ml/train_road_critic.py [--labels ...] [--out ...]
"""
from __future__ import annotations

import argparse
import json
import struct
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

ROOT = Path(__file__).resolve().parent.parent
LEAD, PIECE, CHANNELS, HIDDEN, CLASSES = 16, 32, 64, 96, 11
IMPASSABLE = 255


def load_corpus(path: Path):
    b = path.read_bytes()
    n = struct.unpack_from("<I", b, 8)[0]
    index = np.frombuffer(b, count=n, offset=64, dtype=np.dtype([
        ("off", "<u8"), ("len", "<u4"), ("level", "u1"), ("split", "u1"), ("flags", "<u2"),
        ("mean_dx", "<f4"), ("roughness", "<f4")]))
    segs = np.frombuffer(b, dtype=np.uint8, offset=64 + n * 24).reshape(-1, 2)
    return index, segs[:, 0].astype(np.float32), segs[:, 1].view(np.int8).astype(np.float32)


def features(lead: np.ndarray, piece: np.ndarray) -> np.ndarray:
    """[8, 48] from (n, 2) arrays of (dx, dy). The lead is right-aligned, the piece left-aligned; gaps are 0.
    Keep in step with RoadCritic.ts."""
    d = np.zeros((LEAD + PIECE, 2), np.float32)
    m = np.zeros(LEAD + PIECE, np.float32)
    d[LEAD - len(lead):LEAD] = lead
    d[LEAD:LEAD + len(piece)] = piece
    m[LEAD - len(lead):LEAD + len(piece)] = 1
    dx, dy = np.maximum(d[:, 0], 1), d[:, 1]
    is_lead = np.arange(LEAD + PIECE) < LEAD
    f = np.stack([dx / 32, np.log(dx) / 3, dy / 32, np.sign(dy) * np.log1p(np.abs(dy)) / 3,
                  np.arctan(dy / dx), is_lead, m, (dx <= 2) & (np.abs(dy) >= 8)])
    return (f * m).astype(np.float32)


class Critic(nn.Module):
    def __init__(self):
        super().__init__()
        c = CHANNELS
        self.conv = nn.ModuleList([nn.Conv1d(8, c, 5, padding=2), nn.Conv1d(c, c, 5, padding=4, dilation=2),
                                   nn.Conv1d(c, c, 5, padding=8, dilation=4)])
        self.hidden = nn.Linear(4 * c, HIDDEN)
        self.out = nn.Linear(HIDDEN, CLASSES)
        self.drop = nn.Dropout(0.2)

    def forward(self, x):
        h = F.silu(self.conv[0](x))
        for c in self.conv[1:]:
            h = h + F.silu(c(h))
        lead, piece = h[:, :, :LEAD], h[:, :, LEAD:]
        pooled = torch.cat([piece.mean(2), piece.amax(2), lead.mean(2), lead.amax(2)], 1)
        return self.out(self.drop(F.silu(self.hidden(self.drop(pooled)))))


def auc(score: np.ndarray, truth: np.ndarray) -> float:
    r = np.argsort(np.argsort(score))
    return float((r[truth].mean() - (truth.sum() - 1) / 2) / (~truth).sum())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--corpus", type=Path, default=ROOT / "runs/track_builder/corpus.bin")
    ap.add_argument("--labels", type=Path, default=ROOT / "runs/track_builder/difficulty.tsv")
    ap.add_argument("--out", type=Path, default=ROOT / "server/bots/weights/road_critic.bin")
    ap.add_argument("--epochs", type=int, default=20)
    ap.add_argument("--threads", type=int, default=6)
    args = ap.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(1)

    index, dx, dy = load_corpus(args.corpus)
    lines = args.labels.read_text().splitlines()
    if f"tracks={len(index)} " not in lines[0]:
        raise SystemExit(f"{args.labels} was made for another corpus: {lines[0]}")
    track, window, label = np.array([list(map(int, l.split())) for l in lines if l and l[0] != "#"]).T
    x = np.zeros((len(track), 8, LEAD + PIECE), np.float32)
    for i, (t, w) in enumerate(zip(track, window)):
        off, n = int(index[t]["off"]), int(index[t]["len"])
        a, b = w * PIECE, min(n, (w + 1) * PIECE)
        s = max(0, a - LEAD)
        seg = np.stack([dx[off + s:off + b], dy[off + s:off + b]], 1)
        x[i] = features(seg[:a - s], seg[a - s:])
    passable = label != IMPASSABLE
    cls = np.where(passable, np.minimum(9, label // 10), 10)
    tracks = np.unique(track)
    held = np.isin(track, np.random.default_rng(0).permutation(tracks)[: len(tracks) // 6])
    train, test = np.where(~held)[0], torch.tensor(np.where(held)[0])

    net, xs, ys = Critic(), torch.tensor(x), torch.tensor(cls)
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=0.03)
    bs = 128
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=args.epochs * (len(train) // bs + 1))
    best, best_state, best_p = 1e9, None, None
    for e in range(args.epochs):
        net.train()
        for j in torch.tensor(np.random.default_rng(100 + e).permutation(train)).split(bs):
            opt.zero_grad()
            F.cross_entropy(net(xs[j]), ys[j]).backward()
            opt.step()
            sched.step()
        net.eval()
        with torch.no_grad():
            logp = torch.cat([net(xs[k]) for k in test.split(1024)]).log_softmax(1)
        ce = F.nll_loss(logp, ys[test]).item()
        if ce < best:
            best, best_p = ce, logp.exp().numpy()
            best_state = {k: v.clone() for k, v in net.state_dict().items()}
    net.load_state_dict(best_state)

    ok = passable[held]
    p_ok = 1 - best_p[:, 10]
    mids = np.arange(10) * 0.1 + 0.05
    guess = (best_p[:, :10] * mids).sum(1) / best_p[:, :10].sum(1)
    top = np.argsort(-p_ok)[: len(p_ok) // 8]
    scores = {"labels": int(len(train)), "heldOut": int(held.sum()), "loss": round(best, 4), "auc": round(auc(p_ok, ok), 4),
              "difficultyCorr": round(float(np.corrcoef(guess[ok], label[held][ok])[0, 1]), 3),
              "passable": round(float(ok.mean()), 3), "passableBestEighth": round(float(ok[top].mean()), 3)}
    print("[critic]", json.dumps(scores))

    lead = [[20, 0], [16, 6], [2, 12], [30, -4]]
    piece = [[8 + 3 * (i % 5), [0, 9, -7, 25, -30, 3, 1][i % 7]] for i in range(PIECE)]
    with torch.no_grad():
        want = net(torch.tensor(features(np.array(lead, np.float32), np.array(piece, np.float32)))[None]).softmax(1)[0]
    tensors = {k: v for k, v in net.state_dict().items()}
    header = json.dumps({"format": 1, "channels": CHANNELS, "hidden": HIDDEN, "scores": scores,
                         "tensors": [[k, list(v.shape)] for k, v in tensors.items()],
                         "example": {"lead": lead, "piece": piece, "probs": [round(float(v), 6) for v in want]}}).encode()
    header += b" " * (-len(header) % 4)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(struct.pack("<I", len(header)) + header + b"".join(v.numpy().astype("<f4").tobytes() for v in tensors.values()))
    print(f"[critic] wrote {args.out} ({args.out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
