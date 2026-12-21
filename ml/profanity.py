"""Profanity and slur check, mirrored by server/bots/chat/filter.ts (word-start root match)."""
from __future__ import annotations

import json
import re
from pathlib import Path

_P = json.loads((Path(__file__).resolve().parent.parent / "server" / "bots" / "chat" / "profanity.json").read_text(encoding="utf-8"))
_WORD = re.compile(r"[a-zа-я]+")


def _words(text: str) -> list[str]:
    return _WORD.findall(text.lower().replace("ё", "е"))


def _hits(text: str, roots: list[str]) -> bool:
    low = " " + " ".join(_words(text))
    for w in _words(text):
        if any(w.startswith(x) for x in _P["matExceptions"]):
            continue
        if any(w.startswith(r) for r in roots if " " not in r):
            return True
    return any(" " + r in low for r in roots if " " in r)


def has_mat(text: str) -> bool:
    return _hits(text, _P["mat"])


def has_never(text: str) -> bool:
    return _hits(text, _P["never"])


# Scripts other than Latin/Cyrillic (Qwen leaks Chinese now and then) and word loops.
_FOREIGN = re.compile(r"[\u0590-\u08FF\u0E00-\u0FFF\u1100-\u11FF\u2E80-\u9FFF\uA000-\uD7FF\uF900-\uFAFF\uFF00-\uFFEF]")
_LOOP = re.compile(r"(\b\w{3,}\b)(?:\W+\1\b){3,}|(\b\w+\b)(?:\W+\2\b){5,}", re.IGNORECASE)  # 3+ letters x4, or any x6


def usable(text: str, mat: bool) -> bool:
    """What filter.ts screen() would let a kid say (before length clamping)."""
    t = text.strip()
    return bool(t) and not has_never(t) and (mat or not has_mat(t)) \
        and not _FOREIGN.search(t) and not _LOOP.search(t)
