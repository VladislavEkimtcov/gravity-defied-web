#!/usr/bin/env node
/**
 * Archive the gd-club.at.ua (uCoz "Клуб Gravity Defied TR") file catalog.
 *
 * The desktop template hides download links behind "register or login" and the
 * site owner closed registration after switching to a paid uCoz plan. However,
 * the legacy PDA/WAP template at /pda/... renders the real download links
 * (/load/0-0-0-{entryId}-{slot}) to anonymous guests, and those URLs 301-redirect
 * to the unauthenticated /_ld/{bucket}/... storage files. This script crawls the
 * public PDA category listings, harvests entry metadata + download links, and
 * saves every binary with SHA-256 into archive/levels/gd_club_at_ua/.
 *
 * No authentication bypass is involved: every URL fetched is publicly served
 * to guests; the desktop template simply chooses not to render the links.
 *
 * Usage:
 *   node archive/scripts/archive_gd_club.mjs [--limit N] [--delay-ms 900]
 *        [--screenshots] [--rescan] [--out archive/levels/gd_club_at_ua]
 *
 *   --limit N       test run: only archive the first N entries found
 *   --delay-ms MS   politeness delay between HTTP requests (default 900)
 *   --screenshots   also fetch desktop entry pages and download screenshot PNGs
 *   --rescan        re-fetch every PDA page (e.g. after a parser fix) and merge
 *                   newly discovered links; files already on disk are reused
 *   --out DIR       output directory (default archive/levels/gd_club_at_ua)
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ARCHIVE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE = 'https://gd-club.at.ua'
const CATEGORIES = [2, 3, 4, 5] // mods, editors, programs, other
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

// ---- CLI ----
const argv = process.argv.slice(2)
function argValue(flag, fallback) {
  const i = argv.indexOf(flag)
  return i !== -1 && argv[i + 1] !== undefined ? argv[i + 1] : fallback
}
const LIMIT = Number(argValue('--limit', 0)) || 0
const DELAY_MS = Number(argValue('--delay-ms', 900)) || 900
const SCREENSHOTS = argv.includes('--screenshots')
const RESCAN = argv.includes('--rescan')
const OUT_DIR = path.resolve(
  ARCHIVE_ROOT,
  argValue('--out', path.join('levels', 'gd_club_at_ua')),
)
const FILES_DIR = path.join(OUT_DIR, 'files')
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json')

fs.mkdirSync(FILES_DIR, { recursive: true })

// ---- tiny cookie jar (uCoz sets a per-download guest cookie: {site}ldLds) ----
const cookies = new Map()
function cookieHeader() {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}
function storeCookies(res) {
  const raw = res.headers.getSetCookie?.() ?? []
  for (const line of raw) {
    const [pair] = line.split(';')
    const eq = pair.indexOf('=')
    if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** GET a URL as a guest; retries with backoff on throttling and dropped connections. */
async function guestFetch(url, { asBinary = false, maxTries = 6 } = {}) {
  for (let attempt = 1; ; attempt++) {
    let res
    try {
      res = await fetch(url, {
        headers: { 'user-agent': UA, ...(cookieHeader() ? { cookie: cookieHeader() } : {}) },
        redirect: 'follow',
      })
    } catch (e) {
      // The aging uCoz frontend occasionally drops connections mid-response.
      if (attempt >= maxTries) throw e
      await sleep(DELAY_MS * 2 ** attempt)
      continue
    }
    storeCookies(res)
    const type = res.headers.get('content-type') ?? ''
    if (res.ok && asBinary && type.includes('text/html')) {
      // The /load/0-0-0-* endpoint occasionally serves an HTML interstitial to
      // throttled guests; back off and retry.
      await res.arrayBuffer() // drain
      if (attempt >= maxTries) throw new Error(`throttled (HTML) after ${maxTries} tries: ${url}`)
      await sleep(DELAY_MS * 2 ** attempt)
      continue
    }
    if (!res.ok && res.status !== 404) {
      if (attempt >= maxTries) throw new Error(`HTTP ${res.status} after ${maxTries} tries: ${url}`)
      await sleep(DELAY_MS * 2 ** attempt)
      continue
    }
    return { res, url: res.url, type, ok: res.ok, status: res.status }
  }
}

async function getText(url) {
  const { res, ok, status } = await guestFetch(url)
  if (!ok) return status === 404 ? null : ''
  return await res.text()
}

const decodeEntities = (s) =>
  s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')

// ---- crawling ----

/** Collect all entry URLs from the PDA category listings (paginated /pda/load/{cat}-{page}). */
async function collectEntries() {
  const entries = [] // { id, category, pdaUrl }
  const seen = new Set()
  for (const cat of CATEGORIES) {
    for (let page = 1; ; page++) {
      const html = await getText(`${BASE}/pda/load/${cat}-${page}`)
      await sleep(DELAY_MS)
      if (html === null || html === '') break
      // Listing hrefs are plain /load/{cat}-1-0-{id} (desktop form); the PDA
      // form is constructed explicitly since only it renders download links.
      const links = [
        ...html.matchAll(/href="(?:https?:\/\/[^"]*?)?\/load\/(\d+)-1-0-(\d+)"/g),
      ]
      const fresh = links.filter((m) => !seen.has(m[2]))
      if (fresh.length === 0) break
      for (const m of fresh) {
        seen.add(m[2])
        entries.push({
          id: Number(m[2]),
          category: Number(m[1]),
          pdaUrl: `${BASE}/pda/load/${m[1]}-1-0-${m[2]}`,
        })
      }
      process.stdout.write(`\r[crawl] cat ${cat} page ${page}: ${entries.length} entries total   `)
    }
  }
  process.stdout.write('\n')
  return entries
}

/** Parse one PDA entry page into metadata + download links. */
const FILE_EXT_RE = /\.(jar|jad|zip|rar|7z|thm|exe|sis|sisx|mrp|apk)(?:[?#]|$)/i
const NAV_HOSTS = new Set([
  'gd-club.ru',
  'counter.yadro.ru',
  'www.liveinternet.ru',
  'liveinternet.ru',
  'gdtop.ru',
  'c.gdtop.ru',
  'counter.rambler.ru',
  'top100-images.rambler.ru',
  'www.cy-pr.com',
])

function parseEntry(html, id) {
  const title = html.match(/<b>([^<]+)<\/b>\s*<hr\s*\/>/)?.[1]?.trim() ?? null
  const author = html.match(/<b>Автор:<\/b>\s*([^<]*)/)?.[1]?.trim() ?? null
  const levels = html.match(/<b>Уровни:<\/b>\s*([^<]*)/)?.[1]?.trim() ?? null

  // Catalog download block: <a href="/load/0-0-0-312-20">JAR;</a>  (369.0 Kb)
  // The third segment varies (0 = uploaded file, 1 = remote-URL file), e.g. /load/0-0-1-5-20.
  const downloads = [
    ...html.matchAll(/<a\s+href="(\/load\/0-0-\d+-\d+-\d+)"[^>]*>([^<]*)<\/a>([^<]*)/gi),
  ].map((m) => ({
    link: `${BASE}${m[1]}`,
    label: decodeEntities(m[2].replace(/;\s*$/, '').trim()),
    sizeHint: m[3].match(/\(([^)]*)\)/)?.[1]?.trim() ?? null,
  }))

  // Every anchor on the page (case-insensitive: 2008-era description bodies use
  // uppercase <A HREF>), classified. Same-host static file links in the
  // description body (e.g. http://gd-club.at.ua/mods/Foo.jar from the pre-uCoz
  // era) are downloadable; foreign hosts are kept as provenance metadata.
  const inlineFiles = []
  const external = []
  for (const m of html.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/gi)) {
    const href = m[1]
    const label = decodeEntities(m[2].trim())
    if (href.startsWith('/load/') || href.startsWith('/pda/') || href.startsWith('javascript')) continue
    let url
    try {
      url = new URL(href, `${BASE}/`)
    } catch {
      continue
    }
    if (url.hostname === 'gd-club.at.ua') {
      if (FILE_EXT_RE.test(url.pathname) && !url.pathname.startsWith('/load/')) {
        inlineFiles.push({ url: url.href, label: label || path.basename(url.pathname) })
      }
      continue
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
    if (NAV_HOSTS.has(url.hostname)) continue
    if (label.length > 0) external.push({ url: url.href, label })
  }

  return {
    id,
    title: title && decodeEntities(title),
    author,
    levels,
    downloads,
    inlineFiles,
    external,
  }
}

/** Optional: pull the screenshot URL from the desktop entry page (public for guests). */
async function fetchScreenshot(entryUrl) {
  // Must be fetched WITHOUT the session cookie jar: any /pda/ visit sets a
  // 2gd-clubpda=1 cookie that makes uCoz serve the PDA template for every URL
  // — including this desktop one — and the PDA template has no screenshot link.
  let res
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(entryUrl, { headers: { 'user-agent': UA }, redirect: 'follow' })
      break
    } catch (e) {
      if (attempt >= 4) return null
      await sleep(DELAY_MS * 2 ** attempt)
    }
  }
  if (!res.ok) return null
  const html = await res.text()
  await sleep(DELAY_MS)
  return html.match(/href="(\/_ld\/[^"]+\.png)"/)?.[1] ?? null
}

function safeName(s) {
  return s.replace(/[^\p{L}\p{N}._ -]+/gu, '_').slice(0, 80)
}

/** Download a catalog link (/load/0-0-*) or direct file URL; reuses files already on disk. */
async function downloadFile(link, id) {
  // Direct file URLs (inline /mods/... links): reuse the copy on disk if present.
  let direct = null
  try {
    const u = new URL(link)
    if (!/\/load\/0-0-\d+-\d+-\d+$/.test(u.pathname)) direct = u
  } catch {
    /* catalog path form */
  }
  if (direct) {
    const guess = `${id}_${safeName(path.basename(direct.pathname))}`
    const guessPath = path.join(FILES_DIR, guess)
    if (fs.existsSync(guessPath)) {
      const buf = fs.readFileSync(guessPath)
      return {
        link,
        storageUrl: link,
        file: `files/${guess}`,
        size: buf.length,
        sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      }
    }
  }
  const { res, url, type, ok } = await guestFetch(link, { asBinary: false })
  await sleep(DELAY_MS)
  if (!ok) return { link, error: `HTTP ${res.status}`, ...(url !== link ? { storageUrl: url } : {}) }
  let binaryRes = res
  if (type.includes('text/html')) {
    // uCoz wraps executable downloads in a virus-warning confirmation page;
    // confirm via the session token form to receive the real file.
    const text = await res.text()
    const ses = text.match(/name="ses"\s+value="([^"]+)"/)?.[1]
    if (!ses) return { link, error: 'HTML response (throttled or unsupported)' }
    const post = await fetch(url, {
      method: 'POST',
      body: new URLSearchParams({ ses }),
      headers: { 'user-agent': UA, ...(cookieHeader() ? { cookie: cookieHeader() } : {}) },
      redirect: 'follow',
    })
    storeCookies(post)
    await sleep(DELAY_MS)
    if (!post.ok) return { link, storageUrl: url, error: `HTTP ${post.status} after exe confirmation` }
    if ((post.headers.get('content-type') ?? '').includes('text/html')) {
      return { link, storageUrl: url, error: 'HTML after exe confirmation' }
    }
    binaryRes = post
  }
  const buf = Buffer.from(await binaryRes.arrayBuffer())
  if (buf.length === 0) return { link, error: 'empty body' }
  const storeName = path.basename(new URL(url).pathname) // e.g. 312_gravitydef_7f1r.jar
  const outName = `${id}_${safeName(storeName)}`
  fs.writeFileSync(path.join(FILES_DIR, outName), buf)
  return {
    link,
    storageUrl: url,
    file: `files/${outName}`,
    size: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  }
}

// ---- main ----
async function main() {
  console.log(`[gd-club.at.ua archiver] out=${path.relative(ARCHIVE_ROOT, OUT_DIR)} delay=${DELAY_MS}ms`)
  let manifest = { entries: [] }
  if (fs.existsSync(MANIFEST_PATH)) {
    try {
      manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    } catch {
      /* start fresh */
    }
  }
  // With --screenshots, complete entries lacking a screenshot record are still
  // pending (they get backfilled rather than re-downloaded).
  const doneIds = new Set(
    manifest.entries
      .filter((e) => e.complete && (!SCREENSHOTS || e.screenshot))
      .map((e) => e.id),
  )

  const entries = await collectEntries()
  console.log(`[crawl] ${entries.length} entries discovered (categories ${CATEGORIES.join(', ')})`)

  const todo = RESCAN ? entries : entries.filter((e) => !doneIds.has(e.id))
  const queue = LIMIT > 0 ? todo.slice(0, LIMIT) : todo
  console.log(
    `[plan] ${RESCAN ? 'rescan: re-fetching all PDA pages, downloading only missing files' : `${doneIds.size} already archived, ${queue.length} to fetch this run`}`,
  )

  let archived = 0
  for (const entry of queue) {
    const prior = manifest.entries.find((e) => e.id === entry.id)

    // Fast path: complete entry missing only its screenshot (cookie-jar bug in
    // earlier runs made every desktop page render as PDA, hiding the links).
    if (prior?.complete && SCREENSHOTS && !prior.screenshot) {
      const shot = await fetchScreenshot(`${BASE}/load/${entry.category}-1-0-${entry.id}`)
      if (shot) {
        const rec = await downloadFile(`${BASE}${shot}`, entry.id).catch((e) => ({ error: String(e) }))
        prior.screenshot = rec.error
          ? { url: `${BASE}${shot}`, error: rec.error }
          : { url: `${BASE}${shot}`, file: rec.file, sha256: rec.sha256 }
      } else {
        prior.screenshot = { error: 'no screenshot on desktop page' }
      }
      fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2))
      archived++
      console.log(
        `[${archived}/${queue.length}] #${entry.id} ${prior.title ?? '?'} -> screenshot ${prior.screenshot.file ?? prior.screenshot.error}`,
      )
      continue
    }

    const html = await getText(entry.pdaUrl)
    await sleep(DELAY_MS)
    if (html === null || html === '') {
      const priorUnavailable = manifest.entries.find((e) => e.id === entry.id)
      if (!priorUnavailable) {
        manifest.entries.push({
          id: entry.id,
          category: entry.category,
          pdaUrl: entry.pdaUrl,
          error: 'entry page unavailable',
          complete: false,
        })
      }
      continue
    }
    const meta = parseEntry(html, entry.id)
    const record = prior ?? {
      id: entry.id,
      files: [],
      externalLinks: [],
      complete: true,
    }
    record.id = entry.id
    record.category = entry.category
    record.pdaUrl = entry.pdaUrl
    record.title = meta.title ?? record.title ?? null
    record.author = meta.author ?? record.author ?? null
    record.levels = meta.levels ?? record.levels ?? null
    record.files = record.files ?? []
    record.externalLinks = meta.external
    delete record.error
    // Drop anonymous error stubs from earlier runs and failed records for
    // links that have since succeeded.
    record.files = record.files.filter((f) => f.link || !f.error)
    const okLinks = new Set(record.files.filter((f) => !f.error && f.link).map((f) => f.link))
    record.files = record.files.filter((f) => !f.error || !okLinks.has(f.link))

    // Catalog download links + inline same-host files, skipping ones already
    // recorded (rescan) and byte-identical duplicates.
    const knownLinks = new Set(record.files.map((f) => f.link))
    const knownShas = new Set(record.files.map((f) => f.sha256).filter(Boolean))
    const candidates = [
      ...meta.downloads.map((d) => ({ link: d.link, label: d.label, sizeHint: d.sizeHint })),
      ...meta.inlineFiles.map((f) => ({ link: f.url, label: `inline: ${f.label}`, sizeHint: null })),
    ]
    for (const dl of candidates) {
      if (knownLinks.has(dl.link)) continue
      const rec = await downloadFile(dl.link, entry.id).catch((e) => ({ link: dl.link, error: String(e) }))
      if (!rec.error && knownShas.has(rec.sha256)) {
        console.log(`         #${entry.id} skip byte-identical ${dl.link}`)
        continue
      }
      if (!rec.error) knownShas.add(rec.sha256)
      record.files.push({ label: dl.label, sizeHint: dl.sizeHint, ...rec })
    }

    if (SCREENSHOTS && !record.screenshot) {
      const shot = await fetchScreenshot(`${BASE}/load/${entry.category}-1-0-${entry.id}`)
      if (shot) {
        const rec = await downloadFile(`${BASE}${shot}`, entry.id).catch((e) => ({ error: String(e) }))
        record.screenshot = rec.error
          ? { url: `${BASE}${shot}`, error: rec.error }
          : { url: `${BASE}${shot}`, file: rec.file, sha256: rec.sha256 }
      } else {
        record.screenshot = { error: 'no screenshot on desktop page' }
      }
    }

    record.complete = record.files.length > 0 && record.files.every((f) => !f.error)
    if (record.files.length === 0 && record.externalLinks.length === 0) {
      record.complete = false
      record.error = 'no download links rendered (file likely deleted from catalog)'
    }

    manifest.entries = manifest.entries.filter((e) => e.id !== entry.id)
    manifest.entries.push(record)
    manifest.entries.sort((a, b) => a.id - b.id)
    manifest.generatedAtUtc = new Date().toISOString()
    manifest.source = {
      site: 'https://gd-club.at.ua',
      method:
        'uCoz PDA template (/pda/...) renders guest-visible download links /load/0-0-{n}-{id}-{slot} that redirect to unauthenticated /_ld/ storage files; inline /mods/... static links harvested from description bodies',
      registrationClosed: true,
    }
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2))

    archived++
    const first = record.files[0]
    console.log(
      `[${archived}/${queue.length}] #${entry.id} ${record.title ?? '?'} -> ${
        first?.file ?? first?.error ?? record.error ?? '(no files)'
      } (${record.files.length} file${record.files.length === 1 ? '' : 's'})`,
    )
  }

  const withFiles = manifest.entries.filter((e) => e.files?.length)
  const totalBytes = manifest.entries.reduce(
    (n, e) => n + (e.files ?? []).reduce((m, f) => m + (f.size ?? 0), 0),
    0,
  )
  console.log(
    `\n[done] ${archived} archived this run; manifest has ${manifest.entries.length} entries, ` +
      `${withFiles.length} with files, ${(totalBytes / 1024 / 1024).toFixed(1)} MiB total.`,
  )
  console.log(`[done] manifest: ${path.relative(ARCHIVE_ROOT, MANIFEST_PATH)}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
