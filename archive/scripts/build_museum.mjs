// Builds the Cartridge Museum: one exhibit per distinct track pack in the archive, with its names,
// authors, dates, art, bikes, sounds, geometry facts and the forum posts written about it at the time.
//
//   npm run museum        (node archive/scripts/build_museum.mjs)
//
// Reads the archive (catalogs, verification report, repairs, covers, mods.json from extract_mod_assets.py) and
// the forum transcripts of the gravity-defied-forums repo, next to this one or in GD_FORUMS. Without that repo
// the quotes and dates already in the museum are kept.
//
// Writes:
//   public/museum/catalog.json    exhibits and halls, loaded by the museum in the game
//   public/museum/reviews.json    contemporary posts per exhibit, loaded when an exhibit opens
//   public/museum/assets.json     per exhibit, the mods that carried it: images, bikes, sounds, readme, code
//   public/museum/fixes.json      per exhibit, the tracks its restored copy mends
//   public/museum/names.json      track names, mod metadata/readme and contemporary posts, for search
//   archive/levels/motofan/posts.json   who posted each motofan attachment, and when
//   archive/museum/dossiers.jsonl one line per exhibit with everything a curator needs to write a
//                                 note (not committed: rebuild it with this script)
// Curator's notes come from archive/museum/reflections.json and are merged into the catalog.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENGINE_SCALE, engineFlags, parsePack } from '../../src/editor/mrg.ts'
import { nameDecoder } from '../../src/museum/trackNames.ts'
import { redact, redactNames } from './redact.mjs'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const A = (...p) => path.join(REPO, 'archive', ...p)
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'))
const FORUMS = process.env.GD_FORUMS ?? path.resolve(REPO, '../gravity-defied-forums')
const haveForums = fs.existsSync(path.join(FORUMS, 'forums'))
const F = (...p) => path.join(FORUMS, 'forums', ...p)
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex')

const SOURCE_DIRS = {
  gdtr_net: 'archive/levels/gdtr_net/mrg',
  gdmod_ru: 'archive/levels/gdmod_ru/mrg',
  motofan: 'archive/levels/motofan/mrg',
  dinedi_ru: 'archive/levels/dinedi_ru/mrg',
  gd_club_at_ua: 'archive/levels/gd_club_at_ua/mrg',
  mod_jars: 'archive/levels/mod_jars/mrg',
  repaired: 'archive/levels/repaired',
}
const SITE = {
  codebrew: 'Codebrew Software',
  port: 'This port',
  gdtr_net: 'gdtr.net',
  gdmod_ru: 'gdmod.ru',
  motofan: 'forum.motofan.ru',
  dinedi_ru: 'dinedi.ru',
  gd_club_at_ua: 'gd-club.at.ua',
  gamestyle: 'gamestyle',
}
/** The download folders of extract_mod_assets.py, by site. */
const JAR_SITE = { gd_club: 'gd_club_at_ua', dinedi: 'dinedi_ru', gamestyle: 'gamestyle' }

// ---------------------------------------------------------------------------------------------
// Packs: every distinct original file, with a playable path (the original, or its repaired copy).

const report = readJson(A('levels/mrg_verification_report.json')).records
const repairs = readJson(A('levels/repaired/repairs.json')).filter(r => r.repaired)
const repairedBySha = new Map(repairs.map(r => [r.sha256, `archive/${r.repaired}`]))
const validRepaired = new Set(report.filter(r => r.source === 'repaired' && r.valid).map(r => `archive/levels/repaired/${r.file}`))

/** @type {Map<string, any>} */
const packs = new Map()
function packFor(sha) {
  let p = packs.get(sha)
  if (!p) {
    p = { sha, copies: [], valid: false, names: [], dates: [], covers: new Set(), blurbs: [], releasePosts: [], releaseDates: [], sources: new Set() }
    packs.set(sha, p)
  }
  return p
}
const jarPacks = new Map(readJson(A('levels/mod_jars/catalog.json')).map(e => [e.sha256, e]))
for (const r of report) {
  if (r.source === 'repaired') continue
  const p = packFor(r.sha256)
  p.copies.push(`${SOURCE_DIRS[r.source]}/${r.file}`)
  if (r.source === 'mod_jars') for (const j of jarPacks.get(r.sha256).jars) p.sources.add(JAR_SITE[j.site])
  else p.sources.add(r.source)
  p.valid ||= r.valid
}

// The two careers that ship with the game.
const STOCK = [
  { id: 'original', file: 'src/assets/levels.mrg', title: 'Gravity Defied', author: 'Codebrew Software', year: 2004, site: 'codebrew' },
  { id: 'alt100', file: 'src/assets/alt-career.mrg', title: '100% Pro Career', author: null, year: 2026, site: 'port' },
]
for (const s of STOCK) {
  const sha = sha256(fs.readFileSync(path.join(REPO, s.file)))
  const p = packFor(sha)
  p.stock = s
  p.valid = true
  p.copies.unshift(s.file)
  p.sources.add(s.site)
}

// ---------------------------------------------------------------------------------------------
// Names, authors, dates and pages from each site's catalog.

const decodeEntities = s => (s ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(Number(n)))
const cleanTitle = t => redact(decodeEntities(t)).replace(/\.(jar|mrg|rar|zip)$/i, '').replace(/\s+/g, ' ').trim()
const addName = (sha, n) => packs.has(sha) && packs.get(sha).names.push(n)
const fileSha = new Map(report.filter(r => r.source !== 'repaired').map(r => [`${r.source}/${r.file}`, r.sha256]))

const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 }
function parseDate(text) {
  if (!text) return null
  let m = /^(\w+) (\d{1,2}), (\d{4})$/.exec(text.trim())
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, '0')}-${m[2].padStart(2, '0')}`
  m = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(text)
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  const RU = { янв: 1, фев: 2, мар: 3, апр: 4, мая: 5, май: 5, июн: 6, июл: 7, авг: 8, сен: 9, окт: 10, ноя: 11, дек: 12 }
  m = /(\d{1,2}) ([а-я]{3})[а-я]* (\d{4})/i.exec(text)
  if (m && RU[m[2].toLowerCase()]) return `${m[3]}-${String(RU[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return null
}

for (const e of readJson(A('levels/gdtr_net/catalog.json'))) {
  const sha = fileSha.get(`gdtr_net/${e.id}.mrg`)
  if (!sha) continue
  addName(sha, { site: 'gdtr_net', title: e.name, author: e.author, date: parseDate(e.addedDate), page: e.url })
}
for (const e of readJson(A('levels/gdmod_ru/catalog.json'))) {
  const sha = fileSha.get(`gdmod_ru/${e.id}.mrg`)
  if (!sha) continue
  addName(sha, { site: 'gdmod_ru', title: e.name, author: e.author?.replace(/^by\s+/i, '') || null, date: null, page: `https://gdmod.ru/tracks/id/${e.id}` })
}
const countBy = (xs, key) => xs.reduce((m, x) => m.set(key(x), new Set([...(m.get(key(x)) ?? []), x.levels_sha256 ?? x.sha256])), new Map())
const jarTitle = jar => cleanTitle(jar.split('!').pop().split('/').pop().replace(/_/g, ' ').replace(/^\d+\s+/, ''))
const dinediMods = readJson(A('levels/dinedi_ru/mods.json')).filter(e => e.levels_sha256)
const dinediPacksPerPage = countBy(dinediMods, e => e.page)
for (const e of dinediMods) {
  const collection = dinediPacksPerPage.get(e.page).size > 1
  addName(e.levels_sha256, collection
    ? { site: 'dinedi_ru', title: e.midlet || jarTitle(e.jar), author: null, date: parseDate(e.date), page: e.page, collection: e.title, compiler: e.author }
    : { site: 'dinedi_ru', title: e.title, author: e.author, date: parseDate(e.date), page: e.page })
}
const dinediCatalog = readJson(A('levels/dinedi_ru/catalog.json'))
for (const e of dinediCatalog) {
  if (e.description && packs.has(e.sha256) && (dinediPacksPerPage.get(e.page)?.size ?? 1) <= 1) {
    packs.get(e.sha256).blurbs.push({ site: 'dinedi_ru', author: e.uploader, date: parseDate(e.date), text: e.description, url: e.page })
  }
}
const gdcMods = new Map(readJson(A('levels/gd_club_at_ua/mods.json')).map(m => [m.entry, m]))
const gdcPacks = readJson(A('levels/gd_club_at_ua/packs.json')).filter(e => e.sha256)
const gdcPacksPerEntry = countBy(gdcPacks, e => e.entry)
for (const e of gdcPacks) {
  const mod = gdcMods.get(e.entry)
  const page = `https://gd-club.at.ua/load/2-1-0-${e.entry}`
  addName(e.sha256, gdcPacksPerEntry.get(e.entry).size > 1
    ? { site: 'gd_club_at_ua', title: jarTitle(e.found_in.replace(/!levels\.mrg.*$/i, '').replace(/^files\/\d+_/, '')), author: null, date: null, page, collection: e.title, compiler: mod?.author ?? null }
    : { site: 'gd_club_at_ua', title: e.title, author: mod?.author ?? null, date: null, page })
}
// Packs that were only inside a mod's JAR (extract_mod_assets.py): named after the mod and its download page.
const mods = readJson(A('museum/mods.json'))
const modByKey = new Map(mods.map(m => [m.key, m]))
const dinediPage = new Map(readJson(A('levels/dinedi_ru/mods.json')).map(e => [String(e.id), e]))
for (const e of jarPacks.values()) {
  for (const j of e.jars) {
    const mod = modByKey.get(j.key)
    const listed = j.site === 'gd_club' ? gdcMods.get(Number(j.entry)) : dinediPage.get(String(j.entry))
    const several = mod.groups.flatMap(g => g.packs).filter(p => !p.old).length > 1
    const folder = path.posix.dirname(e.name)
    const midlet = cleanTitle(mod.midlet || listed?.title || jarTitle(j.jar))
    const title = e.old
      ? `${midlet}: the tracks it replaced`
      : several && /^_\d+$/.test(folder) ? `${midlet} · cartridge ${Number(folder.slice(1)) + 1}`
        : several && !/levels/i.test(e.name) ? cleanTitle(path.posix.basename(e.name))
          : cleanTitle(listed?.title && !j.jar.includes('!') ? listed.title : midlet)
    addName(e.sha256, {
      site: JAR_SITE[j.site], title, author: several ? null : listed?.author ?? null, date: parseDate(listed?.date),
      page: listed?.page ?? null, ...(several ? { collection: cleanTitle(listed?.title ?? midlet), compiler: listed?.author } : {}),
    })
    packs.get(e.sha256).disguise ??= e.disguised ? e.name : null
  }
}
for (const c of readJson(A('levels/covers/covers.json'))) {
  // A cover drawn for a collection of several packs is shown as that collection's box art, not as the pack's label.
  const own = (c.packs ?? []).length === 1
  for (const p of c.packs ?? []) {
    const pk = packs.get(p.sha256)
    if (!pk) continue
    if (own) pk.covers.add(`archive/levels/covers/${c.file}`)
    else (pk.collectionCovers ??= []).push({ src: `archive/levels/covers/${c.file}`, title: cleanTitle(c.title) })
  }
}

// ---------------------------------------------------------------------------------------------
// Forum transcripts: every post, with its thread, author, date and attachments.

const FORUM_SKIP = new Set(['leads.md', 'video_links.md', 'README.md', 'articles.md'])
const posts = []
const UCOZ = new Set(['gdclub', 'gdclub_lounge', 'dinedi'])
const SMILEYS = /(?<![\p{L}\d])(comments|good|lovegd|yes|cool|lol|pardon|help|unknown|super|mad|fignya|yahoo|scare|negative|nea|bomb|pleasantry|sorry|molodetz|lala|biggrin|surprised|wink|sad|angry|happy|tongue|wacko|dry|cry|crazy|shock|hands|smile|laugh|ok|no|blink|huh|ph34r|rolleyes|sleep|unsure|wub|dance|clap|kiss|beer|bye|hello|boredom|wall|whistle|tease|offtopic|spiteful|sneaky|shout|stop|victory|ups|eek|lost|lame|bad|aggressive|acute)(?![\p{L}\d])/giu
const POST_RE = /^## \[(\d+)\] (.+?) — (.+?) \(post `([^`]+)`\)\s*$/
for (const forum of haveForums ? fs.readdirSync(F(), { withFileTypes: true }) : []) {
  if (!forum.isDirectory()) continue
  for (const f of fs.readdirSync(F(forum.name))) {
    if (!f.endsWith('.md') || FORUM_SKIP.has(f)) continue
    const lines = fs.readFileSync(F(forum.name, f), 'utf8').split('\n')
    const title = (lines[0] ?? '').replace(/^#\s*/, '').trim()
    const threadTitle = title.replace(/\s+—\s+[^—]+$/, '')
    const url = /\*\*Source URL:\*\*\s*(\S+)/.exec(lines.slice(0, 12).join('\n'))?.[1] ?? null
    let cur = null
    const thread = { forum: forum.name, title: threadTitle, url, file: `forums/${forum.name}/${f}`, posts: [] }
    for (const line of lines) {
      const m = POST_RE.exec(line)
      if (m) {
        cur = { thread, n: Number(m[1]), author: m[2], dateText: m[3], date: parseDate(m[3]), id: m[4], body: [], attachments: [], files: {} }
        thread.posts.push(cur)
        posts.push(cur)
        continue
      }
      if (!cur) continue
      if (line.trim() === '---') {
        cur = null
        continue
      }
      const att = /^- `(\d+)_([^`]*)`/.exec(line)
      if (att) {
        cur.attachments.push(att[1])
        cur.files[att[1]] = att[2]
        continue
      }
      cur.body.push(line)
    }
  }
}
/** How often each attached file was downloaded, as the forum counted it under the file's name. */
const plainName = s => s.replace(/[^a-z0-9]+/gi, '').toLowerCase()
function downloadCounts(p) {
  const counted = [...p.body.join('\n').matchAll(/^\s*(\S.*?\.(?:rar|zip|jar))\s*\([^()\n]*байт\s*(?:,|\))\s*Кол-во скачиваний:\s*(\d+)/gim)]
  const counts = {}
  for (const [id, file] of Object.entries(p.files)) {
    const own = counted.filter(m => plainName(m[1]) === plainName(file))
    if (own.length === 1) counts[id] = Number(own[0][2])
  }
  return counts
}
for (const p of posts) {
  p.downloads = downloadCounts(p)
  p.text = p.body
    .filter(l => !/^\*[^*].*\*$/.test(l.trim()) && !/^\*\*Attachments:\*\*/.test(l) && !/^<!--.*-->$/.test(l.trim()))
    .join('\n')
    .replace(/\S+\.(rar|zip|jar)\s*\(\s*[\d.,]+\s*(килобайт|мегабайт|байт)\s*\)\s*Кол-во скачиваний:\s*\d+/gi, ' ')
    .replace(/Сообщение отредактировал .*?-\s*\d+\.\d+\.\d+,\s*\d+:\d+/g, ' ')
    .replace(/\*\*Links:\*\*.*$/s, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (UCOZ.has(p.thread.forum)) p.text = p.text.replace(SMILEYS, ' ').replace(/\s+/g, ' ').trim()
  p.text = decodeEntities(p.text)
  delete p.body
}
const postsByAttach = new Map()
for (const p of posts) for (const a of p.attachments) postsByAttach.set(a, p)

// Who posted each motofan attachment, kept with the files so the museum can be rebuilt without the forum texts.
const motofanPosts = haveForums ? {} : readJson(A('levels/motofan/posts.json'))
if (haveForums) {
  for (const [id, p] of postsByAttach) {
    if (p.thread.forum !== 'motofan') continue
    motofanPosts[id] = { author: p.author, date: p.date, url: p.thread.url, post: p.id, downloads: p.downloads[id] ?? null }
  }
  fs.writeFileSync(A('levels/motofan/posts.json'), JSON.stringify(motofanPosts, null, 1) + '\n')
}

// Motofan attachments: the pack's midlet name and the post it was released in.
const motofanManifest = readJson(A('levels/motofan/manifest.json'))
const motofanPerArchive = countBy(motofanManifest, e => e.archive)
for (const e of motofanManifest) {
  const sha = e.sha256
  if (!packs.has(sha)) continue
  const attachId = /^(\d+)_/.exec(e.archive)?.[1]
  const post = attachId ? motofanPosts[attachId] ?? null : null
  const collection = motofanPerArchive.get(e.archive).size > 2
  const title = e.midletName || e.jarName?.replace(/\.jar$/i, '')
  addName(sha, collection
    ? { site: 'motofan', title, author: null, date: post?.date ?? null, page: post?.url ?? null, collection: e.archive.replace(/^\d+_/, ''), compiler: post?.author ?? null }
    : { site: 'motofan', title, author: post?.author ?? null, date: post?.date ?? null, page: post?.url ?? null })
  if (post && !collection) {
    const pk = packs.get(sha)
    pk.releaseDates.push(post.date)
    if (postsByAttach.has(attachId)) pk.releasePosts.push(postsByAttach.get(attachId))
    if (post.downloads !== null) pk.downloads = Math.max(pk.downloads ?? 0, post.downloads)
  }
}

// ---------------------------------------------------------------------------------------------
// Geometry: what the tracks look like, to describe and draw an exhibit without loading it.

// The game keeps positions as 32-bit numbers shifted by 13 bits. A track that goes further holds a damaged point.
const ENGINE_MAX_X = 2 ** 31 / ENGINE_SCALE

function trackFacts(t) {
  const { kept, startFlag, finishFlag } = engineFlags(t)
  const pts = kept.map(i => t.points[i])
  if (pts.length < 2) return null
  const from = Math.max(0, kept.indexOf(startFlag))
  const to = finishFlag > 0 ? kept.indexOf(finishFlag) : pts.length - 1
  const ride = pts.slice(from, Math.max(from + 2, to + 1))
  let climb = 0
  let drop = 0
  let steep = 0
  let spikes = 0
  for (let i = 1; i < ride.length; ++i) {
    const dx = ride[i][0] - ride[i - 1][0]
    const dy = ride[i][1] - ride[i - 1][1]
    if (dy > 0) climb += dy
    else drop -= dy
    const slope = Math.abs(dy) / Math.max(dx, 1)
    steep = Math.max(steep, slope)
    if (slope > 2) ++spikes
  }
  const ys = ride.map(p => p[1])
  return {
    length: ride[ride.length - 1][0] - ride[0][0],
    height: Math.max(...ys) - Math.min(...ys),
    climb,
    drop,
    steep: Math.round(Math.atan(steep) * 180 / Math.PI),
    spikes,
    points: ride.length,
  }
}

/** A tiny elevation profile, 32 samples, each a letter a..z for low..high. */
function profile(t) {
  const { kept } = engineFlags(t)
  const pts = kept.map(i => t.points[i])
  if (pts.length < 2) return ''
  const x0 = pts[0][0]
  const x1 = pts[pts.length - 1][0]
  const ys = []
  let j = 0
  for (let s = 0; s < 32; ++s) {
    const x = x0 + (x1 - x0) * s / 31
    while (j < pts.length - 2 && pts[j + 1][0] < x) ++j
    const [ax, ay] = pts[j]
    const [bx, by] = pts[j + 1]
    ys.push(ay + (by - ay) * (bx === ax ? 0 : (x - ax) / (bx - ax)))
  }
  const lo = Math.min(...ys)
  const hi = Math.max(...ys)
  return ys.map(y => String.fromCharCode(97 + Math.round(hi === lo ? 12 : (y - lo) / (hi - lo) * 25))).join('')
}

function geometryKey(t) {
  const { kept } = engineFlags(t)
  return sha256(JSON.stringify([t.startX, t.startY, t.finishX, kept.map(i => t.points[i])]))
}

// ---------------------------------------------------------------------------------------------
// Exhibits.

const median = xs => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
const SITE_RANK = ['codebrew', 'port', 'gdtr_net', 'dinedi_ru', 'gdmod_ru', 'gd_club_at_ua', 'motofan', 'gamestyle']

const exhibits = []
for (const p of packs.values()) {
  const restored = repairedBySha.get(p.sha)
  const playable = p.valid ? p.copies[0] : restored && validRepaired.has(restored) ? restored : null
  if (!playable) continue
  const bytes = fs.readFileSync(path.join(REPO, playable))
  let parsed
  try {
    parsed = parsePack(new Uint8Array(bytes)).pack
  } catch {
    continue
  }
  const tracks = parsed.levels.flat()
  const facts = tracks.map(trackFacts).filter(Boolean)
  const counts = parsed.levels.map(l => l.length)
  const total = counts[0] + counts[1] + counts[2]
  const readName = nameDecoder(tracks.map(t => t.name))
  const decodeName = s => redact(readName(s))
  const leagueNames = parsed.levels.map(l => redactNames(l.map(t => decodeName(t.name))))
  // The hardest-looking track (most climb per length) stands for the pack on its label.
  let featured = tracks[0]
  let best = -1
  for (const t of tracks) {
    const f = trackFacts(t)
    if (!f) continue
    const score = (f.climb + f.drop) / Math.max(f.length, 1) + f.height / 2000
    if (score > best) {
      best = score
      featured = t
    }
  }
  const names = [...p.names].sort((a, b) => SITE_RANK.indexOf(a.site) - SITE_RANK.indexOf(b.site))
  const GENERIC_TITLE = /^(levels?(\.mrg)?(\.old)?|gravity ?defied|gd|gravitydefied|grav[ia]ty|new|tracks?|untitled|mod|\d+)$/i
  const allTitles = [...new Set([p.stock?.title, ...names.map(n => cleanTitle(n.title))].filter(Boolean))]
  const titles = p.stock ? [p.stock.title] : [...allTitles.filter(t => !GENERIC_TITLE.test(t)), ...allTitles.filter(t => GENERIC_TITLE.test(t))]
  const okName = a => a && !/^(admin|unknown|неизвестен|-|\?)$/i.test(a)
  const authors = p.stock ? [p.stock.author].filter(Boolean) : [...new Set(names.map(n => decodeEntities(n.author?.trim())).filter(okName))]
  const compilers = p.stock ? [] : [...new Set(names.map(n => decodeEntities(n.compiler?.trim())).filter(okName))].filter(a => !authors.includes(a))
  const collections = p.stock ? [] : [...new Set(names.map(n => n.collection && cleanTitle(n.collection)).filter(Boolean))]
  const dates = [...names.map(n => n.date), ...p.releaseDates].filter(Boolean).sort()
  const year = p.stock?.year ?? (dates[0] ? Number(dates[0].slice(0, 4)) : null)
  const first = names.find(n => n.date === dates[0])
  const sites = [...new Set([...p.sources, ...names.map(n => n.site)])].sort((a, b) => SITE_RANK.indexOf(a) - SITE_RANK.indexOf(b))
  const pages = []
  for (const n of names) if (n.page && !pages.some(x => x.url === n.page)) pages.push({ site: SITE[n.site], url: n.page })
  const family = sha256(tracks.map(geometryKey).sort().join(','))
  const title = titles[0] ?? (leagueNames.flat().slice(0, 2).join(' / ') || 'Untitled')
  exhibits.push({
    id: p.stock?.id ?? p.sha.slice(0, 12),
    sha: p.sha,
    title,
    aka: titles.slice(1, 6),
    authors: authors.slice(0, 4),
    compilers: compilers.slice(0, 4),
    collections: collections.slice(0, 4),
    downloads: p.downloads ?? null,
    year,
    date: dates[0] ?? null,
    firstSeen: first ? SITE[first.site] : SITE[sites[0]],
    sites: sites.map(s => SITE[s]),
    pages: pages.slice(0, 6),
    counts,
    file: playable,
    original: p.valid ? null : p.copies[0],
    restored: p.valid && restored && validRepaired.has(restored) ? restored : null,
    fixes: restored ? repairs.find(r => r.sha256 === p.sha)?.fixes?.length ?? 0 : 0,
    cover: [...p.covers][0] ?? null,
    covers: [...p.covers].slice(1, 6),
    collectionCovers: (p.collectionCovers ?? []).slice(0, 4),
    family,
    copies: p.copies.length,
    stats: {
      length: Math.round(median(facts.map(f => f.length))),
      longest: Math.max(0, ...facts.map(f => f.length).filter(l => l < ENGINE_MAX_X)),
      height: Math.round(median(facts.map(f => f.height))),
      steep: Math.max(0, ...facts.map(f => f.steep)),
      spikes: Math.round(facts.reduce((s, f) => s + f.spikes, 0) / Math.max(facts.length, 1) * 10) / 10,
      points: facts.reduce((s, f) => s + f.points, 0),
    },
    profile: profile(featured),
    featured: decodeName(featured.name),
    leagues: leagueNames.map(l => l.slice(0, 3)),
    allNames: leagueNames.flat(),
    _p: p,
  })
}

// ---------------------------------------------------------------------------------------------
// Mods, by the pack they carry.

/** Art found in more JARs than this came with a mod builder's template, so it says nothing about a pack. */
const COMMON = 12
const isOwn = i => !i.stock && i.jars <= COMMON
const modsBySha = new Map()
for (const mod of mods) for (const g of mod.groups) for (const p of g.packs) {
  if (!modsBySha.has(p.sha256)) modsBySha.set(p.sha256, [])
  modsBySha.get(p.sha256).push({ mod, g, old: p.old })
}
const listing = mod => (mod.site === 'gd_club' ? gdcMods.get(Number(mod.entry)) : dinediPage.get(String(mod.entry)))

// Mods that kept Codebrew's tracks and changed how the game looks or sounds: an exhibit for each distinct look.
const original = exhibits.find(e => e.id === 'original')
const looks = new Map()
for (const { mod, g, old } of modsBySha.get(original.sha) ?? []) {
  if (old || g.packs.filter(p => !p.old).length > 1 || !g.images.some(isOwn)) continue
  const look = [...g.images.filter(i => !i.stock && i.file).map(i => i.file), ...g.sounds.map(x => x.file)].sort().join()
  if (!looks.has(look)) looks.set(look, [])
  looks.get(look).push({ mod, g, old: false })
}
for (const found of looks.values()) {
  const pages = found.map(({ mod }) => ({ mod, page: listing(mod) }))
  const single = pages.filter(x => x.page && !x.mod.jar.includes('!'))
  const generic = t => /^gravity[ _]?defied$/i.test(t.trim())
  const named = [...single.map(x => cleanTitle(x.page.title)), ...found.map(({ mod }) => cleanTitle(mod.midlet)), ...found.map(({ mod }) => cleanTitle(jarTitle(mod.jar)))]
  const titles = [...new Set(named.filter(Boolean))].sort((a, b) => generic(a) - generic(b))
  const dates = single.map(x => parseDate(x.page.date)).filter(Boolean).sort()
  const sites = [...new Set(found.map(({ mod }) => SITE[JAR_SITE[mod.site]]))]
  exhibits.push({
    ...original,
    id: `mod-${found[0].mod.key}`, title: titles[0], aka: titles.slice(1, 6), redressed: true,
    authors: [...new Set(single.map(x => x.page.author).filter(Boolean))].slice(0, 4), compilers: [],
    collections: [...new Set(pages.filter(x => x.page && x.mod.jar.includes('!')).map(x => cleanTitle(x.page.title)))],
    downloads: null, year: dates[0] ? Number(dates[0].slice(0, 4)) : null, date: dates[0] ?? null, firstSeen: sites[0], sites,
    pages: [...new Map(pages.filter(x => x.page?.page).map(x => [x.page.page, { site: SITE[JAR_SITE[x.mod.site]], url: x.page.page }])).values()].slice(0, 6),
    cover: null, covers: [], collectionCovers: [], copies: found.length, _p: { releasePosts: [], blurbs: [], mods: found },
  })
}

// Editions: packs that hold the very same set of tracks under another file.
const families = new Map()
for (const e of exhibits) if (!e.redressed) families.set(e.family, [...(families.get(e.family) ?? []), e])
for (const e of exhibits) {
  const fam = e.redressed ? [e] : families.get(e.family)
  e.editions = fam.length
  e.family = fam.length > 1 ? e.family.slice(0, 10) : null
}

// ---------------------------------------------------------------------------------------------
// Contemporary reviews: release posts and their replies, and posts that name the pack.

const norm = s =>
  ` ${(s ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim()} `
const STOP = new Set(['fignya', 'lovegd', 'yahoo', 'molodetz', 'pleasantry', 'comments', 'и', 'в', 'на', 'gravity', 'defied', 'gd', 'гравити', 'грави', 'дефайд', 'mod', 'мод', 'levels', 'level', 'tracks', 'track', 'трассы', 'треки', 'уровни', 'by', 'от', 'v', 'ver', 'version', 'new', 'the', 'and', 'jar', 'mrg', 'edition', 'final', 'beta', 'pack', 'java', 'game', 'tr', 'pro', 'game', 'full'])
const GENERIC = new Set(['новый год', 'new year', 'зима', 'лето', 'весна', 'осень', 'халява', 'приколы', 'крутые', 'мега', 'мегапак', 'megapack', 'mega pack', 'collection', 'сборник', 'remix', 'original', 'extreme', 'hard', 'easy', 'mega', 'super', 'new year', 'winter', 'summer', 'classic', 'moto', 'trial', 'мото', 'триал', 'level editor', 'editor', 'test', 'demo', 'fun', 'best', 'new levels', 'levels', 'gravity defied', 'reprise', 'remastered', 'russia', 'russian', 'nokia', 'motorola', 'sony', 'samsung', 'siemens'])
// Everyday words that are also a pack's whole name: a post that uses one is nearly always about something else.
for (const w of [
  'medium', 'second', 'master', 'racing', 'strike', 'spaces', 'download', 'football', 'friends', 'challenge', 'english', 'golden', 'bronze', 'planet', 'general',
  'driver', 'difficult', 'exclusive', 'prosto', 'orange', 'travel', 'championship', 'monster', 'extrime', 'graviti', 'gravitydefied2', 'indoor', 'galaxy',
  'нормальные', 'прикольный', 'недели', 'левелс', 'сборка', 'легкие', 'дефиед', 'отличные', 'чуваки', 'средне', 'машине', 'посложней', 'новогодняя', 'похожее',
  'января', 'натуре', 'андроид', 'моя первая', 'мой первый', 'мои первые', 'первая работа', 'моя грава', 'старая добрая', 'мото триал', 'real time', 'mobile games',
  'русский язык', 'так себе', '100 треков', '90 треков', 'year 2009', 'very hard', 'very easy', 'my best', 'hard way', 'название уровня', 'нормальная игра',
  'для новичков', 'для профессионалов', 'без цензуры', 'sony ericsson', 'gravitydefied part', 'fullscreen mode',
]) GENERIC.add(w)
function phraseOf(title, authors) {
  let t = norm(title.replace(/\bby\s+\S+.*$/i, ''))
  for (const a of authors) t = t.replace(norm(a), ' ')
  const words = t.trim().split(' ').filter(w => w && !STOP.has(w) && !/^v?\d+(\.\d+)*$/.test(w) || /^\d{2,}$/.test(w))
  const phrase = words.join(' ')
  if (phrase.length < 6 || !words.some(w => /[a-zа-я]{4,}/.test(w)) || GENERIC.has(phrase)) return null
  return phrase
}
const EVAL = /(круто|крут|клас|супер|отличн|лучш|сложн|трудн|легк|прикольн|рулез|рулит|офиген|зачет|респект|спасиб|отстой|фигн|скучн|понрав|нравит|шедевр|жесть|кайф|бомба|шикарн|красив|ужас|не проход|непроход|прошел|awesome|great|cool|best|hard|easy|love|amazing|boring|nice|thanks)/i

const normText = new Map(posts.map(p => [p, norm(p.text)]))
const normThread = new Map()
for (const p of posts) if (!normThread.has(p.thread)) normThread.set(p.thread, norm(p.thread.title))

// phrase -> exhibits (by family, so editions share their reviews)
const phraseMap = new Map()
for (const e of exhibits) {
  if (e._p.stock || e.redressed && e.title === 'GravityDefied') continue
  for (const t of [e.title, ...e.aka]) {
    const ph = phraseOf(t, e.authors)
    if (!ph) continue
    if (!phraseMap.has(ph)) phraseMap.set(ph, new Set())
    phraseMap.get(ph).add(e)
  }
}
const phraseHits = new Map()
for (const [ph, ex] of phraseMap) {
  const fams = new Set([...ex].map(e => e.family ?? e.id))
  if (fams.size > 3) continue
  const needle = ` ${ph} `
  const hits = posts.filter(p => normText.get(p).includes(needle) || normThread.get(p.thread).includes(needle))
  if (hits.length === 0 || hits.length > 120) continue
  phraseHits.set(ph, { ex, hits })
}

function clip(raw, max = 420) {
  const text = redact(raw)
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  return (end > max * 0.5 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '')) + ' …'
}
const FORUM_NAME = {
  motofan: 'forum.motofan.ru', gdclub: 'gd-club.at.ua forum', gdclub_lounge: 'gd-club.at.ua forum', dinedi: 'dinedi.ru forum', vk: 'VK «Любители Gravity Defied»',
  '4pda': '4pda.to', annimon: 'annimon.com', dimonvideo: 'dimonvideo.ru', esato: 'esato.com', seclub: 'seclub.org', xda: 'xda-developers', pikabu: 'pikabu.ru',
  reddit: 'reddit', sportsru: 'sports.ru', stopgame: 'stopgame.ru', tildes: 'tildes.net', trashbox: 'trashbox.ru', codeforces: 'codeforces', github: 'GitHub',
}
const toReview = (p, kind, via) => ({
  kind,
  via: via ?? null,
  forum: FORUM_NAME[p.thread.forum] ?? p.thread.forum,
  thread: p.thread.title,
  url: p.thread.url,
  author: p.author,
  date: p.date,
  when: p.dateText,
  text: clip(p.text),
})

const kept = !haveForums && fs.existsSync(path.join(REPO, 'public/museum/reviews.json')) ? readJson(path.join(REPO, 'public/museum/reviews.json')) : {}
const reviews = {}
for (const e of exhibits) {
  const cands = new Map()
  const add = (post, kind, score, via) => {
    if (!post.text || post.text.length < 12) return
    const prev = cands.get(post)
    if (!prev || prev.score < score) cands.set(post, { post, kind, score, via })
  }
  for (const rp of e._p.releasePosts) {
    add(rp, 'release', 10)
    // Replies in the next few posts that sound like a verdict.
    for (const q of rp.thread.posts) {
      if (q.n > rp.n && q.n <= rp.n + 6 && EVAL.test(q.text)) add(q, 'reply', 5 - (q.n - rp.n) * 0.3)
    }
  }
  for (const [ph, { ex, hits }] of phraseHits) {
    if (![...ex].some(x => x === e || (x.family && x.family === e.family))) continue
    for (const h of hits) {
      const inThreadTitle = normThread.get(h.thread).includes(` ${ph} `)
      const inPost = normText.get(h).includes(` ${ph} `)
      if (!inPost && !(inThreadTitle && EVAL.test(h.text))) continue
      add(h, 'mention', (inPost ? 2 : 1) + (EVAL.test(h.text) ? 2 : 0) + (h.text.length > 40 && h.text.length < 700 ? 0.5 : 0), ph)
    }
  }
  const picked = [...cands.values()].sort((a, b) => b.score - a.score).slice(0, 8)
  picked.sort((a, b) => (a.post.date ?? '9999').localeCompare(b.post.date ?? '9999'))
  const list = [
    ...e._p.blurbs.map(b => ({ kind: 'catalog', via: null, forum: SITE[b.site], thread: 'catalog entry', url: b.url, author: b.author, date: b.date, when: b.date, text: clip(b.text) })),
    ...picked.map(c => toReview(c.post, c.kind, c.via)),
  ]
  const said = haveForums ? list : kept[e.id] ?? list
  if (said.length) reviews[e.id] = said
  e.reviews = said.length
}
// Editions share what was said about any of them.
for (const fam of families.values()) {
  if (fam.length < 2) continue
  const shared = fam.flatMap(e => reviews[e.id] ?? [])
  if (!shared.length) continue
  const uniq = [...new Map(shared.map(r => [`${r.url}|${r.author}|${r.text.slice(0, 40)}`, r])).values()].slice(0, 10)
  for (const e of fam) {
    reviews[e.id] = uniq
    e.reviews = uniq.length
  }
}

// ---------------------------------------------------------------------------------------------
// Assets: what the mods that carry each pack drew, played and coded themselves (mods.json). The files are in
// archive/museum/files, named by content.

const bikeKey = b => Object.entries(b.parts).map(([k, v]) => `${k}:${v}`).sort().join()
const bikeJars = new Map()
for (const mod of mods) for (const k of new Set(mod.groups.flatMap(g => g.bikes.map(bikeKey)))) bikeJars.set(k, (bikeJars.get(k) ?? 0) + 1)
const fileJars = new Map(mods.flatMap(m => m.groups).flatMap(g => [...g.images, ...g.sounds]).filter(i => i.file).map(i => [i.file, i]))
const src = file => `archive/museum/files/${file}`
/** The sounds the game plays with a pack: those of the first mod that has a menu tune, else of the first with any. */
function playlist(blocks) {
  const m = blocks.find(b => b.sounds.some(x => x.role === 'menu')) ?? blocks.find(b => b.sounds.length > 0)
  if (!m) return undefined
  const by = role => m.sounds.find(x => x.role === role)?.src
  return { menu: by('menu') ?? by('intro'), crash: by('crash'), wheelie: by('wheelie'), finish: by('finish') }
}
const assets = {}
const KIND_ORDER = ['splash', 'logo', 'icon', 'background', 'menu', 'raster', 'other', 'font', 'skin']
const RIDER = ['arm', 'body', 'leg', 'helmet']
const MACHINE = ['engine', 'fender']
for (const e of exhibits) {
  const found = e._p.mods ?? (e._p.stock ? [] : modsBySha.get(e.sha) ?? [])
  const blocks = new Map()
  for (const { mod, g } of found) {
    const images = [...new Map(g.images.filter(i => !i.stock).map(i => [i.file ?? i.name, i])).values()]
      .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name))
    if (!images.length && !g.sounds.length && !mod.code) continue
    // The same mod is often on two sites: one block, listing both files.
    const same = JSON.stringify([images.map(i => i.file), g.sounds.map(x => x.file), g.bikes, mod.midlet])
    const at = { site: SITE[JAR_SITE[mod.site]], jar: mod.jar.split('!').pop() }
    if (blocks.has(same)) {
      blocks.get(same).found.push(at)
      continue
    }
    blocks.set(same, {
      midlet: mod.midlet, vendor: mod.vendor, version: mod.version, about: mod.about, readme: mod.readme ?? null, found: [at], classes: mod.code,
      images: images.map(i => ({ name: path.posix.basename(i.name), kind: i.kind, w: i.w, h: i.h, src: i.file ? src(i.file) : null, jars: i.jars, ...(i.withheld ? { withheld: i.withheld } : {}), ...(i.barred ? { barred: i.barred } : {}) })),
      sounds: g.sounds.map(x => ({ name: path.posix.basename(x.name), role: x.role, src: src(x.file), jars: x.jars })),
      bikes: g.bikes.map(b => ({ variant: b.variant, jars: bikeJars.get(bikeKey(b)), parts: Object.fromEntries(Object.entries(b.parts).map(([k, v]) => [k, src(v)])) })),
    })
  }
  if (!blocks.size) continue
  const out = [...blocks.values()]
  assets[e.id] = out
  const all = [...new Map(out.flatMap(m => m.images).map(i => [i.src ?? i.name, i])).values()]
  const own = all.filter(i => i.jars <= COMMON)
  const sounds = [...new Map(out.flatMap(m => m.sounds).map(x => [x.src, x])).values()]
  // A bike is the pack's own when at least one of its parts is.
  const partIsOwn = f => isOwn(fileJars.get(f.slice('archive/museum/files/'.length)))
  const bikes = [...new Map(out.flatMap(m => m.bikes).map(b => [bikeKey(b), b])).values()]
  const ownBikes = bikes.filter(b => Object.values(b.parts).some(partIsOwn))
  // Label art only from a JAR that is clearly this pack's own: the only one carrying it, or one whose
  // name shares a word with the exhibit's titles. Repacks put their own splash on other people's tracks.
  const words = new Set([e.title, ...e.aka].flatMap(t => norm(t).trim().split(' ')).filter(w => w.length >= 3 && !STOP.has(w)))
  const mine = out.filter(m => out.length === 1 || norm(`${m.midlet ?? ''} ${m.found.map(f => f.jar).join(' ')}`).trim().split(' ').some(w => words.has(w)))
  const art = mine.flatMap(m => m.images).filter(i => i.jars <= COMMON && i.src !== null && i.w >= 40 && !i.src.endsWith('.bin'))
  const label = art.find(i => i.kind === 'splash') ?? art.find(i => i.kind === 'logo')
  const bike = mine.flatMap(m => m.bikes).find(b => ownBikes.some(o => bikeKey(o) === bikeKey(b))) ?? ownBikes[0] ?? null
  const has = kind => own.some(i => i.kind === kind && i.src !== null)
  const custom = parts => ownBikes.some(b => parts.some(p => b.parts[p] && partIsOwn(b.parts[p])))
  const tags = [
    ownBikes.length > 0 && 'bike', custom(MACHINE) && 'machine', custom(RIDER) && 'rider', custom(['sprites', 'wheels']) && 'wheels', ownBikes.length > 1 && 'garage',
    has('splash') && 'splash', has('logo') && 'logo', (has('raster') || has('background') || has('menu')) && 'backdrop', has('icon') && 'icon', has('font') && 'font',
    sounds.some(x => x.role === 'menu' || x.role === 'intro') && 'music', sounds.some(x => ['crash', 'finish', 'wheelie'].includes(x.role)) && 'effects',
    out.some(m => m.classes >= 3) && 'code', out.some(m => m.readme) && 'readme',
  ].filter(Boolean)
  e.assets = { images: own.length, bikes: ownBikes.length, sounds: sounds.length, classes: Math.max(...out.map(m => m.classes)), label: label?.src ?? null, bike: bike?.parts ?? null, bikeCount: bike?.jars ?? undefined, play: playlist(out), tags }
}

// ---------------------------------------------------------------------------------------------
// Fixes: which tracks the restored copy mends. [level, track, kind, track in the restored copy or -1], from 0.

const FIX_KINDS = [
  [/^dropped/, 'dropped'], [/^finish/, 'finish'], [/^start and finish swapped/, 'swapped'], [/^start/, 'start'], [/^point count/, 'points'],
  [/^league was empty/, 'league'], [/^directory/, 'directory'],
]
const repairBySha = new Map(repairs.map(r => [r.sha256, r]))
const fixes = {}
for (const e of exhibits) {
  const log = e.redressed ? null : repairBySha.get(e.sha)
  if (!log || !(e.restored || e.original)) continue
  const dropped = [[], [], []]
  for (const f of log.fixes) if (/^dropped/.test(f.fix)) dropped[f.league - 1].push(f.track)
  // A track that was mended and still had to go is only gone.
  const gone = f => !/^dropped/.test(f.fix) && f.track !== undefined && dropped[f.league - 1].includes(f.track)
  fixes[e.id] = log.fixes.filter(f => !gone(f)).map(f => {
    const kind = FIX_KINDS.find(([rx]) => rx.test(f.fix))?.[1]
    if (!kind) throw new Error(`unknown repair: ${f.fix}`)
    if (f.track === undefined) return [(f.league ?? 1) - 1, -1, kind, -1]
    return [f.league - 1, f.track - 1, kind, kind === 'dropped' ? -1 : f.track - 1 - dropped[f.league - 1].filter(t => t < f.track).length]
  })
  const each = fixes[e.id].filter(f => f[1] >= 0)
  e.mended = new Set(each.filter(f => f[2] !== 'dropped').map(f => `${f[0]}/${f[1]}`)).size
  e.dropped = each.filter(f => f[2] === 'dropped').length
}

// ---------------------------------------------------------------------------------------------
// Halls and fame.

for (const e of exhibits) {
  e.fame = Math.round(((e.assets ? 1 : 0) + e.sites.length * 3 + Math.min(e.copies, 12) + e.reviews * 2 + (e.editions > 1 ? 2 : 0) + (e.cover ? 1 : 0)) * 10) / 10
}
const reflections = fs.existsSync(A('museum/reflections.json')) ? readJson(A('museum/reflections.json')) : {}
// Two kinds of picture are owned up to and counted: the end of the note gives the tally, so it stays right as packs and tags
// come and go. Notes on packs with NSDAP imagery are tagged "imagery": "nsdap" and describe it in their own words. Sexual
// imagery is any picture marked as a nude in mods.json, whether it was left out or shown under black bars.
for (const [id, r] of Object.entries(reflections)) {
  if (r.imagery !== undefined && r.imagery !== 'nsdap') throw new Error(`unknown imagery on ${id}: ${r.imagery}`)
}
const isNude = i => i.withheld === 'nude' || i.barred === 'nude'
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const tallies = [
  { name: 'NSDAP imagery', packs: exhibits.filter(e => reflections[e.id]?.imagery === 'nsdap') },
  { name: 'sexual imagery', packs: exhibits.filter(e => assets[e.id]?.some(m => m.images.some(isNude))) },
]
const outOf = exhibits.length.toLocaleString('en-US')
const admit = ({ name, packs: { length: n } }) => n === 1
  ? `It is the only pack in the museum, out of ${outOf}, that carries ${name}.`
  : `It is one of only ${COUNTS[n] ?? n} packs in the museum, out of ${outOf}, that carry ${name}.`
for (const e of exhibits) {
  const r = reflections[e.id]
  e.note = r && typeof r.note === 'string'
    ? { text: [r.note, ...tallies.filter(t => t.packs.includes(e)).map(admit)].join(' '), by: r.by ?? null, verdict: r.verdict ?? null }
    : null
}

exhibits.sort((a, b) => (a._p.stock ? -1 : 0) - (b._p.stock ? -1 : 0) || b.fame - a.fame || (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title))
const total = e => e.counts[0] + e.counts[1] + e.counts[2]
const famous = new Set(exhibits.filter(e => !e._p.stock).slice(0, 48).map(e => e.id))
const HALLS = [
  { id: 'codebrew', name: 'The Codebrew Cartridge', test: e => !!e._p.stock },
  { id: 'featured', name: 'Featured · widely recognised', test: e => famous.has(e.id) },
  { id: 'garage', name: 'The Garage · custom bikes', test: e => !!e.assets?.tags.includes('bike') },
  { id: 'splashes', name: 'Title Screens · splash art', test: e => !!e.assets && (e.assets.tags.includes('splash') || e.assets.tags.includes('logo')) },
  { id: 'jukebox', name: 'The Jukebox · music & sounds', test: e => !!e.assets && e.assets.sounds > 0 },
  { id: 'recovered', name: 'Recovered from the JARs', test: e => !!e._p.sha && jarPacks.has(e.sha) },
  { id: 'code', name: 'Code Mods · new game code', test: e => !!e.assets && e.assets.classes >= 3 },
  { id: 'motofan', name: 'Motofan Era · 2005–2009', test: e => e.sites.includes(SITE.motofan) },
  { id: 'gdtr', name: 'gdtr.net Library', test: e => e.sites.includes(SITE.gdtr_net) },
  { id: 'dinedi', name: 'dinedi.ru Workshop', test: e => e.sites.includes(SITE.dinedi_ru) },
  { id: 'gdclub', name: 'gd-club.at.ua Clubhouse', test: e => e.sites.includes(SITE.gd_club_at_ua) },
  { id: 'gdmod', name: 'gdmod.ru Builder Shelf', test: e => e.sites.includes(SITE.gdmod_ru) },
  { id: 'giants', name: 'The Giants · 300+ tracks', test: e => total(e) >= 300 },
  { id: 'covers', name: 'Box Art Gallery', test: e => !!e.cover || e.collectionCovers.length > 0 },
  { id: 'restored', name: 'Restoration Wing', test: e => !!e.restored || !!e.original },
  { id: 'talked', name: 'Voices of the Forums', test: e => e.reviews >= 3 },
]
for (const e of exhibits) e.halls = HALLS.filter(h => h.test(e)).map(h => h.id)
const halls = HALLS.map(h => ({ id: h.id, name: h.name, count: exhibits.filter(e => e.halls.includes(h.id)).length }))

// ---------------------------------------------------------------------------------------------
// Output.

const forCatalog = exhibits.map(({ _p, allNames, ...e }) => ({ ...e, disguise: _p.disguise ?? undefined }))
fs.mkdirSync(path.join(REPO, 'public/museum'), { recursive: true })
fs.writeFileSync(
  path.join(REPO, 'public/museum/catalog.json'),
  JSON.stringify({ built: new Date().toISOString().slice(0, 10), halls, exhibits: forCatalog }),
)
fs.writeFileSync(path.join(REPO, 'public/museum/reviews.json'), JSON.stringify(reviews))
fs.writeFileSync(path.join(REPO, 'public/museum/assets.json'), JSON.stringify(assets))
fs.writeFileSync(path.join(REPO, 'public/museum/fixes.json'), JSON.stringify(fixes))
const modWords = e => (assets[e.id] ?? []).flatMap(m => [m.midlet, m.vendor, m.about, m.readme, ...m.found.map(f => f.jar), ...m.sounds.map(x => x.name)]).filter(Boolean)
const reviewWords = e => (reviews[e.id] ?? []).map(r => r.text).filter(Boolean)
fs.writeFileSync(path.join(REPO, 'public/museum/names.json'), JSON.stringify(Object.fromEntries(exhibits.map(e => [e.id, [...(e.redressed ? [] : e.allNames), ...new Set([...modWords(e), ...reviewWords(e)])].join('\n')]))))

fs.mkdirSync(A('museum'), { recursive: true })
const dossiers = exhibits.map(({ _p, ...e }) => JSON.stringify({ ...e, reviews: reviews[e.id] ?? [], mods: assets[e.id] ?? [], repairs: fixes[e.id] ?? [] }))
fs.writeFileSync(A('museum/dossiers.jsonl'), dossiers.join('\n') + '\n')

const withReviews = exhibits.filter(e => e.reviews > 0).length
console.log(`${exhibits.length} exhibits (${families.size} distinct track sets), ${posts.length} forum posts read`)
console.log(`${withReviews} with contemporary words, ${Object.keys(assets).length} with mod assets, ${exhibits.filter(e => e.cover).length} with box art, ${exhibits.filter(e => e.year).length} dated`)
console.log(halls.map(h => `${h.id} ${h.count}`).join(', '))
for (const { name, packs } of tallies) console.log(`${name}: ${packs.length} of ${exhibits.length} (${packs.map(e => `${e.id} ${e.title}`).join(', ')})`)
const tagCount = {}
for (const e of exhibits) for (const t of e.assets?.tags ?? []) tagCount[t] = (tagCount[t] ?? 0) + 1
console.log(tagCount, haveForums ? '' : 'forum texts not found: kept the quotes already in the museum')
