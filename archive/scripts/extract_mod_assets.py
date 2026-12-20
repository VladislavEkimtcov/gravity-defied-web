"""Pull the unique images out of every mod JAR that carries a track pack, for the Cartridge Museum.

  python3 -I archive/scripts/extract_mod_assets.py SCRATCH_DIR OUT_DIR JAR_DIR [JAR_DIR...]

JAR_DIRs hold the downloaded mods (gd-club, dinedi, gamestyle), kept outside the repo in ~/Downloads.
Archives are only read, never run; .rar files are unpacked with bsdtar into SCRATCH_DIR.

A file is "custom" when its SHA-256 occurs in at most 2 of all the JARs, as in the mod inventories, so
stock images from any original build don't count.

Writes:
  OUT_DIR/<key>/<name>          the custom images of each JAR (outside the repo, like the JARs)
  archive/museum/assets.json    per track pack (levels.mrg SHA-256): the JARs that carry it and their
                                custom images (name, size, kind, hash), sounds and code. When the same
                                bytes are already committed as a dinedi.ru skin, `repo` gives that path.
"""
import collections, json, os, shutil, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inventory_mod_jars import IMG, PARTS, jars_in, sha  # noqa: E402

ARCHIVE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOUND = ('.mid', '.midi', '.wav', '.amr', '.mp3', '.mmf', '.ott')
LEVEL_NAMES = ('levels.mrg',)


def image_size(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n' and len(b) >= 24:
        return struct.unpack('>II', b[16:24])
    if b[:6] in (b'GIF87a', b'GIF89a'):
        return struct.unpack('<HH', b[6:10])
    if b[:2] == b'\xff\xd8':
        i = 2
        while i + 9 < len(b):
            if b[i] != 0xFF:
                break
            marker, length = b[i + 1], struct.unpack('>H', b[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack('>HH', b[i + 5:i + 9])
                return w, h
            i += 2 + length
    return None


def kind_of(name):
    base = os.path.basename(name).lower()
    if base in PARTS:
        return 'skin'
    for k in ('splash', 'logo', 'ico', 'raster', 'menu', 'font', 'back', 'bg'):
        if k in base:
            return {'ico': 'icon', 'raster': 'raster', 'bg': 'background', 'back': 'background'}.get(k, k)
    return 'other'


def committed_skins():
    """sha -> repo path of the images committed under archive/levels/dinedi_ru/skins."""
    out = {}
    root = os.path.join(ARCHIVE, 'levels', 'dinedi_ru', 'skins')
    for d, _, names in os.walk(root):
        for fn in names:
            if fn.lower().endswith(IMG):
                p = os.path.join(d, fn)
                with open(p, 'rb') as f:
                    out.setdefault(sha(f.read()), 'archive/' + os.path.relpath(p, ARCHIVE))
    return out


def main():
    scratch, out_dir, jar_dirs = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(scratch, exist_ok=True)
    jars = []
    for d in jar_dirs:
        site = os.path.basename(os.path.normpath(d))
        for j in jars_in(d, scratch):
            j['site'] = site
            jars.append(j)
    count = collections.Counter(h for j in jars for h in set(j['entries'].values()))
    repo = committed_skins()

    shutil.rmtree(out_dir, ignore_errors=True)
    os.makedirs(out_dir)
    index = collections.defaultdict(list)
    for j in jars:
        mrg = next((h for n, h in j['entries'].items() if os.path.basename(n).lower() in LEVEL_NAMES), None)
        if mrg is None:
            continue
        custom = [n for n, h in j['entries'].items() if count[h] <= 2 and not n.upper().startswith('META-INF/')]
        images = sorted(n for n in custom if n.lower().endswith(IMG))
        sounds = sorted(n for n in custom if n.lower().endswith(SOUND))
        classes = sum(1 for n in custom if n.endswith('.class'))
        if not (images or sounds or classes):
            continue
        key = sha(f"{j['site']}/{j['origin']}".encode())[:12]
        recs = []
        for n in images:
            b = j['images'][n]
            h = sha(b)
            name = n.replace('/', '_')
            os.makedirs(os.path.join(out_dir, key), exist_ok=True)
            with open(os.path.join(out_dir, key, name), 'wb') as f:
                f.write(b)
            wh = image_size(b)
            rec = {'name': name, 'kind': kind_of(n), 'w': wh[0] if wh else None, 'h': wh[1] if wh else None, 'bytes': len(b), 'sha256': h}
            if h in repo:
                rec['repo'] = repo[h]
            recs.append(rec)
        entry = j['origin'].split('_', 1)[0]
        index[mrg].append({
            'site': j['site'], 'entry': entry if entry.isdigit() else None, 'jar': j['origin'], 'midlet': j['midlet'], 'key': key,
            'images': recs, 'sounds': [os.path.basename(s) for s in sounds], 'classes': classes,
        })

    os.makedirs(os.path.join(ARCHIVE, 'museum'), exist_ok=True)
    with open(os.path.join(ARCHIVE, 'museum', 'assets.json'), 'w') as f:
        json.dump(dict(sorted(index.items())), f, ensure_ascii=False, indent=1)
    n_img = sum(len(m['images']) for ms in index.values() for m in ms)
    print(json.dumps({'jars': len(jars), 'packs_with_assets': len(index), 'jars_with_assets': sum(len(v) for v in index.values()),
                      'images': n_img, 'images_in_repo': sum(1 for ms in index.values() for m in ms for i in m['images'] if 'repo' in i),
                      'with_sounds': sum(1 for ms in index.values() for m in ms if m['sounds'])}, indent=1))


if __name__ == '__main__':
    main()
