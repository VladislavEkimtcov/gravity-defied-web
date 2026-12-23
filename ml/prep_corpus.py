#!/usr/bin/env python3
"""Turn the fan-forum archive into chat-sized training lines for the forum-bot language model.

Reads forums/*/<topic>.md from the gravity-defied-forums repo (next to this one, or GD_FORUMS), strips forum furniture (signatures, link lists, quote
headers, URLs), replaces real usernames with invented handles, labels every post with a
persona archetype (never a real person) and a language, and writes:

  ml/data/posts.jsonl      one cleaned post per line (also used by translate.py)
  ml/data/lines.jsonl      chat-sized lines with persona/lang/topic/context
  ml/data/stats.json       counts per persona, language and forum

Run: ml/.venv/bin/python ml/prep_corpus.py
"""
from __future__ import annotations

import json
import os
import random
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEXTS = Path(os.environ.get("GD_FORUMS", ROOT.parent / "gravity-defied-forums"))
FORUMS = TEXTS / "forums"
PRETRANSLATED = TEXTS / "translations" / "forums_pretranslated.en.md"
OUT = ROOT / "ml" / "data"

POST_RE = re.compile(r"^#{2,4} \[(\d+)\] (.+?) — (.+?) \(post `([^`]+)`\)\s*$")
URL_RE = re.compile(r"(https?://|www\.)\S+|\b[\w.-]+\.(?:ru|com|net|org|to|info|ua|by)(?:/\S*)?", re.I)
QUOTE_HDR_RE = re.compile(r"\S+ @ \d{1,2}\.\d{1,2}\.\d{2,4},? \d{1,2}:\d{2}\s*")
CYR_RE = re.compile(r"[а-яёА-ЯЁ]")
LAT_RE = re.compile(r"[a-zA-Z]")

# Persona archetypes. A post goes to the archetype whose cues it matches best. These are
# composites of how the communities talked, not stand-ins for any individual poster.
PERSONAS: dict[str, list[str]] = {
    # chases times, records, hard levels
    "racer": [
        r"рекорд", r"секунд", r"\d+[.,:]\d\d", r"время", r"прош[её]л", r"пройти", r"уров", r"трасс[ауые]? \d",
        r"record", r"best time", r"seconds?", r"\bsecs?\b", r"level", r"beat", r"finish", r"hard",
        r"быстр", r"медал", r"лиг", r"league", r"175", r"250", r"350",
    ],
    # builds tracks, hacks jars, edits .mrg
    "modder": [
        r"\bмод", r"mrg", r"редактор", r"конструктор", r"jar", r"скин", r"\bmod", r"editor", r"skin",
        r"hex", r"создал", r"сделал трасс", r"свои трасс", r"levels? pack", r"track pack", r"трек",
        r"исходник", r"декомпил", r"apk", r"порт", r"port", r"java", r"j2me",
    ],
    # can't install it / stuck / asks
    "rookie": [
        r"помогите", r"подскаж", r"как\b", r"где\b", r"скача", r"не работает", r"ошибк", r"не запуска",
        r"\?\s*$", r"help", r"how do", r"where", r"download", r"doesn'?t work", r"error", r"stuck",
        r"кинь", r"скиньте", r"дайте", r"send me", r"телефон", r"phone",
    ],
    # remembers the old days
    "veteran": [
        r"детств", r"помню", r"ностальг", r"лет назад", r"раньше", r"было время", r"школ", r"олд",
        r"childhood", r"remember", r"nostalg", r"years ago", r"back in", r"old days", r"classic",
        r"оригинал", r"original", r"сименс", r"siemens", r"nokia", r"нокия", r"sony ericsson", r"k750",
    ],
    # pure hype
    "hypeman": [
        r"супер", r"класс", r"лучш", r"круто", r"обожаю", r"шедевр", r"рулит", r"!!+",
        r"best", r"awesome", r"amazing", r"addict", r"love", r"great game", r"legend", r"легенд",
    ],
    # smileys, banter, off-topic
    "joker": [
        r":\)|:\(|:D|xD|XD|\)\)+|\(\(+", r"\bлол\b", r"\blol\b", r"ахах|хаха|haha", r"\bгг\b", r"\bгы+\b",
        r"офф?топ", r"off.?topic", r"бугага", r"ржу", r"\brofl\b", r"\bкек\b", r":-\)", r"ыы+",
    ],
}
PERSONA_RES = {p: [re.compile(c, re.I | re.M) for c in cues] for p, cues in PERSONAS.items()}

# Event cues: lines that react to something that just happened in a race.
EVENT_CUES: dict[str, str] = {
    "flip": r"сальто|переворот|кувырк|флип|крутан|перевернул|flip|backflip|somersault|loop",
    "wheelie": r"на заднем|заднее колесо|вили|wheelie|back wheel|дыбы",
    "stoppy": r"на переднем|переднее колесо|stoppie|stoppy|front wheel",
    "air": r"прыж|прыгн|лет[иа]т|полет|полёт|улет|jump|air|fly|flew|трампл",
    "crash": r"упал|разбил|убил|убился|падаю|падает|голов|шею|crash|fell|died|break.*neck|wipe",
    "finish": r"прош[её]л|финиш|пройден|рекорд|finish|beat it|completed|record|got it",
    "track": r"трасс|уров|level|track|map|карт[аеу]|петл|loop|ям[аы]|pillar|trenches|столб",
}
EVENT_RES = {k: re.compile(v, re.I) for k, v in EVENT_CUES.items()}

HANDLE_PARTS_A = ["moto", "trial", "gd", "gravity", "flip", "k750", "w800", "e398", "rider", "jumper",
                  "loop", "wheelie", "stunt", "java", "midlet", "mrg", "bike", "crash", "nitro", "dirt"]
HANDLE_PARTS_B = ["king", "fan", "master", "kid", "pro", "maniac", "boy", "guru", "lord", "man", "x",
                  "777", "2006", "2007", "rus", "uk", "_", "zz", "ok", "max"]


def fake_handle(rng: random.Random) -> str:
    a = rng.choice(HANDLE_PARTS_A)
    b = rng.choice(HANDLE_PARTS_B)
    sep = rng.choice(["", "_", ""])
    h = f"{a}{sep}{b}"
    return h.capitalize() if rng.random() < 0.4 else h


ADDRESS_RE = re.compile(r"(?m)^([^\s,]{2,24}),(?=\s|\S)")
# Threads about mobile games in general: only lines that talk about Gravity Defied are kept.
OFF_TOPIC_THREADS = {"esato/182677", "esato/118113"}
OFF_TOPIC_FORUMS = {"gdclub_lounge"}  # off-topic lounges: keep only lines about the game
GD_RE = re.compile(r"gravity|gdtr|\bgd\b|гравит|гравик|грав[аеуыо]", re.I)


def looks_like_handle(tok: str) -> bool:
    if tok == "{name}":
        return False
    if re.search(r"[\d@!_.\-]", tok):
        return True
    if CYR_RE.search(tok) and LAT_RE.search(tok):
        return True
    return bool(re.match(r"^[A-Za-z]+$", tok) and re.search(r"[a-z][A-Z]", tok))


def lang_of(text: str) -> str | None:
    c = len(CYR_RE.findall(text))
    l = len(LAT_RE.findall(text))
    if c + l < 3:
        return None
    return "ru" if c >= l else "en"


def clean_body(lines: list[str]) -> str:
    keep: list[str] = []
    for ln in lines:
        s = ln.strip()
        if not s:
            keep.append("")
            continue
        if s.startswith("**Links:**") or s.startswith("**Attachments") or s.startswith("**Images"):
            continue
        if re.match(r"^- `[^`]+` \(", s):  # attachment list item
            continue
        if s.startswith("*") and s.endswith("*") and ("Joined" in s or "Сообщений" in s or "Posts:" in s
                                                    or "Группа" in s or "Регистрация" in s or "offline" in s):
            continue
        if s.startswith("> "):  # explicit quote block
            continue
        if s.startswith("<!--"):  # archive metadata comments (e.g. poster's phone)
            continue
        keep.append(s)
    text = "\n".join(keep).strip()
    text = QUOTE_HDR_RE.sub("", text)
    text = URL_RE.sub("", text)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)  # markdown links → text
    text = re.sub(r"[*_`]{1,3}", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{2,}", "\n", text)
    return text.strip()


def parse_topic(path: Path) -> list[dict]:
    forum = path.parent.name
    topic = path.stem
    posts: list[dict] = []
    cur: dict | None = None
    body: list[str] = []

    def flush() -> None:
        if cur is not None:
            cur["text"] = clean_body(body)
            posts.append(cur)

    for raw in path.read_text(encoding="utf-8").splitlines():
        m = POST_RE.match(raw)
        if m:
            flush()
            idx, author, date, pid = m.groups()
            cur = {"forum": forum, "topic": topic, "idx": int(idx), "author": author.strip(),
                   "date": date.strip(), "post": pid}
            body = []
        elif cur is not None:
            if raw.strip() == "---":
                continue
            body.append(raw)
    flush()
    return posts


def parse_pretranslated() -> dict[str, str]:
    """post id -> curated English text."""
    if not PRETRANSLATED.exists():
        return {}
    out: dict[str, str] = {}
    pid: str | None = None
    body: list[str] = []
    for raw in PRETRANSLATED.read_text(encoding="utf-8").splitlines():
        m = POST_RE.match(raw)
        if m or raw.startswith("#"):
            if pid is not None:
                t = clean_body(body)
                if t:
                    out[pid] = t
            pid = m.group(4) if m else None
            body = []
        elif pid is not None:
            body.append(raw)
    if pid is not None and clean_body(body):
        out[pid] = clean_body(body)
    return out


def year_of(date: str) -> int | None:
    m = re.search(r"(19|20)\d\d", date)
    if m:
        return int(m.group(0))
    m = re.search(r"\b\d{1,2}\.\d{1,2}\.(\d\d)\b", date)  # 4pda dd.mm.yy
    if m:
        return 2000 + int(m.group(1))
    return None


def persona_of(text: str, year: int | None, rng: random.Random) -> str:
    scores: dict[str, float] = {p: float(sum(len(r.findall(text)) for r in res)) for p, res in PERSONA_RES.items()}
    if year is not None and year >= 2013:
        scores["veteran"] += 1
    if len(text) < 40 and scores["joker"] == 0 and scores["rookie"] == 0:
        scores["hypeman"] += 0.5
    best = max(scores.values())
    if best == 0:
        return rng.choice(["hypeman", "joker", "racer"]) if len(text) < 60 else "veteran"
    tied = [p for p, s in scores.items() if s == best]
    return rng.choice(tied)


def split_chat(text: str, max_len: int = 180) -> list[str]:
    """Split a post into chat-sized chunks of whole sentences."""
    flat = re.sub(r"\s*\n\s*", " ", text).strip()
    if len(flat) <= max_len:
        return [flat] if flat else []
    sents = re.split(r"(?<=[.!?…)])\s+", flat)
    out: list[str] = []
    cur = ""
    for s in sents:
        if len(s) > max_len:
            if cur:
                out.append(cur)
                cur = ""
            out.append(s[:max_len].rsplit(" ", 1)[0])
            continue
        if len(cur) + 1 + len(s) <= max_len:
            cur = f"{cur} {s}".strip()
        else:
            out.append(cur)
            cur = s
    if cur:
        out.append(cur)
    return [c for c in out if c]


TEMPLATE_RE = re.compile(r"Прикрепленн|Последнее обновление программы|\( ?[\d.,]+ ?[КМ]Б ?\)|Скачать:|Размеры экрана|"
                         r"\.(jar|apk|zip|rar|mrg)\b", re.I)


def usable(line: str) -> bool:
    if len(line) < 2 or TEMPLATE_RE.search(line):
        return False
    if lang_of(line) is None and not re.search(r"[:;][-]?[)(DP]|\)\)", line):
        return False
    letters = len(CYR_RE.findall(line)) + len(LAT_RE.findall(line))
    return letters / max(1, len(line)) > 0.35 or len(line) < 25


def main() -> None:
    rng = random.Random(1337)
    OUT.mkdir(parents=True, exist_ok=True)
    pre = parse_pretranslated()

    topics = sorted(p for p in FORUMS.glob("*/*.md") if p.stem.isdigit() or re.match(r"^[0-9a-z]+$", p.stem))
    topics = [p for p in topics if p.name != "README.md" and "video_links" not in p.name]
    all_posts: list[dict] = []
    authors: set[str] = set()
    for t in topics:
        ps = parse_topic(t)
        all_posts.extend(ps)
        authors.update(p["author"] for p in ps)

    # Every real author gets a stable invented handle; real names never reach the model.
    handle_of = {}
    used = set()
    for a in sorted(authors):
        h = fake_handle(rng)
        while h in used:
            h = fake_handle(rng) + str(rng.randint(2, 99))
        used.add(h)
        handle_of[a] = h
    name_res = sorted((a for a in authors if len(a) >= 3), key=len, reverse=True)
    name_re = re.compile("|".join(re.escape(a) for a in name_res)) if name_res else None

    def scrub(text: str) -> str:
        if name_re is not None:
            text = name_re.sub("{name}", text)
        # Handles addressed at the start of a reply that were not in the author list.
        return ADDRESS_RE.sub(lambda m: "{name}," if looks_like_handle(m.group(1)) else m.group(0), text)

    posts_out = []
    for p in all_posts:
        text = scrub(p["text"])
        if not text or len(text) > 4000:
            continue
        lang = lang_of(text)
        if lang is None and not re.search(r"[:;]-?[)(D]", text):
            continue
        year = year_of(p["date"])
        rec = {
            "id": f"{p['forum']}/{p['topic']}/{p['post']}",
            "forum": p["forum"], "topic": p["topic"], "idx": p["idx"], "year": year,
            "handle": handle_of[p["author"]], "lang": lang or "ru",
            "persona": persona_of(text, year, rng), "text": text,
        }
        if p["post"] in pre:
            rec["en"] = scrub(pre[p["post"]])
        posts_out.append(rec)

    with (OUT / "posts.jsonl").open("w", encoding="utf-8") as f:
        for r in posts_out:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    # Chat lines with up to 3 preceding lines of thread context.
    lines_out = []
    by_topic: dict[str, list[dict]] = {}
    for r in posts_out:
        by_topic.setdefault(f"{r['forum']}/{r['topic']}", []).append(r)
    for ps in by_topic.values():
        ps.sort(key=lambda r: r["idx"])
        history: list[tuple[str, str]] = []
        for r in ps:
            chunks = [c for c in split_chat(r["text"]) if usable(c)]
            if f"{r['forum']}/{r['topic']}" in OFF_TOPIC_THREADS or r["forum"] in OFF_TOPIC_FORUMS:
                chunks = [c for c in chunks if GD_RE.search(c)]
            for ci, c in enumerate(chunks[:4]):
                events = [k for k, rx in EVENT_RES.items() if rx.search(c)]
                lines_out.append({
                    "id": f"{r['id']}#{ci}", "post": r["id"], "forum": r["forum"], "year": r["year"],
                    "lang": lang_of(c) or r["lang"], "persona": r["persona"], "handle": r["handle"],
                    "text": c, "events": events, "context": history[-3:],
                })
            if chunks:
                history.append((r["handle"], chunks[0]))

    with (OUT / "lines.jsonl").open("w", encoding="utf-8") as f:
        for r in lines_out:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    stats = {
        "posts": len(posts_out),
        "lines": len(lines_out),
        "authors": len(authors),
        "pretranslated_posts": sum(1 for r in posts_out if "en" in r),
        "lang": Counter(r["lang"] for r in lines_out),
        "persona": Counter(r["persona"] for r in lines_out),
        "forum": Counter(r["forum"] for r in lines_out),
        "events": Counter(e for r in lines_out for e in r["events"]),
        "chars": sum(len(r["text"]) for r in lines_out),
    }
    (OUT / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
