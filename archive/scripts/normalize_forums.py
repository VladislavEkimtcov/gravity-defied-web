#!/usr/bin/env python3
"""
Normalize all archived 2000s/2010s Gravity Defied forum threads, level catalogs,
wiki articles, and MRG verification metrics into clean JSON + readable Markdown files,
and emit master archive/index.json.
"""

import datetime
import json
import os
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def dedup_posts(posts, key="postId"):
    seen = set()
    out = []
    for p in posts:
        pid = p.get(key)
        if pid and pid in seen:
            continue
        if pid:
            seen.add(pid)
        out.append(p)
    return out


def clean_ws(s):
    if not s:
        return ""
    return re.sub(r"\n{3,}", "\n\n", s.replace("\r\n", "\n")).strip()


def write_thread_md(out_path: Path, topic: dict):
    lines = [
        f"# {topic['title']}",
        "",
        f"- **Forum:** `{topic['forum']}`",
        f"- **Topic ID:** `{topic['topicId']}`",
        f"- **Source URL:** {topic['url']}",
        f"- **Pages Fetched:** {topic.get('pagesFetched', 1)}",
        f"- **Unique Posts:** {topic['postCount']}",
    ]
    if topic.get("dateRange"):
        lines.append(f"- **Date Range:** {topic['dateRange'][0]} .. {topic['dateRange'][1]}")
    lines.append("")
    lines.append("---")
    lines.append("")

    for idx, p in enumerate(topic["posts"], 1):
        pid = p.get("postId", "")
        author = p.get("author") or "Unknown"
        dt = p.get("postedAt") or ""
        lines.append(f"## [{idx}] {author} — {dt} (post `{pid}`)")
        if p.get("userMeta"):
            meta_line = " | ".join(x.strip() for x in p["userMeta"].splitlines() if x.strip())
            if meta_line:
                lines.append(f"*{meta_line[:220]}*")
        lines.append("")
        if p.get("text"):
            lines.append(p["text"])
            lines.append("")
        if p.get("attachments"):
            lines.append("**Attachments:**")
            for a in p["attachments"]:
                lines.append(f"- `{a.get('name') or a.get('text') or a.get('href')}` ({a.get('href', '')})")
            lines.append("")
        if p.get("links"):
            ext_links = [l for l in p["links"] if l.get("href") and "act=Attach" not in l["href"] and "/dl/post/" not in l["href"]]
            if ext_links:
                lines.append("**Links:** " + ", ".join(f"[{l.get('text') or l['href']}]({l['href']})" for l in ext_links[:12]))
                lines.append("")
        lines.append("---")
        lines.append("")

    out_path.write_text("\n".join(lines), encoding="utf-8")


def normalize_esato():
    raw = json.loads((ROOT / "forums/esato/raw_topics.json").read_text(encoding="utf-8"))
    topics = []
    for t in raw:
        title = t["title"].split(">")[-1].strip()
        posts = []
        for p in dedup_posts(t["posts"]):
            posts.append({
                "postId": p["postId"],
                "author": p["author"],
                "postedAt": p["postedAt"],
                "userMeta": clean_ws(p.get("authorMeta", "")).replace("\n", " | "),
                "text": clean_ws(p.get("text", "")),
                "links": p.get("links", []),
                "quotes": p.get("quotes", []),
            })
        dates = [p["postedAt"] for p in posts if p["postedAt"]]
        topic = {
            "forum": "esato.com",
            "topicId": str(t["topicId"]),
            "title": title,
            "url": t["url"],
            "pagesFetched": t["pagesFetched"],
            "postCount": len(posts),
            "dateRange": [dates[0], dates[-1]] if dates else [],
            "posts": posts,
        }
        topics.append(topic)
        write_thread_md(ROOT / f"forums/esato/{topic['topicId']}.md", topic)

    (ROOT / "forums/esato/threads.json").write_text(json.dumps(topics, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "forums/esato/raw_topics.json").unlink()
    return topics


def normalize_motofan():
    raw = json.loads((ROOT / "forums/motofan/raw_topics.json").read_text(encoding="utf-8"))
    att_manifest = json.loads((ROOT / "forums/motofan/attachments_manifest.json").read_text(encoding="utf-8"))
    att_by_id = {str(a["attachId"]): a for a in att_manifest}

    topics = []
    for t in raw:
        posts = []
        for p in dedup_posts(t["posts"]):
            pm = clean_ws(p.get("postMeta", ""))
            dm = re.search(r"(\d{1,2}\.\d{1,2}\.\d{4},\s*\d{1,2}:\d{2})", pm)
            posted_at = dm.group(1) if dm else pm
            atts = []
            seen_att = set()
            for a in p.get("attachLinks", []):
                aid = str(a.get("attachId") or "")
                if aid in seen_att:
                    continue
                seen_att.add(aid)
                info = att_by_id.get(aid, {})
                atts.append({
                    "attachId": aid,
                    "name": info.get("filename") or a.get("text") or aid,
                    "origName": info.get("origName", ""),
                    "size": info.get("size"),
                    "href": a.get("href", ""),
                    "archivedPath": f"forums/motofan/attachments/{info['filename']}" if info.get("filename") else None,
                })
            posts.append({
                "postId": p["postId"],
                "author": p["author"],
                "postedAt": posted_at,
                "userMeta": clean_ws(p.get("userMeta", "")),
                "text": clean_ws(p.get("text", "")),
                "attachments": atts,
                "links": p.get("links", []),
            })
        dates = [p["postedAt"] for p in posts if p["postedAt"]]
        topic = {
            "forum": "forum.motofan.ru",
            "topicId": str(t["topicId"]),
            "title": t["title"],
            "url": t["url"],
            "pagesFetched": t["pagesFetched"],
            "postCount": len(posts),
            "dateRange": [dates[0], dates[-1]] if dates else [],
            "posts": posts,
        }
        topics.append(topic)
        write_thread_md(ROOT / f"forums/motofan/{topic['topicId']}.md", topic)

    (ROOT / "forums/motofan/threads.json").write_text(json.dumps(topics, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "forums/motofan/raw_topics.json").unlink()
    return topics


def normalize_seclub():
    raw_list = [
        json.loads((ROOT / "forums/seclub/raw_5920.json").read_text(encoding="utf-8")),
        json.loads((ROOT / "forums/seclub/raw_26338.json").read_text(encoding="utf-8")),
    ]
    raw_list.extend(json.loads((ROOT / "forums/seclub/raw_other.json").read_text(encoding="utf-8")))

    topics = []
    for t in raw_list:
        posts = []
        for p in dedup_posts(t["posts"]):
            badges = p.get("badgesAndDates", [])
            date_str = ""
            is_ts = False
            for b in badges:
                if b == "ts":
                    is_ts = True
                elif b:
                    date_str = b
            posts.append({
                "postId": p["postId"],
                "author": p["author"],
                "isTopicStarter": is_ts,
                "postedAt": date_str,
                "userUrl": p.get("userUrl", ""),
                "text": clean_ws(p.get("text", "")),
                "links": p.get("links", []),
            })
        dates = [p["postedAt"] for p in posts if p["postedAt"]]
        topic = {
            "forum": "seclub.org",
            "topicId": str(t["topicId"]),
            "title": t["title"],
            "url": t["url"],
            "pagesFetched": t["pagesFetched"],
            "postCount": len(posts),
            "dateRange": [dates[0], dates[-1]] if dates else [],
            "posts": posts,
        }
        topics.append(topic)
        write_thread_md(ROOT / f"forums/seclub/{topic['topicId']}.md", topic)

    (ROOT / "forums/seclub/threads.json").write_text(json.dumps(topics, ensure_ascii=False, indent=2), encoding="utf-8")
    for fn in ["raw_5920.json", "raw_26338.json", "raw_other.json"]:
        (ROOT / "forums/seclub" / fn).unlink()
    return topics


def normalize_4pda():
    raw = json.loads((ROOT / "forums/4pda/raw_topics.json").read_text(encoding="utf-8"))
    raw.append(json.loads((ROOT / "forums/4pda/raw_332312.json").read_text(encoding="utf-8")))
    topics = []
    for t in raw:
        posts = []
        for p in dedup_posts(t["posts"]):
            atts = [
                {"name": a.get("text") or a.get("href", "").split("/")[-1], "href": a.get("href", ""), "note": "4PDA guest dl/post returns 404 without login"}
                for a in p.get("attachLinks", [])
            ]
            posts.append({
                "postId": p["postId"],
                "postNum": p.get("postNum", ""),
                "author": p["author"],
                "postedAt": p.get("postedAt", ""),
                "userMeta": clean_ws(p.get("userMeta", "")),
                "text": clean_ws(p.get("text", "")),
                "attachments": atts,
                "links": p.get("links", []),
                "quotes": p.get("quotes", []),
            })
        dates = [p["postedAt"] for p in posts if p["postedAt"]]
        topic = {
            "forum": "4pda.to",
            "topicId": str(t["topicId"]),
            "title": t["title"],
            "url": t["url"],
            "pagesFetched": t["pagesFetched"],
            "postCount": len(posts),
            "dateRange": [dates[0], dates[-1]] if dates else [],
            "posts": posts,
        }
        topics.append(topic)
        write_thread_md(ROOT / f"forums/4pda/{topic['topicId']}.md", topic)

    (ROOT / "forums/4pda/threads.json").write_text(json.dumps(topics, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "forums/4pda/raw_topics.json").unlink()
    (ROOT / "forums/4pda/raw_332312.json").unlink()
    return topics


def normalize_annimon():
    raw = json.loads((ROOT / "forums/annimon/raw_topics.json").read_text(encoding="utf-8"))
    topics = []
    for t in raw:
        title = re.sub(r"\s*\|\s*aNNiMON\.com$", "", t["title"]).strip()
        posts = []
        for p in dedup_posts(t["posts"]):
            posts.append({
                "postId": p["postId"],
                "author": p["author"],
                "postedAt": p.get("postedAt", ""),
                "userMeta": clean_ws(p.get("userInfo", "")),
                "text": clean_ws(p.get("text", "")),
                "links": p.get("links", []),
            })
        dates = [p["postedAt"] for p in posts if p["postedAt"]]
        topic = {
            "forum": "annimon.com",
            "topicId": str(t["topicId"]),
            "title": title,
            "url": t["url"],
            "pagesFetched": t["pagesFetched"],
            "postCount": len(posts),
            "dateRange": [dates[0], dates[-1]] if dates else [],
            "posts": posts,
        }
        topics.append(topic)
        write_thread_md(ROOT / f"forums/annimon/{topic['topicId']}.md", topic)

    (ROOT / "forums/annimon/threads.json").write_text(json.dumps(topics, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "forums/annimon/raw_topics.json").unlink()
    return topics


def normalize_xda():
    raw = json.loads((ROOT / "forums/xda/raw_topics.json").read_text(encoding="utf-8"))
    att_manifest = json.loads((ROOT / "forums/xda/attachments_manifest.json").read_text(encoding="utf-8"))
    topics = []
    for t in raw:
        posts = []
        for p in dedup_posts(t["posts"]):
            atts = [
                {
                    "name": a.get("text") or a.get("href", ""),
                    "href": a.get("href", ""),
                }
                for a in p.get("attachLinks", [])
            ]
            posts.append({
                "postId": p["postId"],
                "author": p["author"],
                "postedAt": p.get("postedAt", ""),
                "text": clean_ws(p.get("text", "")),
                "attachments": atts if atts else (att_manifest if len(posts) == 0 else []),
                "links": p.get("links", []),
            })
        dates = [p["postedAt"] for p in posts if p["postedAt"]]
        topic = {
            "forum": "xdaforums.com",
            "topicId": str(t["topicId"]),
            "title": t["title"],
            "url": t["url"],
            "pagesFetched": 1,
            "postCount": len(posts),
            "dateRange": [dates[0], dates[-1]] if dates else [],
            "posts": posts,
        }
        topics.append(topic)
        write_thread_md(ROOT / f"forums/xda/{topic['topicId']}.md", topic)

    (ROOT / "forums/xda/threads.json").write_text(json.dumps(topics, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "forums/xda/raw_topics.json").unlink()
    return topics


def flatten_reddit_comments(children, out):
    for ch in children:
        if ch.get("kind") != "t1":
            continue
        d = ch["data"]
        ts = datetime.datetime.fromtimestamp(d.get("created_utc", 0), datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        out.append({
            "postId": d.get("id", ""),
            "author": d.get("author", "[deleted]"),
            "postedAt": ts,
            "score": d.get("score", 0),
            "parentId": d.get("parent_id", ""),
            "text": clean_ws(d.get("body", "")),
            "links": [],
        })
        rep = d.get("replies")
        if isinstance(rep, dict):
            flatten_reddit_comments(rep.get("data", {}).get("children", []), out)


def normalize_reddit():
    raw = json.loads((ROOT / "forums/reddit/raw_topics.json").read_text(encoding="utf-8"))
    topics = []
    for item in raw:
        sub = item["data"][0]["data"]["children"][0]["data"]
        ts = datetime.datetime.fromtimestamp(sub.get("created_utc", 0), datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        posts = [{
            "postId": sub.get("id", ""),
            "author": sub.get("author", "[deleted]"),
            "postedAt": ts,
            "score": sub.get("score", 0),
            "text": clean_ws((sub.get("selftext") or "") + (f"\nURL: {sub.get('url')}" if sub.get("url") and not sub.get("is_self") else "")),
            "links": [{"text": sub.get("url", ""), "href": sub.get("url", "")}] if sub.get("url") else [],
        }]
        flatten_reddit_comments(item["data"][1]["data"]["children"], posts)
        dates = [p["postedAt"] for p in posts if p["postedAt"]]
        topic = {
            "forum": "reddit.com",
            "topicId": sub.get("id", ""),
            "subreddit": sub.get("subreddit", ""),
            "title": sub.get("title", ""),
            "url": "https://www.reddit.com" + sub.get("permalink", ""),
            "pagesFetched": 1,
            "postCount": len(posts),
            "dateRange": [dates[0], dates[-1]] if dates else [],
            "posts": posts,
        }
        topics.append(topic)
        write_thread_md(ROOT / f"forums/reddit/{topic['topicId']}.md", topic)

    (ROOT / "forums/reddit/threads.json").write_text(json.dumps(topics, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "forums/reddit/raw_topics.json").unlink()
    return topics


def normalize_levels():
    # GDTR.net
    gdtr_raw = json.loads((ROOT / "levels/gdtr_net/catalog_and_docs.json").read_text(encoding="utf-8"))
    (ROOT / "levels/gdtr_net/catalog.json").write_text(json.dumps(gdtr_raw["mods"], ensure_ascii=False, indent=2), encoding="utf-8")
    for doc in gdtr_raw["docs"]:
        slug = doc["path"].strip("/").replace("/", "_") or "index"
        md = f"# {doc['title']}\n\nSource: {doc['url']}\n\n---\n\n{doc['text']}\n"
        (ROOT / f"levels/gdtr_net/handbook/{slug}.md").write_text(md, encoding="utf-8")
    (ROOT / "levels/gdtr_net/catalog_and_docs.json").unlink()

    # GDmod.RU
    cat_1049 = json.loads((ROOT / "levels/gdmod_ru/catalog_all_1049.json").read_text(encoding="utf-8"))
    cat_skins = json.loads((ROOT / "levels/gdmod_ru/catalog_and_skins.json").read_text(encoding="utf-8"))
    (ROOT / "levels/gdmod_ru/catalog.json").write_text(json.dumps(cat_1049["levels"], ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "levels/gdmod_ru/skins.json").write_text(json.dumps(cat_skins["skins"], ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "levels/gdmod_ru/catalog_all_1049.json").unlink()
    (ROOT / "levels/gdmod_ru/catalog_and_skins.json").unlink()

    # WikiGD
    wp = json.loads((ROOT / "levels/gdmod_ru/wiki/wiki_pages.json").read_text(encoding="utf-8"))
    we = json.loads((ROOT / "levels/gdmod_ru/wiki/wiki_extra.json").read_text(encoding="utf-8"))
    by_title = {}
    for p in wp["pages"] + we:
        if p.get("status") == 200 and p.get("text"):
            by_title[p["title"].replace("_", " ")] = p
    articles = [by_title[k] for k in sorted(by_title)]
    (ROOT / "levels/gdmod_ru/wiki/articles.json").write_text(json.dumps(articles, ensure_ascii=False, indent=2), encoding="utf-8")
    md_lines = ["# WikiGD (wiki.gdmod.ru) Archival Snapshot", "", f"Total archived articles: **{len(articles)}**", ""]
    for a in articles:
        md_lines.extend([f"## {a['title']}", "", f"Source: {a['url']}", "", a["text"], "", "---", ""])
    (ROOT / "levels/gdmod_ru/wiki/articles.md").write_text("\n".join(md_lines), encoding="utf-8")
    (ROOT / "levels/gdmod_ru/wiki/wiki_pages.json").unlink()
    (ROOT / "levels/gdmod_ru/wiki/wiki_extra.json").unlink()

    return len(gdtr_raw["mods"]), len(cat_1049["levels"]), len(cat_skins["skins"]), len(articles)


def build_master_index(forum_map, level_stats):
    mrg_report = json.loads((ROOT / "levels/mrg_verification_report.json").read_text(encoding="utf-8"))
    recs = mrg_report["records"]

    # Cross-source SHA overlap
    shas_by_source = {}
    for r in recs:
        shas_by_source.setdefault(r["source"], set()).add(r["sha256"])

    gdtr_s = shas_by_source.get("gdtr_net", set())
    gdmod_s = shas_by_source.get("gdmod_ru", set())
    moto_s = shas_by_source.get("motofan", set())

    forum_summary = {}
    total_topics = 0
    total_posts = 0
    for name, topics in forum_map.items():
        pc = sum(t["postCount"] for t in topics)
        total_topics += len(topics)
        total_posts += pc
        forum_summary[name] = {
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

    index = {
        "project": "Gravity Defied (2004–2010s) Academic Fan Forum & Level Pack Archive",
        "generatedAtUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "totals": {
            "forums": len(forum_map),
            "topics": total_topics,
            "posts": total_posts,
            "gdtrNetMods": level_stats[0],
            "gdmodRuLevelPacks": level_stats[1],
            "gdmodRuSkins": level_stats[2],
            "wikiGdArticles": level_stats[3],
            "mrgVerification": mrg_report["summary"],
            "crossSourceUniqueSha256": {
                "gdtr_net": len(gdtr_s),
                "gdmod_ru": len(gdmod_s),
                "motofan": len(moto_s),
                "gdtr_and_gdmod_overlap": len(gdtr_s & gdmod_s),
                "gdtr_only": len(gdtr_s - gdmod_s - moto_s),
                "gdmod_only": len(gdmod_s - gdtr_s - moto_s),
                "motofan_not_in_gdtr_or_gdmod": len(moto_s - gdtr_s - gdmod_s),
                "union_all_sources": len(gdtr_s | gdmod_s | moto_s),
            },
        },
        "forums": forum_summary,
    }
    (ROOT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(index["totals"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    forum_map = {
        "esato": normalize_esato(),
        "motofan": normalize_motofan(),
        "seclub": normalize_seclub(),
        "4pda": normalize_4pda(),
        "annimon": normalize_annimon(),
        "xda": normalize_xda(),
        "reddit": normalize_reddit(),
    }
    level_stats = normalize_levels()
    build_master_index(forum_map, level_stats)
