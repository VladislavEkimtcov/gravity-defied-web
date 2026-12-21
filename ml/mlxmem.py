"""Memory caps for MLX processes, and a lock so only one heavy GPU job runs at a time.

MLX keeps freed GPU buffers in a cache for reuse, and with variable-length batches that cache
grows with every new shape: on 2026-12-21 a training run and an eval each reached ~21 GB on a
32 GB Mac, and the machine hung (kernel watchdog panic). Every ml/ entry point calls cap().
"""
from __future__ import annotations

import fcntl
import os
import sys
from pathlib import Path

GB = 1 << 30
_LOCK = Path(__file__).resolve().parent / "runs" / ".gpu.lock"
_held = None


def cap(cache_gb: float, memory_gb: float) -> None:
    """Limit MLX's buffer cache and (softly) its total memory."""
    import mlx.core as mx

    mx.set_cache_limit(int(cache_gb * GB))
    mx.set_memory_limit(int(memory_gb * GB))


def heavy_job(name: str) -> None:
    """Take the one-heavy-GPU-job lock (training, eval) or exit saying who holds it."""
    global _held
    _LOCK.parent.mkdir(exist_ok=True)
    f = _LOCK.open("a+")
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        f.seek(0)
        sys.exit(f"another heavy GPU job is running ({f.read().strip() or 'unknown'}); wait for it to finish")
    f.seek(0)
    f.truncate()
    f.write(f"{name} pid {os.getpid()}\n")
    f.flush()
    _held = f  # held until the process exits


def report() -> str:
    import mlx.core as mx

    return (f"peak {mx.get_peak_memory() / GB:.1f} GB, active {mx.get_active_memory() / GB:.1f} GB, "
            f"cache {mx.get_cache_memory() / GB:.1f} GB")
