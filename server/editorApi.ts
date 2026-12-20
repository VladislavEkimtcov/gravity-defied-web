// File access for the track editor (builder.sh): lists, reads, writes and searches .mrg packs on disk.
// Mounted on the Vite dev server under /__editor/. Only .mrg files inside the known roots are served,
// only the workspace (and its autosave folder) can be written, and only the editor's own page may ask.
import crypto from 'node:crypto'
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Plugin } from 'vite'
import { NAME_MAX_BYTES, decodeBytes, parsePack } from '../src/editor/mrg.ts'

export interface EditorRoot {
  id: string
  label: string
  dir: string
  writable: boolean
  /** Keep timestamped backups of files this root overwrites. */
  backups: boolean
}

export function editorRoots(repoDir: string): EditorRoot[] {
  const env = process.env.GD_EDITOR_DIR
  const workspace = env !== undefined && env !== '' ? path.resolve(env) : path.join(repoDir, 'tracks')
  return [
    { id: 'workspace', label: 'My tracks', dir: workspace, writable: true, backups: true },
    { id: 'autosave', label: 'Autosaves', dir: path.join(workspace, '.autosave'), writable: true, backups: false },
    { id: 'builtin', label: 'Built-in packs', dir: path.join(repoDir, 'src/assets'), writable: false, backups: false },
    { id: 'archive', label: 'Archive', dir: path.join(repoDir, 'archive/levels'), writable: false, backups: false },
  ]
}

const MAX_PACK_BYTES = 16 * 1024 * 1024
const BACKUPS_KEPT = 10

export interface FileInfo {
  path: string
  size: number
  mtime: number
}

/** .mrg files under `dir`, skipping dot folders (backups, autosaves). */
export function listMrg(dir: string): FileInfo[] {
  const out: FileInfo[] = []
  const walk = (rel: string) => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue
      const r = rel === '' ? e.name : `${rel}/${e.name}`
      if (e.isDirectory()) walk(r)
      else if (e.isFile() && e.name.toLowerCase().endsWith('.mrg')) {
        const st = fs.statSync(path.join(dir, r))
        out.push({ path: r, size: st.size, mtime: st.mtimeMs })
      }
    }
  }
  walk('')
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

/** The absolute path of `rel` inside `root`, or null if it escapes the root, enters a dot folder or is not an .mrg file. */
export function resolveInRoot(root: EditorRoot, rel: string): string | null {
  if (rel === '' || rel.includes('\0') || !rel.toLowerCase().endsWith('.mrg')) return null
  if (rel.split(/[/\\]/).some((part) => part.startsWith('.'))) return null
  const abs = path.resolve(root.dir, rel)
  const base = path.resolve(root.dir) + path.sep
  return abs.startsWith(base) ? abs : null
}

/** A file at `abs` or one whose name differs only in case (macOS and Windows disks ignore case). */
function existingCaseInsensitive(abs: string): string | null {
  let names: string[]
  try {
    names = fs.readdirSync(path.dirname(abs))
  } catch {
    return null
  }
  const exact = names.find((n) => n === path.basename(abs))
  if (exact !== undefined) return abs
  const want = path.basename(abs).toLowerCase()
  const hit = names.find((n) => n.toLowerCase() === want)
  return hit === undefined ? null : path.join(path.dirname(abs), hit)
}

/**
 * Copies the file about to be overwritten into .backups/<path>/: the first version ever seen is kept as
 * original.mrg, and the last BACKUPS_KEPT versions as <time>.mrg.
 */
function backUp(root: EditorRoot, abs: string): void {
  const rel = path.relative(root.dir, abs)
  const dir = path.join(root.dir, '.backups', rel)
  fs.mkdirSync(dir, { recursive: true })
  const original = path.join(dir, 'original.mrg')
  if (!fs.existsSync(original)) fs.copyFileSync(abs, original)
  fs.copyFileSync(abs, path.join(dir, `${new Date().toISOString().replaceAll(':', '-')}.mrg`))
  const old = fs
    .readdirSync(dir)
    .filter((n) => n !== 'original.mrg' && n.endsWith('.mrg'))
    .sort()
  for (const n of old.slice(0, Math.max(0, old.length - BACKUPS_KEPT))) fs.rmSync(path.join(dir, n))
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_PACK_BYTES) {
        reject(new Error('Pack is too large'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/**
 * Only the editor's own page may use the API. Vite's default CORS answers preflights from any
 * localhost origin, so the checks are made here: browsers send Sec-Fetch-Site and Origin, which a
 * page can't forge. Requests without them (curl, scripts on this machine) are allowed.
 */
export function isSameOrigin(req: IncomingMessage): boolean {
  const site = req.headers['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false
  const origin = req.headers.origin
  if (origin !== undefined) {
    try {
      if (new URL(origin).host !== req.headers.host) return false
    } catch {
      return false
    }
  }
  return true
}

function isLoopback(req: IncomingMessage): boolean {
  const remote = req.socket.remoteAddress ?? ''
  return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
}

interface NameIndexEntry {
  mtime: number
  names: string[][]
}

/** Track names of a pack, read from its directory only, in both encodings fan packs used. */
function packNames(abs: string, cache: Map<string, NameIndexEntry>, mtime: number): string[][] {
  const hit = cache.get(abs)
  if (hit !== undefined && hit.mtime === mtime) return hit.names
  const names: string[][] = [[], [], []]
  try {
    const bytes = fs.readFileSync(abs)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let p = 0
    for (let level = 0; level < 3; ++level) {
      const count = view.getInt32(p)
      p += 4
      if (count < 0 || count > 10000) break
      for (let i = 0; i < count; ++i) {
        p += 4
        const start = p
        while (p < bytes.length && p - start < NAME_MAX_BYTES && bytes[p] !== 0) ++p
        const raw = bytes.subarray(start, p)
        names[level].push(`${decodeBytes(raw, 'cp1252')}\u0000${decodeBytes(raw, 'cp1251')}`.replaceAll('_', ' '))
        if (p - start < NAME_MAX_BYTES) ++p
      }
    }
  } catch {
    /* a damaged directory: whatever was read */
  }
  cache.set(abs, { mtime, names })
  return names
}

export function editorMiddleware(repoDir: string) {
  const roots = editorRoots(repoDir)
  fs.mkdirSync(roots[0].dir, { recursive: true })
  const nameCache = new Map<string, NameIndexEntry>()

  return async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith('/__editor/')) {
      next()
      return
    }
    // The game's dev server listens on the LAN; disk access is for this machine only.
    if (!isLoopback(req)) {
      send(res, 403, { error: 'The track editor file API only answers this machine' })
      return
    }
    if (!isSameOrigin(req)) {
      send(res, 403, { error: 'The track editor file API only answers the editor page' })
      return
    }
    try {
      if (url.pathname === '/__editor/roots' && req.method === 'GET') {
        send(res, 200, roots.map((r) => ({ id: r.id, label: r.label, dir: r.dir, writable: r.writable, files: listMrg(r.dir) })))
        return
      }
      if (url.pathname === '/__editor/search' && req.method === 'GET') {
        const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
        const hits: { root: string; path: string; level: number; index: number; name: string }[] = []
        if (q.length >= 2) {
          outer: for (const root of roots) {
            for (const f of listMrg(root.dir)) {
              const names = packNames(path.join(root.dir, f.path), nameCache, f.mtime)
              for (let level = 0; level < 3; ++level) {
                for (const [index, both] of (names[level] ?? []).entries()) {
                  if (!both.toLowerCase().includes(q)) continue
                  const [w1252, w1251] = both.split('\u0000')
                  hits.push({ root: root.id, path: f.path, level, index, name: w1251.toLowerCase().includes(q) && !w1252.toLowerCase().includes(q) ? w1251 : w1252 })
                  if (hits.length >= 300) break outer
                }
              }
            }
          }
        }
        send(res, 200, hits)
        return
      }
      if (url.pathname === '/__editor/file') {
        const root = roots.find((r) => r.id === url.searchParams.get('root'))
        const abs = root === undefined ? null : resolveInRoot(root, url.searchParams.get('path') ?? '')
        if (root === undefined || abs === null) {
          send(res, 400, { error: 'Unknown root, or not an .mrg path inside it' })
          return
        }
        if (req.method === 'GET') {
          if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
            send(res, 404, { error: 'No such file' })
            return
          }
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/octet-stream')
          res.setHeader('Cache-Control', 'no-store')
          res.end(fs.readFileSync(abs))
          return
        }
        if (req.method === 'PUT') {
          if (req.headers['x-gd-editor'] !== '1') {
            send(res, 403, { error: 'Missing X-GD-Editor header' })
            return
          }
          if (!root.writable) {
            send(res, 403, { error: `${root.label} is read-only: save a copy to My tracks` })
            return
          }
          const body = await readBody(req)
          try {
            const { warnings } = parsePack(new Uint8Array(body.buffer, body.byteOffset, body.byteLength))
            if (warnings.length > 0) throw new Error(warnings[0])
          } catch (error) {
            send(res, 400, { error: `Not a valid pack: ${error instanceof Error ? error.message : String(error)}` })
            return
          }
          const existing = existingCaseInsensitive(abs)
          // "If-None-Match: *" means create only: answer 412 when the file (in any letter case) exists.
          if (req.headers['if-none-match'] === '*' && existing !== null) {
            send(res, 412, { error: 'exists', path: path.relative(root.dir, existing) })
            return
          }
          const target = existing ?? abs
          fs.mkdirSync(path.dirname(target), { recursive: true })
          if (existing !== null && root.backups && fs.statSync(existing).isFile()) backUp(root, existing)
          const tmp = `${target}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`
          fs.writeFileSync(tmp, body)
          fs.renameSync(tmp, target)
          send(res, 200, { ok: true, path: path.relative(root.dir, target), size: body.length })
          return
        }
      }
      send(res, 404, { error: 'Unknown editor endpoint' })
    } catch (error) {
      send(res, 500, { error: error instanceof Error ? error.message : String(error) })
    }
  }
}

export function editorPlugin(repoDir: string): Plugin {
  return {
    name: 'gd-track-editor',
    configureServer(server) {
      const handle = editorMiddleware(repoDir)
      server.middlewares.use((req, res, next) => void handle(req, res, next))
    },
  }
}
