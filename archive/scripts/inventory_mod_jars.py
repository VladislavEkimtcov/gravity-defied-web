"""Inventory the gd-club.at.ua mod JARs: custom code and images, and which of them are new to the archive.

  python3 -I archive/scripts/inventory_mod_jars.py SCRATCH_DIR SKINS_OUT GDCLUB_DIR DINEDI_DIR [MORE_JAR_DIRS...]

GDCLUB_DIR holds the gd-club downloads (kept outside the repo, in ~/Downloads); DINEDI_DIR and the rest hold the
dinedi.ru/gamestyle JARs that levels/dinedi_ru/mods.json was made from. Archives are only read, never run;
.rar files are unpacked with bsdtar into SCRATCH_DIR.

A file in a JAR is "custom" when its SHA-256 occurs in at most 2 of all the JARs (gd-club and dinedi together),
as in dinedi_ru/mods.json, so stock files from any original build don't count. It is "novel" when it is custom
and no dinedi JAR, dinedi skin or gdmod.ru skin has the same bytes.

Writes:
  levels/gd_club_at_ua/mods.json      one entry per JAR
  levels/gd_club_at_ua/skins.json     the novel bike/rider image sets
  SKINS_OUT/<id>/                     their images, under the game's own file names. Kept outside the repo
                                      until some are chosen for the game.
"""
import collections, hashlib, io, json, os, shutil, subprocess, sys, zipfile

ARCHIVE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEVELS = os.path.join(ARCHIVE, 'levels')
GDC = os.path.join(LEVELS, 'gd_club_at_ua')
IMG = ('.png', '.gif', '.jpg', '.jpeg')
PARTS = {'helmet.png', 'engine.png', 'bluearm.png', 'bluebody.png', 'fender.png', 'blueleg.png', 'wheel.png', 'sprites.png'}


def sha(b):
    return hashlib.sha256(b).hexdigest()


def is_jar(z):
    names = z.namelist()
    return any(n.upper() == 'META-INF/MANIFEST.MF' for n in names) and any(n.endswith('.class') for n in names)


def jar_info(z, origin):
    entries, files, midlet = {}, {}, None
    for info in z.infolist():
        n = info.filename
        if n.endswith('/'):
            continue
        try:
            b = z.read(info)
        except Exception:  # damaged member
            continue
        entries[n] = sha(b)
        if n.lower().endswith(IMG):
            files[n] = b
        if n.upper() == 'META-INF/MANIFEST.MF':
            for line in b.decode('utf-8', 'replace').splitlines():
                if line.startswith(('MIDlet-Name:', 'MIDlet-1:')):
                    midlet = midlet or line.split(':', 1)[1].strip().split(',')[0]
    return {'origin': origin, 'midlet': midlet, 'entries': entries, 'images': files}


def walk(data, origin, scratch, out, depth=0):
    if data[:2] == b'PK':
        try:
            z = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile:
            return
        if is_jar(z):
            out.append(jar_info(z, origin))
            return
        for info in z.infolist():
            if info.filename.lower().endswith(('.jar', '.zip', '.rar')) and depth < 3:
                walk(z.read(info), f'{origin}!{info.filename}', scratch, out, depth + 1)
    elif data[:4] == b'Rar!' and depth < 3:
        d = os.path.join(scratch, sha(data)[:16])
        if not os.path.isdir(d):
            os.makedirs(d)
            src = os.path.join(d, '..', sha(data)[:16] + '.rar')
            with open(src, 'wb') as f:
                f.write(data)
            subprocess.run(['bsdtar', '-xf', src, '-C', d], capture_output=True)
        for root, _, names in os.walk(d):
            for fn in sorted(names):
                if fn.lower().endswith(('.jar', '.zip', '.rar')):
                    p = os.path.join(root, fn)
                    with open(p, 'rb') as f:
                        walk(f.read(), f'{origin}!{os.path.relpath(p, d)}', scratch, out, depth + 1)


def jars_in(directory, scratch):
    out = []
    for fn in sorted(os.listdir(directory)):
        if fn.lower().endswith(('.jar', '.zip', '.rar')):
            with open(os.path.join(directory, fn), 'rb') as f:
                walk(f.read(), fn, scratch, out)
    return out


def known_skin_hashes():
    """Bytes already archived as skins: dinedi_ru/skins/* and the images inside gdmod_ru/skins/*.zip."""
    known = set()
    for root, _, names in os.walk(os.path.join(LEVELS, 'dinedi_ru', 'skins')):
        for fn in names:
            if fn.lower().endswith(IMG):
                with open(os.path.join(root, fn), 'rb') as f:
                    known.add(sha(f.read()))
    gm = os.path.join(LEVELS, 'gdmod_ru', 'skins')
    for fn in os.listdir(gm):
        try:
            z = zipfile.ZipFile(os.path.join(gm, fn))
        except (zipfile.BadZipFile, IsADirectoryError):
            continue
        for info in z.infolist():
            if info.filename.lower().endswith(IMG):
                known.add(sha(z.read(info)))
    return known


def main():
    scratch, skin_dir, gdc_dir, others = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
    os.makedirs(scratch, exist_ok=True)
    gdc = jars_in(gdc_dir, scratch)
    other = [j for d in others for j in jars_in(d, scratch)]
    print('gd-club JARs', len(gdc), 'dinedi JARs', len(other), file=sys.stderr)

    count = collections.Counter(h for j in gdc + other for h in set(j['entries'].values()))
    in_other = {h for j in other for h in j['entries'].values()} | known_skin_hashes()

    entries = {e['id']: e for e in json.load(open(os.path.join(GDC, 'manifest.json')))['entries']}
    mods, skins, seen_sets = [], [], set()
    shutil.rmtree(skin_dir, ignore_errors=True)
    os.makedirs(skin_dir)
    for j in gdc:
        eid = int(j['origin'].split('_', 1)[0])
        e = entries.get(eid, {})
        custom = sorted(n for n, h in j['entries'].items() if count[h] <= 2 and not n.upper().startswith('META-INF/'))
        novel = [n for n in custom if j['entries'][n] not in in_other]
        kind = lambda names, pred: [n for n in names if pred(n.lower())]
        is_img = lambda n: n.endswith(IMG)
        is_cls = lambda n: n.endswith('.class')
        is_lvl = lambda n: n.endswith('.mrg') or n.endswith('.mrg.old') or n.endswith('.mx')
        is_other = lambda n: not (is_img(n) or is_cls(n) or is_lvl(n))
        rec = {
            'entry': eid, 'title': e.get('title'), 'author': e.get('author'), 'page': (e.get('pdaUrl') or '').replace('/pda/', '/'),
            'jar': j['origin'], 'midlet': j['midlet'], 'n_entries': len(j['entries']),
            'custom_images': kind(custom, is_img), 'custom_classes': kind(custom, is_cls), 'custom_other': kind(custom, is_other),
            'novel_images': kind(novel, is_img), 'novel_classes': kind(novel, is_cls), 'novel_other': kind(novel, is_other),
        }
        mods.append(rec)
        parts = sorted(n for n in rec['novel_images'] if os.path.basename(n).lower() in PARTS)
        key = tuple(j['entries'][n] for n in parts)
        if not parts or key in seen_sets:
            continue
        seen_sets.add(key)
        sid = str(eid) if not os.path.exists(os.path.join(skin_dir, str(eid))) else f'{eid}-{sum(1 for s in skins if s["id"].split("-")[0] == str(eid)) + 1}'
        os.makedirs(os.path.join(skin_dir, sid))
        for n in parts:
            with open(os.path.join(skin_dir, sid, os.path.basename(n).lower()), 'wb') as f:
                f.write(j['images'][n])
        skins.append({'id': sid, 'entry': eid, 'title': e.get('title'), 'author': e.get('author'), 'page': rec['page'],
                      'midlet': j['midlet'], 'custom_parts': [os.path.basename(n).lower() for n in parts], 'jar': j['origin']})

    json.dump(mods, open(os.path.join(GDC, 'mods.json'), 'w'), ensure_ascii=False, indent=1)
    json.dump(skins, open(os.path.join(GDC, 'skins.json'), 'w'), ensure_ascii=False, indent=1)
    print(json.dumps({
        'jars': len(mods),
        'with_custom_images': sum(1 for m in mods if m['custom_images']),
        'with_novel_images': sum(1 for m in mods if m['novel_images']),
        'with_custom_classes': sum(1 for m in mods if m['custom_classes']),
        'with_novel_classes': sum(1 for m in mods if m['novel_classes']),
        'with_5plus_novel_classes': sum(1 for m in mods if len(m['novel_classes']) >= 5),
        'novel_skin_sets': len(skins),
    }, indent=1))


if __name__ == '__main__':
    main()
