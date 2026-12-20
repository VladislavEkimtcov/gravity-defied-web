"""The persona "neuron": learned per-archetype vectors added to the residual stream.

At a few decoder layers the model adds  mix @ table_l  to its hidden state, where `mix` is a
weight per persona archetype (one-hot, a blend, or all zeros = persona yanked). Training uses
the true archetype for most samples and zeros for the rest, so the model speaks fine with the
neuron pulled and takes on a personality when it is set.
"""
from __future__ import annotations

from pathlib import Path

import mlx.core as mx
import mlx.nn as nn

INJECT_LAYERS = (4, 10, 16)
# Gain on the table so Adam's step size reaches residual-stream magnitudes in a short run.
GAIN = 8.0


class PersonaCtx:
    """Holds the current mix ([B, P] or [1, P]) outside the parameter tree."""

    def __init__(self) -> None:
        self.mix: mx.array | None = None


class PersonaInject(nn.Module):
    def __init__(self, layer: nn.Module, n_personas: int, dim: int, ctx: PersonaCtx):
        super().__init__()
        self.layer = layer
        self.table = mx.random.normal((n_personas, dim)) * 0.01
        self._ctx = ctx

    def __call__(self, x, mask=None, cache=None):
        h = self.layer(x, mask, cache)
        mix = self._ctx.mix
        if mix is None:
            return h
        return h + (GAIN * (mix @ self.table))[:, None, :].astype(h.dtype)


def attach(model: nn.Module, n_personas: int, layers=INJECT_LAYERS) -> PersonaCtx:
    ctx = PersonaCtx()
    dim = model.args.hidden_size
    for i in layers:
        model.model.layers[i] = PersonaInject(model.model.layers[i], n_personas, dim, ctx)
    return ctx


def tables(model: nn.Module, layers=INJECT_LAYERS) -> dict[str, mx.array]:
    return {f"persona.{i}": GAIN * model.model.layers[i].table for i in layers}


def load_tables(model: nn.Module, path: Path, layers=INJECT_LAYERS) -> None:
    w = mx.load(str(path))
    for i in layers:
        model.model.layers[i].table = w[f"persona.{i}"] / GAIN
