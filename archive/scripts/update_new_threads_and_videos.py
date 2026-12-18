#!/usr/bin/env python3
"""
Incorporate MotoFan banner slogan discovery + additional threads (158713, 47682),
DimonVideo Android v0.923 thread (388949), re-run nested MRG extraction & verification,
build archive/forums/video_links.{json,md} (links only, no video binary downloads),
and refresh archive/index.json.
"""

import datetime
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from normalize_forums import clean_ws, dedup_posts, write_thread_md  # noqa: E402
from extract_nested_mrg import extract_motofan  # noqa: E402


def parse_mcp_json(step_num: str):
    p = Path(
        f"/Users/ekimtco2/.gemini/antigravity-cli/brain/"
        f"a3004f8a-ad22-4aef-b81a-0bf26543ac4f/.system_generated/steps/{step_num}/output.txt"
    )
    txt = p.read_text(encoding="utf-8")
    m = re.search(r"```json\n(.*?)\n```", txt, re.S)
    return json.loads(m.group(1))


def update_motofan():
    mf_dir = ROOT / "forums" / "motofan"
    manifest_path = mf_dir / "attachments_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not any(str(a.get("attachId")) == "193121" for a in manifest):
        rar_size = (mf_dir / "attachments" / "193121_PeDaKTOP.rar").stat().st_size
        manifest.append({
            "attachId": "193121",
            "filename": "193121_PeDaKTOP.rar",
            "origName": "PeDaKTOP.rar",
            "size": rar_size,
            "contentType": "application/zip",
            "url": "https://forum.motofan.ru/index.php?act=Attach&type=post&id=193121",
            "note": "Topic 158713 track editor archive (Grav.wmv attachId=193120 linked only, not downloaded)",
        })
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    extract_motofan()

    threads_path = mf_dir / "threads.json"
    threads = json.loads(threads_path.read_text(encoding="utf-8"))
    by_id = {str(t["topicId"]): t for t in threads}

    # Topic 158713 ("Редактор карт для Gravity") - from step 470 live DOM capture
    rar_size = (mf_dir / "attachments" / "193121_PeDaKTOP.rar").stat().st_size
    t158713 = {
        "forum": "forum.motofan.ru",
        "topicId": "158713",
        "title": "Редактор карт для Gravity",
        "url": "https://forum.motofan.ru/index.php?showtopic=158713",
        "pagesFetched": 1,
        "postCount": 1,
        "dateRange": ["31.1.2009, 6:06", "31.1.2009, 6:06"],
        "posts": [
            {
                "postId": "1264768",
                "author": "DJ DAX",
                "postedAt": "31.1.2009, 6:06",
                "userMeta": "Раздел: Java-игры и Java-приложения",
                "text": (
                    "С помощью этой программы вы сможете делать свои треки к игре Gravity Defied !\n"
                    "Вот видео инструктор [Grav.wmv (4.19 мегабайт, Кол-во скачиваний: 805 — linked only, not downloaded)](https://forum.motofan.ru/index.php?act=Attach&type=post&id=193120), "
                    "как делать треки с помощью этой проги.\n"
                    "PeDaKTOP.rar (453.99 килобайт, Кол-во скачиваний: 524)"
                ),
                "attachments": [
                    {
                        "attachId": "193120",
                        "name": "Grav.wmv (4.19 MB — linked only, video not downloaded)",
                        "origName": "Grav.wmv",
                        "size": None,
                        "href": "https://forum.motofan.ru/index.php?act=Attach&type=post&id=193120",
                        "archivedPath": None,
                    },
                    {
                        "attachId": "193121",
                        "name": "193121_PeDaKTOP.rar",
                        "origName": "PeDaKTOP.rar",
                        "size": rar_size,
                        "href": "https://forum.motofan.ru/index.php?act=Attach&type=post&id=193121",
                        "archivedPath": "forums/motofan/attachments/193121_PeDaKTOP.rar",
                    },
                ],
                "links": [
                    {"text": "Grav.wmv (4.19 MB video tutorial)", "href": "https://forum.motofan.ru/index.php?act=Attach&type=post&id=193120"},
                    {"text": "PeDaKTOP.rar", "href": "https://forum.motofan.ru/index.php?act=Attach&type=post&id=193121"},
                ],
            }
        ],
    }
    by_id["158713"] = t158713
    write_thread_md(mf_dir / "158713.md", t158713)

    # Topic 47682 ("Gravity Defied" - V635/E398 compatibility, Feb 2006)
    d462 = parse_mcp_json("462")
    raw47682 = d462["t47682"]
    posts_47682 = []
    for p in dedup_posts(raw47682["posts"]):
        pm = clean_ws(p.get("postedAt", ""))
        dm = re.search(r"(\d{1,2}\.\d{1,2}\.\d{4},\s*\d{1,2}:\d{2})", pm)
        posted_at = dm.group(1) if dm else pm
        posts_47682.append({
            "postId": str(p["postId"]),
            "author": clean_ws(p.get("author", "")),
            "postedAt": posted_at,
            "userMeta": "",
            "text": clean_ws(p.get("text", "")),
            "attachments": [],
            "links": [l for l in p.get("links", []) if l.get("href")],
        })
    dates = [p["postedAt"] for p in posts_47682 if p["postedAt"]]
    t47682 = {
        "forum": "forum.motofan.ru",
        "topicId": "47682",
        "title": "Gravity Defied (V635 / E398)",
        "url": raw47682["url"],
        "pagesFetched": 1,
        "postCount": len(posts_47682),
        "dateRange": [dates[0], dates[-1]] if dates else [],
        "posts": posts_47682,
    }
    by_id["47682"] = t47682
    write_thread_md(mf_dir / "47682.md", t47682)

    order = ["47682", "139850", "158713", "171448"]
    ordered_topics = [by_id[k] for k in order if k in by_id] + [v for k, v in by_id.items() if k not in order]
    threads_path.write_text(json.dumps(ordered_topics, ensure_ascii=False, indent=2), encoding="utf-8")
    return ordered_topics


def update_dimonvideo():
    dv_dir = ROOT / "forums" / "dimonvideo"
    dv_dir.mkdir(parents=True, exist_ok=True)
    d481 = parse_mcp_json("481")
    items = d481["https://dimonvideo.ru/uploader/388949"]["items"]

    posts = []
    # Item 0 is the release upload description by Asat-777
    release_item = items[0]
    rel_links = []
    seen_href = set()
    for l in release_item.get("links", []):
        h = l.get("h", "")
        if not h or h.endswith("#") or "share.php" in h or "intent/tweet" in h or "max.ru" in h:
            continue
        if h not in seen_href:
            seen_href.add(h)
            rel_links.append({"text": l.get("t") or h, "href": h})
    posts.append({
        "postId": "388949-op",
        "author": "Asat-777",
        "postedAt": "2012-03-25 .. 2012-08-19",
        "userMeta": "Переводы для Android | Профи | Реп. 118",
        "text": (
            "Gravity Defied v.0.923 (Android 1.5+, Codebrew Software | GPM, Русский / Английский)\n\n"
            "Android-версия легендарнейшего мототриала!\n"
            "Игру делает тот же разработчик, что создал оригинальный Gravity Defied ещё во времена царства симесов.\n\n"
            "Что нового:\n"
            "- Исправлено падение приложения на Android 1.5 и Android 4.0;\n"
            "- Добавлена возможность добавления пользовательских уровней (https://codebrew.se/);\n"
            "- Добавлено 4 новых уровня (Flex, Towers, Canyon, Apex);\n"
            "- Добавлена полоска-индикатор, отображающая степень прохождения уровня;\n"
            "- Добавлено увеличение щипком во время игры (на Android 2.1 и ниже используйте кнопки громкости).\n\n"
            "Оригинальная английская версия (ссылка): 403829_gravity_defied_v.apk (170.17 Kb)"
        ),
        "attachments": [
            {
                "name": "403829_gravity_defied_v.apk (170.17 Kb — linked only)",
                "href": "https://cdn.dimonvid.ru/uploader/att/perevody-dlya-android/403829_gravity_defied_v.apk",
            }
        ],
        "links": [
            {"text": "403829_gravity_defied_v.apk", "href": "https://cdn.dimonvid.ru/uploader/att/perevody-dlya-android/403829_gravity_defied_v.apk"},
            {"text": "Дополнительный скрин #1", "href": "https://cdn.dimonvid.ru/uploader/att/perevody-dlya-android/388950_01.png"},
            {"text": "Дополнительный скрин #2", "href": "https://cdn.dimonvid.ru/uploader/att/perevody-dlya-android/388949_02.png"},
            {"text": "Дополнительный скрин #3", "href": "https://cdn.dimonvid.ru/uploader/att/perevody-dlya-android/388949_03.png"},
            {"text": "Дополнительный скрин #4", "href": "https://cdn.dimonvid.ru/uploader/att/perevody-dlya-android/388949_04.png"},
        ],
    })

    for it in reversed(items[1:]):
        lines = [clean_ws(x) for x in it["text"].splitlines() if clean_ws(x)]
        author = lines[0] if lines else "Unknown"
        date = lines[1] if len(lines) > 1 else ""
        num = lines[2] if len(lines) > 2 else ""
        body_lines = lines[3:]
        if body_lines and body_lines[-1] in {"0", "1", "-1"}:
            body_lines = body_lines[:-1]
        cid = ""
        for l in it.get("links", []):
            m = re.search(r"/comm/uploader/(\d+)", l.get("h", ""))
            if m:
                cid = m.group(1)
        posts.append({
            "postId": cid or f"388949-{num.lstrip('#')}",
            "author": author,
            "postedAt": date,
            "userMeta": num,
            "text": "\n".join(body_lines),
            "attachments": [],
            "links": [{"text": l.get("t") or l.get("h"), "href": l["h"]} for l in it.get("links", []) if l.get("h")],
        })

    topic = {
        "forum": "dimonvideo.ru",
        "topicId": "388949",
        "title": "Gravity Defied v.0.923 (Android port & comments)",
        "url": "https://dimonvideo.ru/uploader/388949",
        "pagesFetched": 2,
        "postCount": len(posts),
        "dateRange": ["25 марта 2012", "20 августа 2012"],
        "posts": posts,
    }
    (dv_dir / "threads.json").write_text(json.dumps([topic], ensure_ascii=False, indent=2), encoding="utf-8")
    write_thread_md(dv_dir / "388949.md", topic)
    return [topic]


def build_video_links():
    entries = []
    seen = set()
    vid_re = re.compile(r"https?://(?:www\.|m\.)?(?:youtube\.com|youtu\.be|vk\.com/video|vkvideo\.ru|rutube\.ru|vimeo\.com)[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+", re.I)
    media_re = re.compile(r"\.(?:mp4|3gp|wmv|avi|mov|webm|mkv)(?:$|\?)", re.I)

    def add_entry(source, container_id, title, post_id, author, posted_at, url, label, kind):
        for part in re.split(r"(?=https?://)", url):
            if not part.startswith("http"):
                continue
            clean_url = re.sub(r"https?://.*", lambda m: m.group(0), part).rstrip(").,;\"'")
            clean_url = clean_url.replace("http://www.youtube.com/watch?feature=playe...p;", "http://www.youtube.com/watch?")
            if "..." in clean_url or not clean_url.startswith("http"):
                continue
            key = (source, str(container_id), str(post_id), clean_url)
            if key in seen:
                continue
            seen.add(key)
            entries.append({
                "source": source,
                "topicOrArticleId": str(container_id),
                "topicOrArticleTitle": title,
                "postId": str(post_id) if post_id else "",
                "author": author or "",
                "postedAt": posted_at or "",
                "label": clean_ws(label),
                "url": clean_url,
                "kind": kind,
                "downloadPolicy": "linked_only_not_downloaded",
            })

    for tf in sorted((ROOT / "forums").glob("*/threads.json")):
        forum_key = tf.parent.name
        topics = json.loads(tf.read_text(encoding="utf-8"))
        for t in topics:
            for p in t.get("posts", []):
                # Check links and attachments
                for l in p.get("links", []):
                    href = l.get("href", "")
                    if not href:
                        continue
                    if vid_re.match(href):
                        kind = "youtube" if "youtu" in href.lower() else "external_video"
                        add_entry(forum_key, t["topicId"], t["title"], p.get("postId"), p.get("author"), p.get("postedAt"), href, l.get("text") or href, kind)
                    elif media_re.search(href) or media_re.search(l.get("text", "")):
                        add_entry(forum_key, t["topicId"], t["title"], p.get("postId"), p.get("author"), p.get("postedAt"), href, l.get("text") or href, "attached_video_file")
                for a in p.get("attachments", []):
                    href = a.get("href", "")
                    name = a.get("origName") or a.get("name") or ""
                    if href and (media_re.search(href) or media_re.search(name)):
                        add_entry(forum_key, t["topicId"], t["title"], p.get("postId"), p.get("author"), p.get("postedAt"), href, name, "attached_video_file")
                for u in vid_re.findall(p.get("text", "")):
                    kind = "youtube" if "youtu" in u.lower() else "external_video"
                    add_entry(forum_key, t["topicId"], t["title"], p.get("postId"), p.get("author"), p.get("postedAt"), u, u, kind)

    # WikiGD video links
    wiki_path = ROOT / "levels" / "gdmod_ru" / "wiki" / "articles.json"
    if wiki_path.exists():
        for art in json.loads(wiki_path.read_text(encoding="utf-8")):
            for l in art.get("links", []):
                href = l.get("href", "")
                if vid_re.match(href):
                    add_entry("wikigd", art["title"], art["title"], "", "", "", href, l.get("text") or href, "youtube" if "youtu" in href.lower() else "external_video")
            for u in vid_re.findall(art.get("text", "")):
                add_entry("wikigd", art["title"], art["title"], "", "", "", u, u, "youtube" if "youtu" in u.lower() else "external_video")

    (ROOT / "forums" / "video_links.json").write_text(json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8")

    md = [
        "# Archived Video Links Index (Linked Only — No Video Binaries Downloaded)",
        "",
        f"Total indexed video links across forums and WikiGD: **{len(entries)}**",
        "",
        "> Videos and video attachments referenced in archived threads are cataloged here by URL without downloading video binaries.",
        "",
    ]
    by_src = {}
    for e in entries:
        by_src.setdefault(e["source"], []).append(e)
    for src, rows in by_src.items():
        md.append(f"## `{src}` ({len(rows)} links)")
        md.append("")
        md.append("| Topic / Article | Post | Author | Date | Kind | Link |")
        md.append("| --- | --- | --- | --- | --- | --- |")
        for r in rows:
            lbl = (r["label"] or r["url"]).replace("|", "\\|")[:70]
            t = r["topicOrArticleTitle"].replace("|", "\\|")[:55]
            md.append(f"| `{r['topicOrArticleId']}` {t} | `{r['postId']}` | {r['author']} | {r['postedAt']} | `{r['kind']}` | [{lbl}]({r['url']}) |")
        md.append("")
    (ROOT / "forums" / "video_links.md").write_text("\n".join(md), encoding="utf-8")
    return entries


def refresh_index(video_count: int):
    # Run MRG verification script
    subprocess.run(["node", str(ROOT / "scripts" / "verify_mrg_corpus.mjs")], check=True)
    mrg_report = json.loads((ROOT / "levels" / "mrg_verification_report.json").read_text(encoding="utf-8"))
    recs = mrg_report["records"]
    shas_by_source = {}
    for r in recs:
        shas_by_source.setdefault(r["source"], set()).add(r["sha256"])
    gdtr_s = shas_by_source.get("gdtr_net", set())
    gdmod_s = shas_by_source.get("gdmod_ru", set())
    moto_s = shas_by_source.get("motofan", set())

    idx = json.loads((ROOT / "index.json").read_text(encoding="utf-8"))
    forum_order = ["esato", "motofan", "seclub", "4pda", "annimon", "xda", "reddit", "dimonvideo"]
    forums_out = {}
    total_topics = 0
    total_posts = 0
    for name in forum_order:
        tf = ROOT / "forums" / name / "threads.json"
        if not tf.exists():
            continue
        topics = json.loads(tf.read_text(encoding="utf-8"))
        pc = sum(t["postCount"] for t in topics)
        total_topics += len(topics)
        total_posts += pc
        forums_out[name] = {
            "topicCount": len(topics),
            "postCount": pc,
            "topics": [
                {
                    "topicId": t["topicId"],
                    "title": t["title"],
                    "url": t["url"],
                    "pagesFetched": t["pagesFetched"],
                    "postCount": t["postCount"],
                    "dateRange": t.get("dateRange", []),
                    "markdownPath": f"forums/{name}/{t['topicId']}.md",
                }
                for t in topics
            ],
        }
    idx["generatedAtUtc"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    idx["totals"]["forums"] = len(forums_out)
    idx["totals"]["topics"] = total_topics
    idx["totals"]["posts"] = total_posts
    idx["totals"]["videoLinksIndexed"] = video_count
    idx["totals"]["mrgVerification"] = mrg_report["summary"]
    idx["totals"]["crossSourceUniqueSha256"] = {
        "gdtr_net": len(gdtr_s),
        "gdmod_ru": len(gdmod_s),
        "motofan": len(moto_s),
        "gdtr_and_gdmod_overlap": len(gdtr_s & gdmod_s),
        "gdtr_only": len(gdtr_s - gdmod_s - moto_s),
        "gdmod_only": len(gdmod_s - gdtr_s - moto_s),
        "motofan_not_in_gdtr_or_gdmod": len(moto_s - gdtr_s - gdmod_s),
        "union_all_sources": len(gdtr_s | gdmod_s | moto_s),
    }
    idx["forums"] = forums_out
    (ROOT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(idx["totals"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    update_motofan()
    update_dimonvideo()
    vids = build_video_links()
    print(f"Indexed video links: {len(vids)}")
    refresh_index(len(vids))
