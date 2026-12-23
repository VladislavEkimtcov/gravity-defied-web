"""Bring the mods' own art, sound and tracks out of their JARs and into the archive, for the Cartridge Museum.

  python3 -I archive/scripts/extract_mod_assets.py SCRATCH_DIR JAR_DIR [JAR_DIR...]

JAR_DIRs hold the downloaded mods (gd_club, dinedi, gamestyle), which stay outside the repo. Archives are only
read, never run; .rar files are unpacked with bsdtar into SCRATCH_DIR.

Writes:
  archive/museum/files/<aa>/<sha12>.<ext>   every distinct image and sound found in any JAR, byte for byte, named
                                            by its SHA-256 (the first 12 digits; <aa> is the first 2)
  archive/museum/mods.json                  one entry per JAR: who made it, the packs it carries, and per folder its
                                            images, sounds, bikes and changed code
  archive/levels/mod_jars/mrg/*.mrg         packs found in the JARs that no catalog had (with catalog.json)

How files are told apart:
  * `jars` on an image or sound is how many of the 850 JARs hold the same bytes. 1 or 2 means unique.
  * `stock` marks the files of the original game (src/assets).
  * A bike is a full set of parts: the wheels, engine and fender, the rider's arm, body and leg, and the helmet.
    Parts a mod left alone come from the original game. Some mods hold several, numbered (engine1.png, engine2.png…).
"""
import collections, hashlib, json, os, re, shutil, struct, sys, zipfile

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import inventory_mod_jars as inv  # noqa: E402

ARCHIVE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(ARCHIVE)
FILES = os.path.join(ARCHIVE, 'museum', 'files')
NEW_PACKS = os.path.join(ARCHIVE, 'levels', 'mod_jars')
sha = inv.sha

BIKE_PART = re.compile(r'^(?:(blue|red)?(arm|body|leg)|(engine|fender|helmet|sprites|wheels?))(\d?)\.png$')
# What each sound was for. The snd names are read off the bytecode of Reprise and its descendants:
# snd.mid restarts for as long as the menu is open, the others play once.
SOUND_ROLE = {'snd': 'menu', 'snd1': 'crash', 'snd2': 'wheelie', 'snd3': 'finish', 'intro': 'intro', 'tunemenu': 'menu', 'musik': 'menu', 'music': 'menu'}
# Images stored under another name (1.dll, 5.M4P): the game's sheet sizes tell the bike parts apart.
SHEET = {(48, 24): 'bluearm', (60, 30): 'bluebody', (72, 36): 'blueleg', (120, 120): 'engine', (108, 108): 'fender', (48, 48): 'helmet', (49, 40): 'sprites'}
# Looked at and left out of the repo and the museum, which are public: nudes, and photos that show or name private
# people (some of them children). The first 8 digits of the SHA-256. The JARs still hold them.
WITHHELD = {
    **dict.fromkeys(['0a72822c', '5c16749c', '2162bb03', '224d49c2', 'fb9194b7', '6f8d3579'], 'nude'),
    **dict.fromkeys(['59dca8d3', 'f1ab2b01', 'f1d64299', '7ef71025', 'b790735f', 'bc10815b', '4cc63e9a', '497c3e6a'], 'private person'),
}
# Published only as a copy with black bars over it: archive/museum/barred/<the same 8 digits>.png, made by hand.
BARRED = {'1501fbe5': 'nude'}
CONTACT = [
    (re.compile(r'[\w.!+-]+\s?@\s?[\w-]+(?:\.[\w-]+)+(?:\s?-ra)?'), '[email]'),
    (re.compile(r'(?i)[\w.!+-]{2,}\s?@\s?(?:gmail|hotmail|freemail|citromail|yandex|rambler|yahoo|vipmail)(?![\w.])(?:\s?-ra\b)?'), '[email]'),
    (re.compile(r'\b[ZRUEB]\d{12}\b'), '[wallet]'),
    (re.compile(r'(?i)(icq|асько?а?|msn|skype)(\s*[:#№-]?\s*)[\d-]{5,}'), r'\1\2[number]'),
    (re.compile(r'\+?\d[\d\s()-]{8,}\d'), '[phone]'),
]


def image_info(b):
    """(extension, width, height), or None when the bytes are no readable image."""
    if b[:8] == b'\x89PNG\r\n\x1a\n' and len(b) >= 24:
        return ('png', *struct.unpack('>II', b[16:24]))
    if b[:6] in (b'GIF87a', b'GIF89a'):
        return ('gif', *struct.unpack('<HH', b[6:10]))
    if b[:2] == b'BM' and len(b) >= 26:
        return ('bmp', *map(abs, struct.unpack('<ii', b[18:26])))
    if b[:2] == b'\xff\xd8':
        i = 2
        while i + 9 < len(b) and b[i] == 0xFF:
            marker, length = b[i + 1], struct.unpack('>H', b[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack('>HH', b[i + 5:i + 9])
                return 'jpg', w, h
            i += 2 + length
    return None


def kind_of(name):
    base = os.path.basename(name).lower()
    if BIKE_PART.match(base):
        return 'skin'
    for key, kind in (('splash', 'splash'), ('logo', 'logo'), ('gamename', 'logo'), ('ico', 'icon'), ('raster', 'raster'), ('raste.', 'raster'),
                      ('menu', 'menu'), ('font', 'font'), ('proportional', 'font'), ('back', 'background'), ('bg', 'background'), ('fon', 'background')):
        if key in base:
            return kind
    return 'other'


def bikes_of(images):
    """The bikes in one folder's images ({basename: sha}): [{parts, variant}], variant '' for the game's own names."""
    named = collections.defaultdict(dict)
    for n, h in images.items():
        m = BIKE_PART.match(n)
        if not m:
            continue
        colour, limb, machine, num = m.groups()
        part = limb or ('wheels' if machine and machine.startswith('wheel') else machine)
        named[(num, colour or '')].setdefault(part, h)
    base = {**named.get(('', ''), {}), **named.get(('', 'blue'), {})}
    out = [{'variant': '', 'parts': base}] if base else []
    nums = sorted({num for num, _ in named})
    for num in nums:
        for colour in ('', 'blue', 'red'):
            own = named.get((num, colour), {})
            if (num, colour) in (('', ''), ('', 'blue')) or not own or (num == '' and colour == ''):
                continue
            shared = {**base, **named.get((num, ''), {})}
            out.append({'variant': f'{num}{"" if colour == "" else " " + colour}'.strip(), 'parts': {**shared, **own}})
    seen, uniq = set(), []
    for b in out:
        key = tuple(sorted(b['parts'].items()))
        if key not in seen:
            seen.add(key)
            uniq.append(b)
    return uniq


def is_pack(name, b):
    """A track pack, whatever it is called: some mods hid theirs as levels.YPOBHU ("уровни"), 1.torrent or 0.M4P."""
    if re.search(r'\.mrg(\.old)?$', name, re.I):
        return True
    if len(b) < 60 or name.lower().endswith(('.class', '.mid', *inv.IMG)):
        return False
    p, first = 0, None
    for _ in range(3):
        if p + 4 > len(b):
            return False
        n = struct.unpack('>i', b[p:p + 4])[0]
        p += 4
        if not 0 <= n <= 10000:
            return False
        for _ in range(n):
            if p + 5 > len(b):
                return False
            off = struct.unpack('>i', b[p:p + 4])[0]
            first = off if first is None else first
            end = b.find(b'\0', p + 4, p + 44)
            p = p + 44 if end < 0 else end + 1
    return first is not None and p <= first < len(b) and b[first] in (0x33, 0x32)


def redact(text):
    for rx, to in CONTACT:
        text = rx.sub(to, text)
    return text


def manifest_of(b):
    out = {}
    try:
        text = b.decode('utf-8')
    except UnicodeDecodeError:
        text = b.decode('cp1251', 'replace')  # manifests should be UTF-8; Russian builders wrote Windows-1251
    for line in re.sub(r'\r?\n ', '', text).splitlines():
        k, _, v = line.partition(':')
        if k in ('MIDlet-Name', 'MIDlet-Vendor', 'MIDlet-Version', 'MIDlet-Description') and v.strip() and k not in out:
            out[k] = v.strip()
    return out


_jar_info = inv.jar_info


def with_bytes(z, origin):
    j = _jar_info(z, origin)
    j['bytes'] = {}
    for i in z.infolist():
        if not i.filename.endswith('/'):
            try:
                j['bytes'][i.filename] = z.read(i)
            except Exception:  # damaged member
                pass
    return j


def archived_packs():
    known = set()
    for root, _, names in os.walk(os.path.join(ARCHIVE, 'levels')):
        if root.startswith(NEW_PACKS) or '/repaired' in root:
            continue
        for fn in names:
            if fn.lower().endswith('.mrg'):
                with open(os.path.join(root, fn), 'rb') as f:
                    known.add(sha(f.read()))
    return known


def main():
    scratch, jar_dirs = sys.argv[1], sys.argv[2:]
    os.makedirs(scratch, exist_ok=True)
    inv.jar_info = with_bytes
    jars = []
    for d in jar_dirs:
        for j in inv.jars_in(d, scratch):
            j['site'] = os.path.basename(os.path.normpath(d))
            jars.append(j)
    count = collections.Counter(h for j in jars for h in set(j['entries'].values()))
    src = os.path.join(REPO, 'src', 'assets')
    stock = set()
    for fn in os.listdir(src):
        if fn.endswith('.png'):
            with open(os.path.join(src, fn), 'rb') as f:
                stock.add(sha(f.read()))
    known = archived_packs()

    shutil.rmtree(FILES, ignore_errors=True)
    shutil.rmtree(NEW_PACKS, ignore_errors=True)
    os.makedirs(os.path.join(NEW_PACKS, 'mrg'))
    written, sizes = {}, {}

    def store(b, ext):
        h = sha(b)
        if h not in written:
            rel = f'{h[:2]}/{h[:12]}.{ext}'
            assert rel not in written.values(), rel
            p = os.path.join(FILES, rel)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, 'wb') as f:
                f.write(b)
            written[h], sizes[h] = rel, len(b)
        return written[h]

    mods, new_packs, skipped = [], {}, []
    for j in jars:
        names = [n for n in j['bytes'] if not n.upper().startswith('META-INF/')]
        packs = [n for n in names if is_pack(n, j['bytes'][n])]
        is_gd = bool(packs) or any(os.path.basename(n).lower() == 'fender.png' for n in names) or 'grav' in (j['midlet'] or '').lower() or 'грав' in (j['midlet'] or '').lower()
        if not is_gd:  # another game, or a tool's library
            skipped.append(j['origin'])
            continue
        man = manifest_of(next((b for n, b in j['bytes'].items() if n.upper() == 'META-INF/MANIFEST.MF'), b''))
        entry = j['origin'].split('_', 1)[0]
        mod = {
            'key': sha(f"{j['site']}/{j['origin']}".encode())[:12], 'site': j['site'], 'entry': entry if entry.isdigit() else None, 'jar': j['origin'],
            'midlet': man.get('MIDlet-Name') or j['midlet'], 'vendor': redact(man.get('MIDlet-Vendor', '')) or None,
            'version': man.get('MIDlet-Version'), 'about': redact(man.get('MIDlet-Description', '')) or None, 'groups': [],
        }
        pack_dirs = {os.path.dirname(n) for n in packs if not n.lower().endswith('.old')}
        groups = collections.defaultdict(lambda: {'packs': [], 'images': [], 'sounds': []})
        for n in names:
            d = os.path.dirname(n)
            # A folder with its own pack is a mod of its own (megapacks); everything else belongs to the whole JAR.
            g = groups[d if len(pack_dirs) > 1 and d in pack_dirs else '']
            b, h, low = j['bytes'][n], j['entries'][n], n.lower()
            if n in packs:
                g['packs'].append({'name': n, 'sha256': h, 'old': low.endswith('.old')})
                if h not in known:
                    new_packs.setdefault(h, {'bytes': b, 'name': n, 'jars': []})['jars'].append(mod)
            elif b and (low.endswith(inv.IMG) or (not low.endswith('.class') and image_info(b))):
                info = image_info(b)
                part = None if low.endswith(inv.IMG) else SHEET.get(info[1:])
                if info is None:
                    skipped.append(f"{j['origin']}!{n}: not a readable image")
                why = WITHHELD.get(h[:8])
                bars = BARRED.get(h[:8])
                if bars:
                    with open(os.path.join(ARCHIVE, 'museum', 'barred', f'{h[:8]}.png'), 'rb') as f:
                        b = f.read()
                rel = None if why else store(b, 'png' if bars else info[0] if info else 'bin')
                g['images'].append({'name': n, **({'withheld': why} if why else {}), **({'barred': bars} if bars else {}), 'kind': 'skin' if part else kind_of(n), **({'part': f'{part}.png'} if part else {}), 'w': info and info[1], 'h': info and info[2], 'file': rel, 'jars': count[h], **({'stock': True} if h in stock else {})})
            elif b[:4] == b'MThd':
                role = SOUND_ROLE.get(os.path.splitext(os.path.basename(low))[0])
                g['sounds'].append({'name': n, 'role': role, 'file': store(b, 'mid'), 'jars': count[h]})
        for d, g in sorted(groups.items()):
            imgs = {i.get('part') or os.path.basename(i['name']).lower(): i for i in g['images'] if i['w'] and i['w'] >= 12}
            g['bikes'] = [{'variant': b['variant'], 'parts': b['parts']} for b in bikes_of({n: i['file'] for n, i in imgs.items()})]
            stock_files = {i['file'] for i in imgs.values() if i.get('stock')}
            g['bikes'] = [b for b in g['bikes'] if any(f not in stock_files for f in b['parts'].values())]
            g['images'].sort(key=lambda i: i['name'])
            g['sounds'].sort(key=lambda s: s['name'])
            if g['packs'] or g['images'] or g['sounds']:
                mod['groups'].append({'dir': d, **g})
        mod['code'] = sum(1 for n in names if n.endswith('.class') and count[j['entries'][n]] <= 2)
        readmes = [n for n in names if re.search(r'(^|/)readme[^/]*$', n, re.I)]
        if readmes:
            b = j['bytes'][readmes[0]]
            text = b.decode('cp1251', 'replace')
            if len(re.findall(r'[A-Za-z][а-яё]|[а-яё][A-Za-z]', text)) > 4:  # Central European, read with the wrong code page
                text = b.decode('cp1250', 'replace')
            mod['readme'] = redact(re.sub(r'\n{3,}', '\n\n', text.replace('\r\n', '\n')).strip())[:1200]
        mods.append(mod)

    catalog = []
    for h, p in sorted(new_packs.items(), key=lambda kv: kv[1]['jars'][0]['jar']):
        first = p['jars'][0]
        base = os.path.basename(p['name'])
        fn = f"{first['site']}_{first['entry']}_{h[:8]}.mrg"
        with open(os.path.join(NEW_PACKS, 'mrg', fn), 'wb') as f:
            f.write(p['bytes'])
        catalog.append({'file': fn, 'sha256': h, 'name': p['name'], 'disguised': not re.search(r'\.mrg(\.old)?$', base, re.I), 'old': p['name'].lower().endswith('.old'), 'midlet': first['midlet'],
                        'jars': [{'site': m['site'], 'entry': m['entry'], 'jar': m['jar'], 'key': m['key']} for m in p['jars']]})
    with open(os.path.join(NEW_PACKS, 'catalog.json'), 'w', encoding='utf-8') as f:
        json.dump(catalog, f, ensure_ascii=False, indent=1)
    with open(os.path.join(ARCHIVE, 'museum', 'mods.json'), 'w', encoding='utf-8') as f:
        f.write('[\n' + ',\n'.join(json.dumps(m, ensure_ascii=False) for m in mods) + '\n]\n')

    bikes = {tuple(sorted(b['parts'].items())) for m in mods for g in m['groups'] for b in g['bikes']}
    print(json.dumps({
        'jars': len(jars), 'mods': len(mods), 'files': len(written), 'MB': round(sum(sizes.values()) / 1e6, 1),
        'sounds': sum(1 for r in written.values() if r.endswith('.mid')), 'distinct_bikes': len(bikes),
        'mods_with_bike': sum(1 for m in mods if any(g['bikes'] for g in m['groups'])), 'mods_with_sound': sum(1 for m in mods if any(g['sounds'] for g in m['groups'])),
        'new_packs': len(catalog), 'readmes': sum(1 for m in mods if 'readme' in m),
    }, indent=1))
    print('skipped:', *skipped, sep='\n  ')


if __name__ == '__main__':
    main()
