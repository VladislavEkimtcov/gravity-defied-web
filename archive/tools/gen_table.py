#!/usr/bin/env python3
"""Generate archive/tools/ru2en_table.h from archive/translations/*.tsv."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
PHRASES_TSV = ROOT / "translations" / "phrases.tsv"
GLOSSARY_TSV = ROOT / "translations" / "glossary.tsv"
OUT_HDR = Path(__file__).resolve().parent / "ru2en_table.h"


def load_tsv(path: Path) -> list[tuple[str, str]]:
    entries: dict[str, str] = {}
    with path.open("r", encoding="utf-8") as f:
        for lineno, raw in enumerate(f, 1):
            line = raw.rstrip("\r\n")
            if not line or line.startswith("#"):
                continue
            parts = line.split("\t")
            if len(parts) != 2:
                raise ValueError(f"{path}:{lineno}: expected 2 tab-separated fields")
            key = parts[0].strip().lower()
            val = parts[1].strip()
            if not key or not val:
                raise ValueError(f"{path}:{lineno}: empty key or value")
            entries[key] = val
    return sorted(entries.items(), key=lambda kv: kv[0].encode("utf-8"))


def c_escape(s: str) -> str:
    out = ['"']
    for ch in s:
        if ch == "\\":
            out.append("\\\\")
        elif ch == '"':
            out.append('\\"')
        elif ch == "\n":
            out.append("\\n")
        elif ch == "\r":
            out.append("\\r")
        elif ch == "\t":
            out.append("\\t")
        else:
            out.append(ch)
    out.append('"')
    return "".join(out)


def emit_array(name: str, items: list[tuple[str, str]]) -> list[str]:
    lines = [f"static const RuEnEntry {name}[] = {{"]
    for k, v in items:
        blen = len(k.encode("utf-8"))
        lines.append(f"    {{{c_escape(k)}, {c_escape(v)}, {blen}u}},")
    lines.append("};")
    lines.append(
        f"static const size_t {name}_LEN = sizeof({name}) / sizeof({name}[0]);"
    )
    return lines


def main() -> int:
    phrases = load_tsv(PHRASES_TSV)
    words = load_tsv(GLOSSARY_TSV)
    lines = [
        "/* Generated deterministically by gen_table.py — do not edit manually. */",
        "#ifndef RU2EN_TABLE_H",
        "#define RU2EN_TABLE_H",
        "",
        "#include <stddef.h>",
        "",
        "typedef struct {",
        "    const char *ru;",
        "    const char *en;",
        "    unsigned short ru_len;",
        "} RuEnEntry;",
        "",
    ]
    lines.extend(emit_array("RU2EN_PHRASES", phrases))
    lines.append("")
    lines.extend(emit_array("RU2EN_WORDS", words))
    lines.append("")
    lines.append("#endif /* RU2EN_TABLE_H */")
    OUT_HDR.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_HDR} ({len(phrases)} phrases, {len(words)} words)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
