#!/usr/bin/env python3
"""Extract embedded .mrg level packs and MIDlet metadata from MotoFan RAR/ZIP/JAR and XDA APK archives."""

import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def extract_motofan():
    att_dir = ROOT / "forums" / "motofan" / "attachments"
    out_dir = ROOT / "forums" / "motofan" / "extracted_mrg"
    out_dir.mkdir(parents=True, exist_ok=True)

    records = []
    seen_hashes = {}

    for arch_path in sorted(att_dir.iterdir()):
        if not arch_path.name.lower().endswith((".rar", ".zip")):
            continue
        with tempfile.TemporaryDirectory() as tmp:
            res = subprocess.run(["bsdtar", "-xf", str(arch_path), "-C", tmp], capture_output=True, text=True)
            if res.returncode != 0:
                records.append({"archive": arch_path.name, "error": res.stderr.strip()})
                continue
            for dirpath, _, filenames in os.walk(tmp):
                for fn in sorted(filenames):
                    full = Path(dirpath) / fn
                    rel = str(full.relative_to(tmp))
                    low = fn.lower()
                    if low.endswith(".mrg"):
                        data = full.read_bytes()
                        h = sha256_bytes(data)
                        out_name = f"{arch_path.stem}__{re.sub(r'[^A-Za-z0-9._-]+', '_', rel)}"
                        if not out_name.lower().endswith(".mrg"):
                            out_name += ".mrg"
                        (out_dir / out_name).write_bytes(data)
                        records.append({
                            "archive": arch_path.name,
                            "innerPath": rel,
                            "jarName": None,
                            "mrgFile": out_name,
                            "size": len(data),
                            "sha256": h,
                            "duplicateOf": seen_hashes.get(h),
                        })
                        seen_hashes.setdefault(h, out_name)
                    elif low.endswith(".jar"):
                        try:
                            with zipfile.ZipFile(full, "r") as zf:
                                manifest_text = ""
                                for zi in zf.infolist():
                                    if zi.filename.upper().endswith("MANIFEST.MF"):
                                        manifest_text = zf.read(zi.filename).decode("utf-8", errors="replace")
                                midlet_name = ""
                                m = re.search(r"MIDlet-Name:\s*(.+)", manifest_text)
                                if m:
                                    midlet_name = m.group(1).strip()
                                for zi in zf.infolist():
                                    if zi.filename.lower().endswith(".mrg"):
                                        data = zf.read(zi.filename)
                                        h = sha256_bytes(data)
                                        base = f"{arch_path.stem}__{Path(rel).stem}__{zi.filename}"
                                        out_name = re.sub(r"[^A-Za-z0-9._-]+", "_", base)
                                        if not out_name.lower().endswith(".mrg"):
                                            out_name += ".mrg"
                                        (out_dir / out_name).write_bytes(data)
                                        records.append({
                                            "archive": arch_path.name,
                                            "innerPath": rel,
                                            "jarName": fn,
                                            "midletName": midlet_name,
                                            "jarEntry": zi.filename,
                                            "mrgFile": out_name,
                                            "size": len(data),
                                            "sha256": h,
                                            "duplicateOf": seen_hashes.get(h),
                                        })
                                        seen_hashes.setdefault(h, out_name)
                        except Exception as exc:
                            records.append({
                                "archive": arch_path.name,
                                "innerPath": rel,
                                "jarName": fn,
                                "error": str(exc),
                            })

    (ROOT / "forums" / "motofan" / "extracted_mrg_manifest.json").write_text(
        json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    valid_recs = [r for r in records if "mrgFile" in r]
    print(f"MotoFan extracted MRG entries: {len(valid_recs)}, unique sha256: {len(seen_hashes)}")


def extract_xda_apk():
    apk_path = ROOT / "forums" / "xda" / "attachments" / "gd_arty_mod-apk.1027266"
    if not apk_path.exists():
        return
    out_dir = ROOT / "forums" / "xda" / "extracted_levels"
    out_dir.mkdir(parents=True, exist_ok=True)
    extracted = []
    with zipfile.ZipFile(apk_path, "r") as zf:
        for zi in zf.infolist():
            if zi.filename.startswith("assets/") or zi.filename.lower().endswith(".mrg"):
                data = zf.read(zi.filename)
                safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", zi.filename)
                (out_dir / safe_name).write_bytes(data)
                extracted.append({"apkEntry": zi.filename, "savedAs": safe_name, "size": len(data), "sha256": sha256_bytes(data)})
    (ROOT / "forums" / "xda" / "extracted_levels_manifest.json").write_text(
        json.dumps(extracted, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"XDA APK assets extracted: {len(extracted)}")


if __name__ == "__main__":
    extract_motofan()
    extract_xda_apk()
