"""Prompt format shared by training and the live chat worker (v2).

The live server sends the structured context (server/bots/chat/types.ts ChatContext, the same
shape as situations.context()) to ml/chat_worker.py, which builds the prompt with this module, so
training and serving share one implementation.

The model sees: who it is (handle + profile card), the lobby language and swearing setting, a
compact view of the race, the recent events, the recent chat, and the task the chat director
gave it. The persona archetype mix is NOT text: it is a vector added to the hidden state
(persona.py), so it costs no context.

Context comes in three sizes so the server can shrink prompts under load:
  full: map line, own status, top of the standings, 3 events, 6 chat lines
  lite: map line, own status, 1 event, 3 chat lines
  min:  last event or chat line only
"""
from __future__ import annotations

PERSONAS = ["racer", "modder", "rookie", "veteran", "hypeman", "joker"]
LANG_NAMES = {"ru": "Russian", "en": "English"}
LEVELS = ["Easy", "Medium", "Pro"]
LEAGUES = ["100cc", "175cc", "220cc", "325cc"]
SIZES = {"full": (4, 3, 6), "lite": (0, 1, 3), "min": (0, 1, 1)}  # standings rows, events, chat lines


def persona_mix(weights: dict[str, float]) -> list[float]:
    v = [float(weights.get(p, 0.0)) for p in PERSONAS]
    s = sum(v) or 1.0
    return [x / s for x in v]


def system_prompt(handle: str, card: str, lang: str, mat: bool) -> str:
    swear = "Swearing is allowed." if mat else "No swearing."
    return (f"You are {handle}, a kid in a Gravity Defied race lobby chat. {card} "
            f"Write one short chat message in {LANG_NAMES[lang]}. {swear}")


def user_prompt(ctx: dict, size: str = "full") -> str:
    """ctx: map {track, level, track_no, league}, phase, left_s, me {rank, best, crashes} | None,
    standings [[name, result]], events [str], chat [[who, text]], task str."""
    n_rows, n_ev, n_chat = SIZES[size]
    lines: list[str] = []
    if size != "min":
        m = ctx["map"]
        where = f"{m['track']} ({LEVELS[m['level']]} {m['track_no']}), {LEAGUES[m['league']]}"
        if ctx["phase"] == "results":
            lines.append(f"Map: {where}. Results.")
        else:
            lines.append(f"Map: {where}, {ctx['left_s'] // 60}:{ctx['left_s'] % 60:02d} left.")
        me = ctx.get("me")
        if me:
            crash = f", {me['crashes']} crash{'es' if me['crashes'] != 1 else ''}" if me["crashes"] else ""
            lines.append(f"You: #{me['rank']}, {me['best']}{crash}.")
        if n_rows and ctx["standings"]:
            lines.append("Top: " + "; ".join(f"{n} {r}" for n, r in ctx["standings"][:n_rows]) + ".")
    events = ctx["events"][-n_ev:] if n_ev else []
    chat = ctx["chat"][-n_chat:] if n_chat else []
    if size == "min" and chat and events:
        events = []  # min keeps only one item: the chat line if there is one
    if events:
        lines.append("Events: " + "; ".join(events) + ".")
    if chat:
        lines.append("Chat:\n" + "\n".join(f"{w}: {t}" for w, t in chat))
    lines.append(f"Task: {ctx['task']}")
    return "\n".join(lines)


def messages(handle: str, card: str, lang: str, mat: bool, ctx: dict, size: str = "full",
             reply: str | None = None) -> list[dict]:
    msgs = [{"role": "system", "content": system_prompt(handle, card, lang, mat)},
            {"role": "user", "content": user_prompt(ctx, size)}]
    if reply is not None:
        msgs.append({"role": "assistant", "content": reply})
    return msgs
