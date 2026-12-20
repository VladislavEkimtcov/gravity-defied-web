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
