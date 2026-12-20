// Builds the Cartridge Museum: one exhibit per distinct track pack in the archive, with its names,
// authors, dates, cover art, geometry facts and the forum posts written about it at the time.
//
//   node archive/scripts/build_museum.mjs
//
// Reads only the archive (catalogs, verification report, repairs, covers, forum transcripts) and
// writes:
//   public/museum/catalog.json   exhibits and halls, loaded by the museum in the game
//   public/museum/reviews.json   contemporary posts per exhibit, loaded when an exhibit opens
//   archive/museum/dossiers.jsonl one line per exhibit with everything a curator needs to write a
//                                 reflection (not committed: rebuild it with this script)
// Curator notes come from archive/museum/reflections.json and are merged into the catalog.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENGINE_SCALE, engineFlags, parsePack } from '../../src/editor/mrg.ts'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const A = (...p) => path.join(REPO, 'archive', ...p)
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'))
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex')

const SOURCE_DIRS = {
  gdtr_net: 'archive/levels/gdtr_net/mrg',
  gdmod_ru: 'archive/levels/gdmod_ru/mrg',
  motofan: 'archive/forums/motofan/extracted_mrg',
  dinedi_ru: 'archive/levels/dinedi_ru/mrg',
  gd_club_at_ua: 'archive/levels/gd_club_at_ua/mrg',
  repaired: 'archive/levels/repaired',
}
const SITE = {
  codebrew: 'Codebrew Software',
  gdtr_net: 'gdtr.net',
  gdmod_ru: 'gdmod.ru',
  motofan: 'forum.motofan.ru',
  dinedi_ru: 'dinedi.ru',
  gd_club_at_ua: 'gd-club.at.ua',
}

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
    p = { sha, copies: [], valid: false, names: [], dates: [], covers: new Set(), blurbs: [], releasePosts: [], sources: new Set() }
    packs.set(sha, p)
  }
  return p
}
for (const r of report) {
  if (r.source === 'repaired') continue
  const p = packFor(r.sha256)
  p.copies.push(`${SOURCE_DIRS[r.source]}/${r.file}`)
  p.sources.add(r.source)
  p.valid ||= r.valid
}

// The two careers that ship with the game.
const STOCK = [
  { id: 'original', file: 'src/assets/levels.mrg', title: 'Gravity Defied', author: 'Codebrew Software', year: 2004 },
  { id: 'alt100', file: 'src/assets/alt-career.mrg', title: '100% Pro Career', author: null, year: null },
]
for (const s of STOCK) {
  const sha = sha256(fs.readFileSync(path.join(REPO, s.file)))
  const p = packFor(sha)
  p.stock = s
  p.valid = true
  p.copies.unshift(s.file)
  p.sources.add('codebrew')
}

// ---------------------------------------------------------------------------------------------
// Names, authors, dates and pages from each site's catalog.

const decodeEntities = s => (s ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#0?39;/g, "'")
const cleanTitle = t => decodeEntities(t).replace(/\.(jar|mrg|rar|zip)$/i, '').replace(/\s+/g, ' ').trim()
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
for (const forum of fs.readdirSync(A('forums'), { withFileTypes: true })) {
  if (!forum.isDirectory()) continue
  for (const f of fs.readdirSync(A('forums', forum.name))) {
    if (!f.endsWith('.md') || FORUM_SKIP.has(f)) continue
    const lines = fs.readFileSync(A('forums', forum.name, f), 'utf8').split('\n')
    const title = (lines[0] ?? '').replace(/^#\s*/, '').trim()
    const threadTitle = title.replace(/\s+—\s+[^—]+$/, '')
    const url = /\*\*Source URL:\*\*\s*(\S+)/.exec(lines.slice(0, 12).join('\n'))?.[1] ?? null
    let cur = null
    const thread = { forum: forum.name, title: threadTitle, url, file: `archive/forums/${forum.name}/${f}`, posts: [] }
    for (const line of lines) {
      const m = POST_RE.exec(line)
      if (m) {
        cur = { thread, n: Number(m[1]), author: m[2], dateText: m[3], date: parseDate(m[3]), id: m[4], body: [], attachments: [] }
        thread.posts.push(cur)
        posts.push(cur)
        continue
      }
      if (!cur) continue
      if (line.trim() === '---') {
        cur = null
        continue
      }
      const att = /^- `(\d+)_[^`]*`/.exec(line)
      if (att) {
        cur.attachments.push(att[1])
        continue
      }
      cur.body.push(line)
    }
  }
}
for (const p of posts) {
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

// Motofan attachments: the pack's midlet name and the post it was released in.
const motofanManifest = readJson(A('forums/motofan/extracted_mrg_manifest.json'))
const motofanPerArchive = countBy(motofanManifest, e => e.archive)
for (const e of motofanManifest) {
  const sha = e.sha256
  if (!packs.has(sha)) continue
  const attachId = /^(\d+)_/.exec(e.archive)?.[1]
  const post = attachId ? postsByAttach.get(attachId) : null
  const collection = motofanPerArchive.get(e.archive).size > 2
  const title = e.midletName || e.jarName?.replace(/\.jar$/i, '')
  addName(sha, collection
    ? { site: 'motofan', title, author: null, date: post?.date ?? null, page: post?.thread.url ?? null, collection: e.archive.replace(/^\d+_/, ''), compiler: post?.author ?? null }
    : { site: 'motofan', title, author: post?.author ?? null, date: post?.date ?? null, page: post?.thread.url ?? null })
  if (post && !collection) packs.get(sha).releasePosts.push(post)
  if (post) {
    const dl = /Кол-во скачиваний:\s*(\d+)/.exec(post.text)
    if (dl && !collection) packs.get(sha).downloads = Math.max(packs.get(sha).downloads ?? 0, Number(dl[1]))
  }
}

// ---------------------------------------------------------------------------------------------
// Geometry: what the tracks look like, to describe and draw an exhibit without loading it.

const decodeName = (() => {
  const cp = new TextDecoder('windows-1251')
  return s => {
    const bytes = Uint8Array.from(s, c => c.charCodeAt(0) & 0xff)
    return bytes.some(b => b >= 0x80) ? cp.decode(bytes) : s
  }
})()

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
const SITE_RANK = ['codebrew', 'gdtr_net', 'dinedi_ru', 'gdmod_ru', 'gd_club_at_ua', 'motofan']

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
  const leagueNames = parsed.levels.map(l => l.map(t => decodeName(t.name)))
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
  const GENERIC_TITLE = /^(levels?|gravity ?defied|gd|gravitydefied|grav[ia]ty|new|tracks?|untitled|mod|\d+)$/i
  const allTitles = [...new Set([p.stock?.title, ...names.map(n => cleanTitle(n.title))].filter(Boolean))]
  const titles = p.stock ? [p.stock.title] : [...allTitles.filter(t => !GENERIC_TITLE.test(t)), ...allTitles.filter(t => GENERIC_TITLE.test(t))]
  const okName = a => a && !/^(admin|unknown|неизвестен|-|\?)$/i.test(a)
  const authors = p.stock ? [p.stock.author].filter(Boolean) : [...new Set(names.map(n => decodeEntities(n.author?.trim())).filter(okName))]
  const compilers = p.stock ? [] : [...new Set(names.map(n => decodeEntities(n.compiler?.trim())).filter(okName))].filter(a => !authors.includes(a))
  const collections = p.stock ? [] : [...new Set(names.map(n => n.collection && cleanTitle(n.collection)).filter(Boolean))]
  const dates = [...names.map(n => n.date), ...p.releasePosts.map(r => r.date)].filter(Boolean).sort()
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
      longest: Math.max(0, ...facts.map(f => f.length)),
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

// Editions: packs that hold the very same set of tracks under another file.
const families = new Map()
for (const e of exhibits) families.set(e.family, [...(families.get(e.family) ?? []), e])
for (const e of exhibits) {
  const fam = families.get(e.family)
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
  if (e._p.stock) continue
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

function clip(text, max = 420) {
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
  if (list.length) reviews[e.id] = list
  e.reviews = list.length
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
// Unique assets: what the mods that carry each pack drew, played and coded themselves
// (archive/museum/assets.json, from extract_mod_assets.py). Images committed to the repo are served
// from there; the rest live with the JARs outside the repo and are shown only when present locally.

const assetIndex = fs.existsSync(A('museum/assets.json')) ? readJson(A('museum/assets.json')) : {}
const assets = {}
const KIND_ORDER = ['splash', 'logo', 'icon', 'background', 'menu', 'skin', 'raster', 'font', 'other']
for (const e of exhibits) {
  const mods = assetIndex[e.sha]
  if (!mods || e._p.stock) continue
  const seen = new Set()
  const out = []
  for (const m of mods) {
    const images = m.images
      .filter(i => !seen.has(i.sha256) && seen.add(i.sha256))
      .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
      .map(i => ({ name: i.name, kind: i.kind, w: i.w, h: i.h, src: i.repo ?? `mod_assets/${m.key}/${i.name}` }))
    if (!images.length && !m.sounds.length && !m.classes) continue
    out.push({ site: SITE[{ gd_club: 'gd_club_at_ua', dinedi: 'dinedi_ru', gamestyle: 'gamestyle' }[m.site]] ?? m.site, midlet: m.midlet, jar: m.jar.split('!').pop(), images, sounds: m.sounds, classes: m.classes })
  }
  if (!out.length) continue
  assets[e.id] = out
  const all = out.flatMap(m => m.images)
  // Label art only from a JAR that is clearly this pack's own: the only one carrying it, or one whose
  // name shares a word with the exhibit's titles. Repacks put their own splash on other people's tracks.
  const words = new Set([e.title, ...e.aka].flatMap(t => norm(t).trim().split(' ')).filter(w => w.length >= 3 && !STOP.has(w)))
  const own = out.filter(m => out.length === 1 || norm(`${m.midlet ?? ''} ${m.jar}`).trim().split(' ').some(w => words.has(w)))
  const ownImages = own.flatMap(m => m.images)
  const label = ownImages.find(i => i.kind === 'splash') ?? ownImages.find(i => i.kind === 'logo')
  e.assets = { images: all.length, skins: all.filter(i => i.kind === 'skin').length, sounds: out.reduce((n, m) => n + m.sounds.length, 0), classes: Math.max(...out.map(m => m.classes)), label: label?.src ?? null }
}

// ---------------------------------------------------------------------------------------------
// Halls and fame.

for (const e of exhibits) {
  e.fame = Math.round(((e.assets ? 1 : 0) + e.sites.length * 3 + Math.min(e.copies, 12) + e.reviews * 2 + (e.editions > 1 ? 2 : 0) + (e.cover ? 1 : 0)) * 10) / 10
}
const reflections = fs.existsSync(A('museum/reflections.json')) ? readJson(A('museum/reflections.json')) : {}
for (const e of exhibits) {
  const r = reflections[e.id]
  e.note = r && typeof r.note === 'string' ? { text: r.note, by: r.by ?? null, verdict: r.verdict ?? null } : null
}

exhibits.sort((a, b) => (a._p.stock ? -1 : 0) - (b._p.stock ? -1 : 0) || b.fame - a.fame || (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title))
const total = e => e.counts[0] + e.counts[1] + e.counts[2]
const famous = new Set(exhibits.filter(e => !e._p.stock).slice(0, 48).map(e => e.id))
const HALLS = [
  { id: 'codebrew', name: 'The Codebrew Cartridge', test: e => !!e._p.stock },
  { id: 'featured', name: 'Featured · widely recognised', test: e => famous.has(e.id) },
  { id: 'assets', name: 'Art & Sound · unique assets', test: e => !!e.assets && (e.assets.images > 0 || e.assets.sounds > 0) },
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

const forCatalog = exhibits.map(({ _p, allNames, ...e }) => e)
fs.mkdirSync(path.join(REPO, 'public/museum'), { recursive: true })
fs.writeFileSync(
  path.join(REPO, 'public/museum/catalog.json'),
  JSON.stringify({ built: new Date().toISOString().slice(0, 10), halls, exhibits: forCatalog }),
)
fs.writeFileSync(path.join(REPO, 'public/museum/reviews.json'), JSON.stringify(reviews))
fs.writeFileSync(path.join(REPO, 'public/museum/assets.json'), JSON.stringify(assets))
fs.writeFileSync(path.join(REPO, 'public/museum/names.json'), JSON.stringify(Object.fromEntries(exhibits.map(e => [e.id, e.allNames.join('\n')]))))

fs.mkdirSync(A('museum'), { recursive: true })
const dossiers = exhibits.map(({ _p, ...e }) => JSON.stringify({ ...e, reviews: reviews[e.id] ?? [], assets: assets[e.id] ?? [] }))
fs.writeFileSync(A('museum/dossiers.jsonl'), dossiers.join('\n') + '\n')

const withReviews = exhibits.filter(e => e.reviews > 0).length
console.log(`${exhibits.length} exhibits (${families.size} distinct track sets), ${posts.length} forum posts read`)
console.log(`${withReviews} with contemporary words, ${Object.keys(assets).length} with unique assets, ${exhibits.filter(e => e.cover).length} with box art, ${exhibits.filter(e => e.year).length} dated`)
console.log(halls.map(h => `${h.id} ${h.count}`).join(', '))
