#!/usr/bin/env python3
"""Export the fine-tuned forum-bot model to Core ML for the Apple Neural Engine.

Fuses the LoRA adapters into the Qwen2.5-0.5B weights, keeps the persona tables as a runtime
input (`persona` = weight per archetype; all zeros yanks it), and builds a single-token decode
model with an explicit KV cache in and out:

  inputs:  input_ids [1,1] int32, cos/sin [1,64] fp16 (RoPE at this position),
           mask [1,1,1,CTX] fp16 (0 = visible, -1e4 = hidden), write [1,1,CTX,1] fp16 (one-hot
           position to write), persona [1,P] fp16, k_cache/v_cache [L,KV,CTX,D] fp16
  outputs: logits [1,V] fp16, k_out/v_out (updated caches)

ANE-friendly choices: static shapes, fp16, RMSNorm as LayerNorm over [x, -x] (no x^2 overflow),
cache update as an elementwise blend instead of a scatter.

Run: ml/.venv/bin/python ml/export_coreml.py --run v1 [--ctx 256] [--int8] [--check]
     --run base   exports the untuned base model (zero persona tables), for pipeline tests.
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from safetensors.numpy import load_file

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chatfmt import PERSONAS  # noqa: E402

ML = Path(__file__).resolve().parent


def load_weights(base: Path, run: Path | None, cfg: dict) -> tuple[dict[str, np.ndarray], dict[int, np.ndarray]]:
    w: dict[str, np.ndarray] = {}
    for f in sorted(base.glob("*.safetensors")):
        # mlx-community bf16 safetensors: read through torch to handle bfloat16.
        from safetensors.torch import load_file as tload
        for k, v in tload(str(f)).items():
            w[k] = v.float().numpy()
    personas: dict[int, np.ndarray] = {}
    if run is not None:
        rcfg = json.loads((run / "config.json").read_text())
        scale = rcfg["lora"]["scale"]
        ad = load_file(str(run / "adapters.safetensors"))
        for k in [k for k in ad if k.endswith(".lora_a")]:
            prefix = k[: -len(".lora_a")]
            a = ad[k].astype(np.float32)               # (in, r)
            b = ad[prefix + ".lora_b"].astype(np.float32)  # (r, out)
            # Persona wrappers add ".layer" to the module path; HF names do not have it.
            hf = prefix.replace(".layer.", ".") + ".weight"
            w[hf] = w[hf] + scale * (a @ b).T
        pt = load_file(str(run / "persona.safetensors"))
        for k, v in pt.items():
            personas[int(k.split(".")[1])] = v.astype(np.float32)
    return w, personas


class RMSNormANE(nn.Module):
    """RMSNorm computed as LayerNorm over [x, -x]: same result, no fp16 overflow from x^2."""

    def __init__(self, weight: np.ndarray, eps: float):
        super().__init__()
        self.dim = weight.shape[0]
        self.eps = eps
        self.weight = nn.Parameter(torch.tensor(weight), requires_grad=False)

    def forward(self, x):
        y = torch.nn.functional.layer_norm(torch.cat([x, -x], dim=-1), (2 * self.dim,), eps=self.eps)
        return y[..., : self.dim] * self.weight


def lin(w: dict, name: str, bias: bool) -> nn.Linear:
    W = w[name + ".weight"]
    m = nn.Linear(W.shape[1], W.shape[0], bias=bias)
    m.weight.data = torch.tensor(W)
    if bias:
        m.bias.data = torch.tensor(w[name + ".bias"])
    m.requires_grad_(False)
    return m


class Decoder(nn.Module):
    def __init__(self, w: dict, cfg: dict, personas: dict[int, np.ndarray], n_personas: int):
        super().__init__()
        self.L = cfg["num_hidden_layers"]
        self.H = cfg["num_attention_heads"]
        self.KV = cfg["num_key_value_heads"]
        self.hidden = cfg["hidden_size"]
        self.D = self.hidden // self.H
        eps = cfg["rms_norm_eps"]
        self.embed = nn.Parameter(torch.tensor(w["model.embed_tokens.weight"]), requires_grad=False)
        self.layers = nn.ModuleList()
        for i in range(self.L):
            p = f"model.layers.{i}."
            m = nn.Module()
            m.ln1 = RMSNormANE(w[p + "input_layernorm.weight"], eps)
            m.ln2 = RMSNormANE(w[p + "post_attention_layernorm.weight"], eps)
            m.q = lin(w, p + "self_attn.q_proj", True)
            m.k = lin(w, p + "self_attn.k_proj", True)
            m.v = lin(w, p + "self_attn.v_proj", True)
            m.o = lin(w, p + "self_attn.o_proj", False)
            m.gate = lin(w, p + "mlp.gate_proj", False)
            m.up = lin(w, p + "mlp.up_proj", False)
            m.down = lin(w, p + "mlp.down_proj", False)
            self.layers.append(m)
        self.norm = RMSNormANE(w["model.norm.weight"], eps)
        head = w.get("lm_head.weight", w["model.embed_tokens.weight"])
        self.lm_head = nn.Parameter(torch.tensor(head), requires_grad=False)
        self.persona_layers = sorted(personas)
        self.persona = nn.ParameterDict({str(i): nn.Parameter(torch.tensor(t), requires_grad=False)
                                         for i, t in personas.items()})

    def rope(self, x, cos, sin):
        half = self.D // 2
        x1, x2 = x[..., :half], x[..., half:]
        return x * cos + torch.cat([-x2, x1], dim=-1) * sin

    def forward(self, input_ids, cos, sin, mask, write, persona, k_cache, v_cache):
        h = torch.nn.functional.embedding(input_ids.view(1), self.embed)  # [1, hidden]
        cos = cos.view(1, 1, self.D)
        sin = sin.view(1, 1, self.D)
        k_outs, v_outs = [], []
        rep = self.H // self.KV
        for i, m in enumerate(self.layers):
            x = m.ln1(h)
            q = m.q(x).view(self.H, 1, self.D)
            k = m.k(x).view(self.KV, 1, self.D)
            v = m.v(x).view(self.KV, 1, self.D)
            q = self.rope(q, cos, sin)
            k = self.rope(k, cos, sin)
            wr = write.view(1, -1, 1)                   # [1, CTX, 1]
            kc = k_cache[i] * (1 - wr) + k * wr         # [KV, CTX, D]
            vc = v_cache[i] * (1 - wr) + v * wr
            k_outs.append(kc)
            v_outs.append(vc)
            qg = q.view(self.KV, rep, self.D)           # group query heads by kv head
            att = torch.matmul(qg, kc.transpose(1, 2)) / math.sqrt(self.D)  # [KV, rep, CTX]
            att = att + mask.view(1, 1, -1)
            att = torch.softmax(att, dim=-1)
            out = torch.matmul(att, vc).reshape(1, self.H * self.D)
            h = h + m.o(out)
            x = m.ln2(h)
            h = h + m.down(torch.nn.functional.silu(m.gate(x)) * m.up(x))
            if str(i) in self.persona:
                h = h + torch.matmul(persona, self.persona[str(i)])
        h = self.norm(h)
        logits = torch.matmul(h, self.lm_head.t())
        return logits, torch.stack(k_outs), torch.stack(v_outs)


def rope_tables(D: int, theta: float, ctx: int) -> tuple[np.ndarray, np.ndarray]:
    inv = 1.0 / (theta ** (np.arange(0, D, 2) / D))
    ang = np.outer(np.arange(ctx), inv)
    ang = np.concatenate([ang, ang], axis=-1)
    return np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", default="v1", help="run name under ml/runs, or 'base'")
    ap.add_argument("--base", default=str(ML / "models" / "qwen2.5-0.5b-instruct"))
    ap.add_argument("--ctx", type=int, default=256)
    ap.add_argument("--int8", action="store_true", help="int8 weight quantization (half the size)")
    ap.add_argument("--check", action="store_true", help="compare Core ML (CPU) logits with torch")
    args = ap.parse_args()

    import coremltools as ct

    base = Path(args.base)
    cfg = json.loads((base / "config.json").read_text())
    run = None if args.run == "base" else ML / "runs" / args.run
    w, personas = load_weights(base, run, cfg)
    if not personas:
        personas = {4: np.zeros((len(PERSONAS), cfg["hidden_size"]), np.float32)}
    model = Decoder(w, cfg, personas, len(PERSONAS)).eval()
    del w

    L, KV, D, CTX, P = model.L, model.KV, model.D, args.ctx, len(PERSONAS)
    ex = (
        torch.zeros((1, 1), dtype=torch.int32),
        torch.ones((1, D)), torch.zeros((1, D)),
        torch.zeros((1, 1, 1, CTX)), torch.zeros((1, 1, CTX, 1)),
        torch.zeros((1, P)),
        torch.zeros((L, KV, CTX, D)), torch.zeros((L, KV, CTX, D)),
    )
    with torch.no_grad():
        traced = torch.jit.trace(model, ex)

    f16 = np.float16
    mlmodel = ct.convert(
        traced,
        inputs=[
            ct.TensorType("input_ids", shape=(1, 1), dtype=np.int32),
            ct.TensorType("cos", shape=(1, D), dtype=f16),
            ct.TensorType("sin", shape=(1, D), dtype=f16),
            ct.TensorType("mask", shape=(1, 1, 1, CTX), dtype=f16),
            ct.TensorType("write", shape=(1, 1, CTX, 1), dtype=f16),
            ct.TensorType("persona", shape=(1, P), dtype=f16),
            ct.TensorType("k_cache", shape=(L, KV, CTX, D), dtype=f16),
            ct.TensorType("v_cache", shape=(L, KV, CTX, D), dtype=f16),
        ],
        outputs=[ct.TensorType("logits", dtype=f16), ct.TensorType("k_out", dtype=f16),
                 ct.TensorType("v_out", dtype=f16)],
        compute_precision=ct.precision.FLOAT16,
        minimum_deployment_target=ct.target.macOS15,
        compute_units=ct.ComputeUnit.CPU_AND_NE,
    )
    if args.int8:
        from coremltools.optimize.coreml import OpLinearQuantizerConfig, OptimizationConfig, linear_quantize_weights
        mlmodel = linear_quantize_weights(mlmodel, OptimizationConfig(
            global_config=OpLinearQuantizerConfig(mode="linear_symmetric", weight_threshold=2048)))

    out_dir = ML / "models" / f"forumchat-{args.run}"
    out_dir.mkdir(parents=True, exist_ok=True)
    pkg = out_dir / ("decoder-int8.mlpackage" if args.int8 else "decoder.mlpackage")
    if pkg.exists():
        shutil.rmtree(pkg)
    mlmodel.save(str(pkg))
    cos, sin = rope_tables(D, cfg["rope_theta"], CTX)
    np.savez(out_dir / "rope.npz", cos=cos, sin=sin)
    for f in ("tokenizer.json", "tokenizer_config.json", "special_tokens_map.json", "vocab.json", "merges.txt"):
        if (base / f).exists():
            shutil.copy(base / f, out_dir / f)
    (out_dir / "meta.json").write_text(json.dumps({
        "run": args.run, "ctx": CTX, "layers": L, "kv_heads": KV, "head_dim": D, "personas": PERSONAS,
        "persona_layers": model.persona_layers, "vocab": cfg["vocab_size"], "eos": [151645, 151643],
        "package": pkg.name,
    }, indent=2))
    print("saved", pkg)

    if args.check:
        ids = [151644, 8948, 198, 2610, 525, 264]  # "<|im_start|>system\nYou are a"
        cm = ct.models.MLModel(str(pkg), compute_units=ct.ComputeUnit.CPU_ONLY)
        kc = np.zeros((L, KV, CTX, D), f16)
        vc = np.zeros((L, KV, CTX, D), f16)
        tk = torch.zeros((L, KV, CTX, D))
        tv = torch.zeros((L, KV, CTX, D))
        persona = np.zeros((1, P), f16)
        persona[0, 0] = 1.0
        for pos, t in enumerate(ids):
            mask = np.full((1, 1, 1, CTX), -1e4, f16)
            mask[..., : pos + 1] = 0
            wr = np.zeros((1, 1, CTX, 1), f16)
            wr[0, 0, pos, 0] = 1
            feed = {"input_ids": np.array([[t]], np.int32), "cos": cos[pos:pos + 1].astype(f16),
                    "sin": sin[pos:pos + 1].astype(f16), "mask": mask, "write": wr, "persona": persona,
                    "k_cache": kc, "v_cache": vc}
            o = cm.predict(feed)
            kc, vc = o["k_out"].astype(f16), o["v_out"].astype(f16)
            with torch.no_grad():
                tl, tk, tv = model(torch.tensor([[t]], dtype=torch.int32), torch.tensor(cos[pos:pos + 1]),
                                   torch.tensor(sin[pos:pos + 1]), torch.tensor(mask.astype(np.float32)),
                                   torch.tensor(wr.astype(np.float32)), torch.tensor(persona.astype(np.float32)), tk, tv)
        a = o["logits"].astype(np.float32).ravel()
        b = tl.numpy().ravel()
        print(json.dumps({"check_top1_coreml": int(a.argmax()), "check_top1_torch": int(b.argmax()),
                          "max_abs_diff": float(np.abs(a - b).max()),
                          "corr": float(np.corrcoef(a, b)[0, 1])}))


if __name__ == "__main__":
    main()
