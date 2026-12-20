"""Catalog the gd-club.at.ua download (levels/gd_club_at_ua/): keep only the track packs and tracks the archive
did not already have, and file the mods' cover screenshots under levels/covers/.

  python3 -I archive/scripts/catalog_gd_club.py SCRATCH_DIR [BINARIES_DIR]

SCRATCH_DIR is an empty directory for unpacking the .rar downloads (bsdtar). The downloads are untrusted:
nothing in them is run, only read as zip/rar members. The mod downloads are not kept in the repo (only the
editors and tools are, in files/); BINARIES_DIR is where the rest of files/ was moved to.

Writes:
  levels/gd_club_at_ua/catalog.json   one entry per new pack (as in dinedi_ru/catalog.json, plus track counts)
  levels/gd_club_at_ua/mrg/<id>.mrg   the new packs (<id>-N.mrg when one download held several)
  levels/gd_club_at_ua/packs.json     every pack found in every download, and what it matched
  levels/covers/gd_club/<id>.png      the entry screenshots
  levels/covers/covers.json           cover -> packs in that mod -> every archive copy of those packs
and adds a "covers" field to the entries of the other sources' catalogs whose pack has a cover.
"""
import hashlib, io, json, os, shutil, struct, subprocess, sys, zipfile

ARCHIVE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEVELS = os.path.join(ARCHIVE, 'levels')
GDC = os.path.join(LEVELS, 'gd_club_at_ua')
REPO = os.path.dirname(ARCHIVE)

# Packs already in the archive, by source. Repaired copies are derived, so they don't count as sources.
SOURCES = {
    'gdtr_net': os.path.join(LEVELS, 'gdtr_net', 'mrg'),
    'gdmod_ru': os.path.join(LEVELS, 'gdmod_ru', 'mrg'),
    'dinedi_ru': os.path.join(LEVELS, 'dinedi_ru', 'mrg'),
    'motofan': os.path.join(ARCHIVE, 'forums', 'motofan', 'extracted_mrg'),
    'game': os.path.join(REPO, 'src', 'assets'),
}


def sha(b):
    return hashlib.sha256(b).hexdigest()


def i32(b, p):
    return struct.unpack_from('>i', b, p)[0]


def parse_directory(b, extra_nul):
    p, leagues = 0, []
    for _ in range(3):
        n = i32(b, p)
        p += 4
        if n < 0 or n > 10000:
            raise ValueError('bad track count')
        lg = []
        for _ in range(n):
            off = i32(b, p)
            p += 4
            s = p
            while p < len(b) and p - s < 40 and b[p] != 0:
                p += 1
            if (extra_nul or p - s < 40) and p < len(b) and b[p] == 0:
                p += 1
            lg.append(off)
        leagues.append(lg)
    return leagues


def track_key(b, off):
    """Geometry of one track (flags and the points the engine keeps), independent of its name and position."""
    p = off
    c = b[p]
    p += 1
    if c == 0x32:
        p += 20
    sx, sy, fx, fy = struct.unpack_from('>iiii', b, p)
    p += 16
    n = struct.unpack_from('>h', b, p)[0]
    p += 2
    if n < 1:
        raise ValueError('no points')
    x, y = struct.unpack_from('>ii', b, p)
    p += 8
    pts = [(x, y)]
    for _ in range(1, n):
        d = struct.unpack_from('>b', b, p)[0]
        if d == -1:
            x, y = struct.unpack_from('>ii', b, p + 1)
            p += 9
        else:
            x += d
            y += struct.unpack_from('>b', b, p + 1)[0]
            p += 2
        if x > pts[-1][0]:
            pts.append((x, y))
    if len(pts) < 2:
        raise ValueError('fewer than 2 points')
    return sha(struct.pack('>iiii', sx, sy, fx, fy) + b''.join(struct.pack('>ii', *q) for q in pts))[:24]


def track_keys(b):
    """Track geometry keys of a pack, or None if its directory can't be read either way."""
    best = None
    for extra in (False, True):
        try:
            leagues = parse_directory(b, extra)
        except (ValueError, struct.error, IndexError):
            continue
        keys, bad = [], 0
        for lg in leagues:
            for off in lg:
                try:
                    keys.append(track_key(b, off))
                except (ValueError, struct.error, IndexError):
                    bad += 1
        if best is None or bad < best[1]:
            best = (keys, bad, [len(lg) for lg in leagues])
    return best


SKIP_EXT = ('.class', '.png', '.gif', '.jpg', '.mf', '.mid', '.wav', '.amr', '.mp3', '.txt', '.jad', '.jar', '.zip')


def looks_like_pack(b):
    tk = track_keys(b) if len(b) > 40 else None
    return bool(tk) and tk[1] == 0 and all(n > 0 for n in tk[2])


def mrgs_in_zip(data, path, out):
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        return
    for info in z.infolist():
        name = info.filename
        low = name.lower()
        if low.endswith('.mrg'):
            out.append((path + '!' + name, z.read(info)))
        elif low.endswith(('.jar', '.zip')):
            mrgs_in_zip(z.read(info), path + '!' + name, out)
        elif not low.endswith(SKIP_EXT) and not name.endswith('/') and looks_like_pack(z.read(info)):
            out.append((path + '!' + name, z.read(info)))  # a pack under another name, e.g. trek.mx


def mrgs_in_file(fpath, rel, scratch, out):
    low = fpath.lower()
    with open(fpath, 'rb') as f:
        data = f.read()
    if low.endswith(('.jar', '.zip')):
        mrgs_in_zip(data, rel, out)
    elif low.endswith('.rar'):
        d = os.path.join(scratch, os.path.basename(fpath))
        os.makedirs(d, exist_ok=True)
        subprocess.run(['bsdtar', '-xf', fpath, '-C', d], capture_output=True)
        for root, _, files in os.walk(d):
            for fn in sorted(files):
                full = os.path.join(root, fn)
                inner = rel + '!' + os.path.relpath(full, d)
                if fn.lower().endswith('.mrg'):
                    with open(full, 'rb') as f:
                        out.append((inner, f.read()))
                elif fn.lower().endswith(('.jar', '.zip')):
                    with open(full, 'rb') as f:
                        mrgs_in_zip(f.read(), inner, out)


def image_info(path):
    """(extension, width, height) from the file's own header; the site names JPEGs and GIFs .png too."""
    with open(path, 'rb') as f:
        b = f.read()
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return ('png',) + struct.unpack('>II', b[16:24])
    if b[:6] in (b'GIF87a', b'GIF89a'):
        return ('gif',) + struct.unpack('<HH', b[6:10])
    if b[:2] == b'\xff\xd8':
        p = 2
        while p + 9 < len(b):
            if b[p] != 0xFF:
                p += 1
                continue
            m = b[p + 1]
            if m in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                h, w = struct.unpack('>HH', b[p + 5:p + 9])
                return ('jpg', w, h)
            if m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7:
                p += 2
                continue
            p += 2 + struct.unpack('>H', b[p + 2:p + 4])[0]
        return ('jpg', None, None)
    return ('png', None, None)


# Other sources' catalogs: (catalog, json indent, entry -> its pack file relative to the repo, ...).
CATALOGS = [
    ('levels/gdtr_net/catalog.json', 2, lambda e: f"archive/levels/gdtr_net/mrg/{e['id']}.mrg"),
    ('levels/gdmod_ru/catalog.json', 2, lambda e: f"archive/levels/gdmod_ru/mrg/{e['id']}.mrg"),
    ('levels/dinedi_ru/catalog.json', 1, lambda e: f"archive/levels/dinedi_ru/{e['file']}"),
    ('forums/motofan/extracted_mrg_manifest.json', 2, lambda e: f"archive/forums/motofan/extracted_mrg/{e.get('mrgFile')}"),
]


def link_existing_catalogs(covers):
    """Gives each already-archived pack the covers of the gd-club mods that contain it (paths relative to the catalog)."""
    by_copy = {}
    for c in covers:
        for p in c['packs']:
            if any(copy.startswith('src/') for copy in p['copies']):
                continue  # the stock game levels, shipped unchanged by a mod that only changed something else
            for copy in p['copies']:
                by_copy.setdefault(copy, []).append(c['file'])
    for rel, indent, pack_of in CATALOGS:
        path = os.path.join(ARCHIVE, rel)
        cat = json.load(open(path))
        up = os.path.relpath(os.path.join(LEVELS, 'covers'), os.path.dirname(path))
        for e in cat:
            e.pop('covers', None)
            files = by_copy.get(pack_of(e))
            if files:
                e['covers'] = [f'{up}/{f}' for f in dict.fromkeys(files)]
        with open(path, 'w') as f:
            f.write(json.dumps(cat, ensure_ascii=False, indent=indent))


def locate(rel):
    here = os.path.join(GDC, rel)
    if os.path.exists(here) or len(sys.argv) < 3:
        return here
    return os.path.join(sys.argv[2], os.path.basename(rel))


def main():
    scratch = sys.argv[1]
    os.makedirs(scratch, exist_ok=True)

    # Everything already archived: pack hash -> archive paths, and track keys -> first pack holding them.
    pack_paths, known_tracks = {}, set()
    for d in SOURCES.values():
        if not os.path.isdir(d):
            continue
        for fn in sorted(os.listdir(d)):
            if not fn.lower().endswith('.mrg'):
                continue
            with open(os.path.join(d, fn), 'rb') as f:
                b = f.read()
            pack_paths.setdefault(sha(b), []).append(os.path.relpath(os.path.join(d, fn), REPO))
            tk = track_keys(b)
            if tk:
                known_tracks.update(tk[0])
    repaired = {}
    rep_log = os.path.join(LEVELS, 'repaired', 'repairs.json')
    if os.path.exists(rep_log):
        for r in json.load(open(rep_log)):
            if r.get('repaired'):
                repaired[r['sha256']] = 'archive/' + r['repaired']
    print('archive before:', len(pack_paths), 'packs,', len(known_tracks), 'distinct tracks', file=sys.stderr)

    entries = json.load(open(os.path.join(GDC, 'manifest.json')))['entries']
    packs, new_by_sha = [], {}
    for e in sorted(entries, key=lambda e: e['id']):
        found = []
        for fl in e['files']:
            if 'file' in fl:
                mrgs_in_file(locate(fl['file']), fl['file'], scratch, found)
        e['_packs'] = []
        for inner, b in found:
            h = sha(b)
            e['_packs'].append(h)
            rec = {'entry': e['id'], 'title': e['title'], 'found_in': inner, 'sha256': h, 'size': len(b)}
            tk = track_keys(b)
            if tk:
                _, bad, counts = tk
                rec['tracks'] = counts
                rec['unreadable_tracks'] = bad
            if h in pack_paths:
                rec['status'] = 'already archived'
                rec['copies'] = pack_paths[h]
            elif h in new_by_sha:
                rec['status'] = 'duplicate of another gd-club download'
                rec['copies'] = [new_by_sha[h]['file']]
                new_by_sha[h]['found_in'].append(inner)
            else:
                new_keys = [k for k in dict.fromkeys(tk[0])] if tk else None
                fresh = [k for k in new_keys if k not in known_tracks] if new_keys is not None else None
                if fresh is not None and not fresh:
                    rec['status'] = 'new file, no new tracks'
                else:
                    rec['status'] = 'new'
                    if fresh is not None:
                        rec['new_tracks'] = len(fresh)
                        known_tracks.update(fresh)
                    n = sum(1 for x in new_by_sha.values() if x['entry'] == e['id'])
                    name = f"mrg/{e['id']}.mrg" if n == 0 else f"mrg/{e['id']}-{n + 1}.mrg"
                    new_by_sha[h] = {'entry': e['id'], 'file': name, 'bytes': b, 'found_in': [inner], 'rec': rec}
                    rec['copies'] = ['archive/levels/gd_club_at_ua/' + name]
            packs.append(rec)

    # Write the new packs and their catalog.
    mrg_dir = os.path.join(GDC, 'mrg')
    shutil.rmtree(mrg_dir, ignore_errors=True)
    os.makedirs(mrg_dir)
    by_id = {e['id']: e for e in entries}
    catalog = []
    for h, x in new_by_sha.items():
        with open(os.path.join(GDC, x['file']), 'wb') as f:
            f.write(x['bytes'])
        e = by_id[x['entry']]
        catalog.append({
            'file': x['file'], 'sha256': h, 'size': len(x['bytes']), 'source': 'gd-club.at.ua',
            'title': e['title'], 'author': e.get('author'), 'levels': e.get('levels'),
            'tracks': x['rec'].get('tracks'), 'new_tracks': x['rec'].get('new_tracks'),
            'page': e['pdaUrl'].replace('/pda/', '/'), 'found_in': x['found_in'],
            'cover': '../covers/gd_club/%d.%s' % (e['id'], image_info(locate(e['screenshot']['file']))[0]) if 'file' in (e.get('screenshot') or {}) else None,
        })
    catalog.sort(key=lambda c: (int(c['file'].split('/')[1].split('.')[0].split('-')[0]), c['file']))
    json.dump(catalog, open(os.path.join(GDC, 'catalog.json'), 'w'), ensure_ascii=False, indent=1)
    json.dump(packs, open(os.path.join(GDC, 'packs.json'), 'w'), ensure_ascii=False, indent=1)

    # Covers: every entry screenshot, linked to every archive copy of the packs in that mod.
    cov_dir = os.path.join(LEVELS, 'covers', 'gd_club')
    shutil.rmtree(cov_dir, ignore_errors=True)
    os.makedirs(cov_dir)
    covers = []
    for e in sorted(entries, key=lambda e: e['id']):
        s = e.get('screenshot') or {}
        if 'file' not in s:
            continue
        ext, width, height = image_info(locate(s['file']))
        dst = f"gd_club/{e['id']}.{ext}"
        shutil.copyfile(locate(s['file']), os.path.join(LEVELS, 'covers', dst))
        pk = []
        for h in dict.fromkeys(e['_packs']):
            copies = list(pack_paths.get(h, []))
            if h in new_by_sha:
                copies.append('archive/levels/gd_club_at_ua/' + new_by_sha[h]['file'])
            if h in repaired:
                copies.append(repaired[h])
            pk.append({'sha256': h, 'copies': copies})
        covers.append({'file': dst, 'sha256': s['sha256'], 'width': width, 'height': height,
                       'source': 'gd-club.at.ua', 'entry': e['id'], 'title': e['title'], 'author': e.get('author'),
                       'url': s['url'], 'page': e['pdaUrl'].replace('/pda/', '/'), 'packs': pk})
    json.dump(covers, open(os.path.join(LEVELS, 'covers', 'covers.json'), 'w'), ensure_ascii=False, indent=1)

    link_existing_catalogs(covers)

    from collections import Counter
    print(json.dumps({
        'packs_found': len(packs), 'status': Counter(p['status'] for p in packs),
        'new_packs': len(catalog), 'new_tracks': sum(c['new_tracks'] or 0 for c in catalog),
        'entries_without_packs': sum(1 for e in entries if not e['_packs']),
        'covers': len(covers), 'covers_for_packs': sum(1 for c in covers if c['packs']),
        'covers_for_existing_packs': sum(1 for c in covers if any(len(p['copies']) and not p['copies'][0].startswith('archive/levels/gd_club') for p in c['packs'])),
    }, indent=1))


if __name__ == '__main__':
    main()
