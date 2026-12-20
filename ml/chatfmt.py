"""Prompt format shared by training, evaluation and the runtime chat worker.

A bot sees: who it is (an invented handle), which language to answer in, what just happened
in the race (structured events from the server, never chat text it has to parse), and the
last few chat lines. Persona is NOT in the text: it is a vector the model adds to its hidden
state (see persona.py), so it can be blended, swapped or yanked at runtime.
"""
from __future__ import annotations

import random

PERSONAS = ["racer", "modder", "rookie", "veteran", "hypeman", "joker"]
LANG_NAMES = {"ru": "Russian", "en": "English", "uk": "Ukrainian", "de": "German", "es": "Spanish",
              "pl": "Polish", "fr": "French", "pt": "Portuguese", "it": "Italian"}

SYSTEM = ("You are {handle}, a Gravity Defied maniac from the old phone-game forums, chatting in a "
          "multiplayer race lobby. Write one short chat message in {lang_name}.")

# Template for race events, one line each. Keep in sync with server/bots/ForumChat.ts.
EVENT_TEXT = {
    "flip": "{who} landed a {flip} flip",
    "wheelie": "{who} held a wheelie for {s}s",
    "stoppy": "{who} held a stoppy for {s}s",
    "air": "{who} flew for {s}s",
    "crash": "{who} crashed",
    "finish": "{who} finished in {time}",
    "record": "{who} set a new best: {time}",
    "map": "new map: {map}",
    "join": "{who} joined",
}
FLIP_WORDS = {1: "full", 2: "double", 3: "triple", 4: "quad"}
MAP_NAMES = ["Pillar", "Trenches", "Abrupt", "Flow", "Loop", "Hilly", "Big jump", "Uphill", "Pogrom",
             "Stairs", "Death bridge", "Steps", "Mountain", "Canyon"]


def system_prompt(handle: str, lang: str) -> str:
    return SYSTEM.format(handle=handle, lang_name=LANG_NAMES.get(lang, lang))


def user_prompt(events: list[str], chat: list[tuple[str, str]]) -> str:
    parts = []
    if events:
        parts.append("Race: " + "; ".join(events) + ".")
    if chat:
        parts.append("Chat:\n" + "\n".join(f"{who}: {text}" for who, text in chat))
    if not parts:
        parts.append("(lobby is quiet)")
    return "\n".join(parts)


def messages(handle: str, lang: str, events: list[str], chat: list[tuple[str, str]], reply: str | None = None):
    msgs = [
        {"role": "system", "content": system_prompt(handle, lang)},
        {"role": "user", "content": user_prompt(events, chat)},
    ]
    if reply is not None:
        msgs.append({"role": "assistant", "content": reply})
    return msgs


def random_event(kind: str, who: str, rng: random.Random) -> str:
    n = rng.choice([1, 1, 1, 2, 2, 3])
    secs = round(rng.uniform(0.5, 6.0), 1)
    mins, cs = rng.randint(0, 2), rng.randint(0, 5999)
    time = f"{mins}:{cs // 100:02d}.{cs % 100:02d}"
    return EVENT_TEXT[kind].format(who=who, flip=FLIP_WORDS.get(n, str(n)), s=secs, time=time,
                                   map=rng.choice(MAP_NAMES))
