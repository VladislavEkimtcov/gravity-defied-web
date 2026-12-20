"""Race-lobby situations: what the chat director sees when it asks a kid to say something.

A situation is the lobby (language, swearing on/off), the map and standings, the recent race
events (the last one is usually the trigger), and the cast: which kids speak and why. The same
structure feeds the teacher brief (gen_brief.py), the training prompts (build_sft.py) and,
mirrored in TypeScript, the live director (server/bots/chat/).
"""
from __future__ import annotations

import json
import random
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KIDS_PATH = ROOT / "server" / "bots" / "chat" / "kids.json"

LEAGUES = ["100cc", "175cc", "220cc", "325cc"]
LEVELS = ["Easy", "Medium", "Pro"]
TRACKS = {
    "original": [
        ["Intro", "Shorty", "Slope", "Crackle", "Knolls", "Deep", "Cliff", "Hole", "Original", "Savvy"],
        ["Indoor", "Spikeholes", "Downhill", "Hillclimb", "Modesty", "Blocks", "Bumps", "Spikehops", "Pillar", "Trenches"],
        ["Floorboards", "Tip top", "Dantes Peak", "Abrupt", "Undertaker", "Liberty", "Intense", "100%", "Training day", "Trial again"],
    ],
    "alt": [
        ["First Percent", "Crest Flow", "Notch Intro", "Mini Chasm", "Step Rhythm", "Ridge Run", "Double Dip", "Twin Peaks", "Climb Trial", "Fifty Percent"],
        ["Seventy Five", "Split Crevice", "Switchback", "Ledge Hook", "Drop Canyon", "Sawtooth", "Razor Ridge", "Stairway", "Saddle Gap", "Ninety Nine"],
        ["100% Redux", "Skyline 100", "Needle Crest", "Vortex Bowl", "Cliffhanger", "Gravity Well", "Iron Ladder", "Apex Assault", "Gauntlet 110", "200% Finale"],
    ],
}
HUMAN_HANDLES = {
    "ru": ["Vasyan", "player228", "Мотобайкер", "ghost_rider", "КоТэ", "lolkek", "Sanya", "Dark_Knight", "Igor2010",
           "Шумахер", "ProstoDima", "Belka", "xXx_Killer", "Тёма", "Ruslan", "ded_moroz", "Mops", "Kostya", "Lena", "andrew"],
    "en": ["jake", "player1", "ninja_kid", "bean", "zoe", "MaxPower", "Ryan", "dirtbike99", "sk8r", "ollie",
           "Kayla", "noobmaster", "Finn", "ghost", "bruh", "Leo", "speedy", "jess", "Marco", "kid_flash"],
}
HUMAN_TOPICS = [
    ("greeting", "says hi to everyone"),
    ("track_q", "asks how to get past a tricky spot on this map"),
    ("taunt_leader", "teases the current leader"),
    ("ask_kid", "asks {kid} something directly, by name"),
    ("bot_q", "asks whether the others are bots"),
    ("complain", "complains (the map is too hard, lag, his bike flips over)"),
    ("other_lang", "writes in the other language (English in a Russian lobby or Russian in an English one)"),
    ("offtopic", "off-topic: school, homework, his phone, it is late"),
    ("mods_q", "asks where to get more tracks or mods"),
    ("praise", "praises someone's ride"),
    ("brag", "brags about his own time"),
    ("gg", "says gg / bye, about to leave"),
]
# trigger kind -> weight
TRIGGERS = {
    "crash_other": 12, "crash_self": 7, "finish_other": 7, "finish_self": 5, "lead_change": 6, "record": 4,
    "stunt": 8, "stunt_minute": 3, "map_start": 7, "results": 6, "last_minute": 3, "join": 3, "leave": 2,
    "human_chat": 16, "banter": 6, "idle": 5, "mods": 6,
}


def load_kids() -> list[dict]:
    return json.loads(KIDS_PATH.read_text(encoding="utf-8"))["kids"]


def fmt_time(cs: int) -> str:
    return f"{cs // 6000}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def ordinal(n: int) -> str:
    return {1: "1st", 2: "2nd", 3: "3rd"}.get(n, f"{n}th")


@dataclass
class Player:
    name: str
    human: bool
    kid: str | None = None  # kids.json id
    best_cs: int | None = None
    pct: int = 0
    crashes: int = 0
    stunt_pts: int = 0


@dataclass
class Situation:
    sid: str
    lang: str
    mat: bool
    track: str
    level: int
    league: int
    phase: str  # race | results | lobby
    left_s: int
    players: list[Player]
    events: list[str]          # oldest first; the trigger, if any, is last
    trigger: str
    cast: list[dict]           # {who, kind: kid|human, task}
    msgs: tuple[int, int]      # how many messages to write (min, max)
    extra: dict = field(default_factory=dict)

    def ranked(self) -> list[Player]:
        return sorted(self.players, key=lambda p: (p.best_cs is None, p.best_cs or 0, -p.pct, p.name))

    def standings_text(self) -> str:
        out = []
        for i, p in enumerate(self.ranked(), 1):
            res = f"finished {fmt_time(p.best_cs)}" if p.best_cs is not None else (f"best {p.pct}%" if p.pct else "no run yet")
            bits = [res]
            if p.crashes:
                bits.append(f"{p.crashes} crash{'es' if p.crashes > 1 else ''}")
            if p.stunt_pts:
                bits.append(f"{p.stunt_pts} stunt pts")
            out.append(f"{i}. {p.name}{' (human)' if p.human else ''}: " + ", ".join(bits))
        return "\n".join(out)

    def to_json(self) -> dict:
        d = self.__dict__.copy()
        d["players"] = [p.__dict__ for p in self.players]
        return d


def stunt_combo(rng: random.Random) -> tuple[str, int]:
    parts, pts = [], 0
    for _ in range(rng.choice([1, 1, 2, 2, 3])):
        kind = rng.choice(["flip", "flip", "wheelie", "air", "stoppy"])
        if kind == "flip":
            n = rng.choice([1, 1, 1, 2, 2, 3])
            parts.append(f"{['full', 'double', 'triple'][n - 1]} flip")
            pts += 50 + 20 * (n - 1)
        else:
            s = round(rng.uniform(1.0, 6.5), 1)
            parts.append(f"{kind} {s}s")
            pts += 10 + int(s) * 10
    return " + ".join(parts), pts


def make_situation(sid: str, rng: random.Random, kids: list[dict], lang: str | None = None,
                   trigger: str | None = None) -> Situation:
    lang = lang or ("ru" if rng.random() < 0.72 else "en")
    mat = rng.random() < 0.3
    pool = [k for k in kids if k["lang"] == lang]
    n_kids = rng.choice([2, 3, 3, 4, 4, 5])
    chosen = []
    while len(chosen) < n_kids:
        k = rng.choices(pool, weights=[0.3 + k["talk"] for k in pool])[0]
        if k not in chosen:
            chosen.append(k)
    humans = rng.sample(HUMAN_HANDLES[lang], k=rng.choice([0, 1, 1, 2, 2, 3]))
    pack = rng.choice(["original", "original", "alt"])
    level = rng.choices([0, 1, 2], weights=[3, 4, 3])[0]
    track_i = rng.randrange(10)
    track = TRACKS[pack][level][track_i]
    league = rng.randrange(4)
    base = int(rng.uniform(6, 25) * (1 + level * 0.6) * (1.25 - league * 0.08) * 100)

    players = [Player(k["handle"], False, k["id"]) for k in chosen] + [Player(h, True) for h in humans]
    started = rng.random()  # how far into the map
    for p in players:
        if rng.random() < 0.15 + 0.6 * started - 0.15 * level:
            p.best_cs = base + rng.randint(0, base // 3)
            p.pct = 100
        else:
            p.pct = rng.randint(5, 97) if started > 0.05 else 0
        p.crashes = 0 if started < 0.05 else rng.choice([0, 0, 1, 1, 2, 3, 5, 8])
        p.stunt_pts = rng.choice([0, 0, 0, 0, 60, 120, 250])

    trig = trigger or rng.choices(list(TRIGGERS), weights=list(TRIGGERS.values()))[0]
    phase, left = "race", rng.choice([290, 240, 200, 170, 140, 100, 75, 40, 20])
    events: list[str] = []
    cast: list[dict] = []
    msgs = (1, 2)
    kid_players = [p for p in players if not p.human]
    speakers = rng.sample(kid_players, k=min(len(kid_players), rng.choice([1, 1, 2, 2, 3])))
    other = lambda ex: rng.choice([p for p in players if p not in ex] or players)  # noqa: E731

    def lead() -> Player:
        return min(players, key=lambda p: (p.best_cs is None, p.best_cs or 0, -p.pct))

    # A couple of earlier events for colour.
    for _ in range(rng.choice([0, 1, 2])):
        q = rng.choice(players)
        events.append(rng.choice([f"{q.name} crashed at {rng.randint(5, 95)}%",
                                  f"{q.name} restarted", f"{q.name}: {stunt_combo(rng)[0]}"]))

    if trig in ("crash_other", "crash_self"):
        who = speakers[0] if trig == "crash_self" else other(speakers)
        who.crashes += 1
        pct = rng.randint(3, 98)
        if who.best_cs is None:
            who.pct = max(who.pct, pct)
        events.append(f"{who.name} crashed at {pct}% ({ordinal(who.crashes)} crash this map)")
        task = "react to your own crash" if trig == "crash_self" else f"react to {who.name}'s crash"
        cast = [{"who": speakers[0].name, "kind": "kid", "task": task}]
        if len(speakers) > 1 and trig == "crash_other":
            cast.append({"who": speakers[1].name, "kind": "kid", "task": "maybe chime in"})
        msgs = (1, len(cast) + 1)
    elif trig in ("finish_other", "finish_self", "lead_change", "record"):
        who = speakers[0] if trig == "finish_self" else other(speakers)
        prev_lead = lead()
        t = base + rng.randint(-base // 10, base // 4)
        new_best = who.best_cs is None or t < who.best_cs
        who.best_cs = min(t, who.best_cs or t)
        who.pct = 100
        if trig == "record":
            events.append(f"{who.name} set a new track record: {fmt_time(who.best_cs)} (old record {fmt_time(who.best_cs + rng.randint(5, 140))})")
        elif trig == "lead_change" and prev_lead is not who:
            events.append(f"{who.name} finished in {fmt_time(t)} and took the lead from {prev_lead.name}")
        else:
            events.append(f"{who.name} finished in {fmt_time(t)}" + (" (personal best)" if new_best else ""))
        task = "react to your own finish" if trig == "finish_self" else f"react to {who.name}'s {'record' if trig == 'record' else 'finish'}"
        cast = [{"who": speakers[0].name, "kind": "kid", "task": task}]
        if trig == "lead_change" and not prev_lead.human and prev_lead is not who:
            cast.append({"who": prev_lead.name, "kind": "kid", "task": "you just lost the lead; respond"})
        elif len(speakers) > 1:
            cast.append({"who": speakers[1].name, "kind": "kid", "task": "maybe chime in"})
        if who.human and rng.random() < 0.4:
            cast.append({"who": who.name, "kind": "human", "task": "may answer"})
        msgs = (1, len(cast) + 1)
    elif trig in ("stunt", "stunt_minute"):
        who = other([]) if rng.random() < 0.7 else speakers[0]
        txt, pts = stunt_combo(rng)
        who.stunt_pts += pts
        events.append(f"{who.name}: {txt}, {pts} pts")
        if trig == "stunt_minute":
            events.append(f"Stunt of the Minute: {who.name} — {txt}, {pts} pts")
        task = "react to your own stunt" if who is speakers[0] else f"react to {who.name}'s stunt"
        cast = [{"who": speakers[0].name, "kind": "kid", "task": task}]
        if len(speakers) > 1:
            cast.append({"who": speakers[1].name, "kind": "kid", "task": "maybe chime in"})
        msgs = (1, len(cast) + 1)
    elif trig == "map_start":
        phase, left = "race", rng.choice([300, 240, 180, 120])
        for p in players:
            p.best_cs, p.pct, p.crashes, p.stunt_pts = None, 0, 0, 0
        events = [f"new map: {track} ({LEVELS[level]} {track_i + 1}, {LEAGUES[league]})"]
        cast = [{"who": s.name, "kind": "kid", "task": "react to the new map"} for s in speakers[:2]]
        msgs = (1, 3)
    elif trig == "results":
        phase, left = "results", 0
        for p in players:
            if p.best_cs is None and rng.random() < 0.6:
                p.best_cs = base + rng.randint(0, base // 2)
                p.pct = 100
        r = sorted(players, key=lambda p: (p.best_cs is None, p.best_cs or 0, -p.pct))
        stunt_win = max(players, key=lambda p: p.stunt_pts)
        events.append(f"map over. Winner: {r[0].name}" + (f"; stunt winner: {stunt_win.name} ({stunt_win.stunt_pts} pts)" if stunt_win.stunt_pts else ""))
        cast = [{"who": s.name, "kind": "kid", "task": "react to the results (your place)"} for s in speakers]
        msgs = (1, len(cast) + 1)
    elif trig == "last_minute":
        left = rng.choice([60, 30, 15])
        events.append(f"{left} seconds left")
        cast = [{"who": speakers[0].name, "kind": "kid", "task": "react to time running out"}]
    elif trig in ("join", "leave"):
        h = rng.choice(HUMAN_HANDLES[lang])
        events.append(f"{h} {'joined' if trig == 'join' else 'left'}")
        if trig == "join":
            players.append(Player(h, True))
        cast = [{"who": speakers[0].name, "kind": "kid", "task": f"react to {h} {'joining' if trig == 'join' else 'leaving'}"}]
        if trig == "join" and rng.random() < 0.5:
            cast.append({"who": h, "kind": "human", "task": "may say hi"})
        msgs = (1, 2)
    elif trig == "human_chat":
        if not humans:
            h = rng.choice(HUMAN_HANDLES[lang])
            players.append(Player(h, True, pct=rng.randint(0, 90)))
            humans = [h]
        h = rng.choice(humans)
        topic, desc = rng.choice(HUMAN_TOPICS)
        desc = desc.format(kid=speakers[0].name)
        extra_topic = topic
        cast = [{"who": h, "kind": "human", "task": f"write first: {desc}"},
                {"who": speakers[0].name, "kind": "kid", "task": f"reply to {h}"}]
        if len(speakers) > 1:
            cast.append({"who": speakers[1].name, "kind": "kid", "task": "maybe chime in"})
        msgs = (2, len(cast) + 2)
    elif trig == "banter":
        a = speakers[0]
        b = speakers[1] if len(speakers) > 1 else other([a])
        cast = [{"who": a.name, "kind": "kid", "task": f"start teasing or challenging {b.name} about the standings"},
                {"who": b.name, "kind": "human" if b.human else "kid", "task": "answer back"}]
        msgs = (2, 4)
    elif trig == "idle":
        cast = [{"who": speakers[0].name, "kind": "kid", "task": "nothing is happening; say something idle (in character)"}]
        if len(speakers) > 1:
            cast.append({"who": speakers[1].name, "kind": "kid", "task": "maybe answer"})
        msgs = (1, 3)
    elif trig == "mods":
        phase = rng.choice(["results", "race"])
        cast = [{"who": speakers[0].name, "kind": "kid", "task": "lull: bring up mods, track packs, skins, editors or phones"}]
        if len(speakers) > 1:
            cast.append({"who": speakers[1].name, "kind": "kid", "task": "answer"})
        msgs = (1, 3)

    extra = {"pack": pack, "track_no": track_i + 1}
    if trig == "human_chat":
        extra["topic"] = extra_topic
    return Situation(sid, lang, mat, track, level, league, phase, left, players, events, trig, cast, msgs, extra)


def normalize_task(task: str) -> str:
    """Brief hints -> the director's task vocabulary (server/bots/chat/director.ts)."""
    if task.startswith("maybe "):
        task = task[len("maybe "):]
    return {"answer back": "answer back", "may answer": "answer", "may say hi": "say hi"}.get(task, task)


def result_text(p: dict) -> str:
    if p["best_cs"] is not None:
        return fmt_time(p["best_cs"])
    return f"{p['pct']}%" if p["pct"] else "no run yet"


def context(s: dict, who: str, chat: list[list[str]], task: str | None = None) -> dict:
    """chatfmt context for `who` speaking in situation `s` (its JSON form), after `chat`."""
    ranked = sorted(s["players"], key=lambda p: (p["best_cs"] is None, p["best_cs"] or 0, -p["pct"], p["name"]))
    me = None
    for i, p in enumerate(ranked, 1):
        if p["name"] == who:
            best = f"finished {fmt_time(p['best_cs'])}" if p["best_cs"] is not None else (
                f"best {p['pct']}%" if p["pct"] else "no run yet")
            me = {"rank": i, "best": best, "crashes": p["crashes"]}
    if task is None:
        task = next((c["task"] for c in s["cast"] if c["who"] == who), "chime in")
    return {
        "map": {"track": s["track"], "level": s["level"], "track_no": s["extra"]["track_no"], "league": s["league"]},
        "phase": s["phase"], "left_s": s["left_s"], "me": me,
        "standings": [[p["name"], result_text(p)] for p in ranked if p["name"] != who],
        "events": list(s["events"]), "chat": [list(c) for c in chat], "task": normalize_task(task),
    }
