// File access for the track editor (builder.sh): lists, reads and writes .mrg packs on disk.
// Mounted on the Vite dev server under /__editor/. Only .mrg files inside the known roots are served,
// and only the workspace root can be written.
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Plugin } from 'vite'

export interface EditorRoot {
  id: string
  label: string
  dir: string
  writable: boolean
}

export function editorRoots(repoDir: string): EditorRoot[] {
  const workspace = process.env.GD_EDITOR_DIR !== undefined && process.env.GD_EDITOR_DIR !== '' ? path.resolve(process.env.GD_EDITOR_DIR) : path.join(repoDir, 'tracks')
  return [
    { id: 'workspace', label: 'My tracks', dir: workspace, writable: true },
    { id: 'builtin', label: 'Built-in packs', dir: path.join(repoDir, 'src/assets'), writable: false },
    { id: 'archive', label: 'Archive', dir: path.join(repoDir, 'archive/levels'), writable: false },
  ]
}

const MAX_PACK_BYTES = 16 * 1024 * 1024

function listMrg(dir: string): { path: string; size: number; mtime: number }[] {
  const out: { path: string; size: number; mtime: number }[] = []
  const walk = (rel: string) => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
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

/** The absolute path of `rel` inside `root`, or null if it escapes the root or is not an .mrg file. */
export function resolveInRoot(root: EditorRoot, rel: string): string | null {
  if (rel === '' || rel.includes('\0') || !rel.toLowerCase().endsWith('.mrg')) return null
  const abs = path.resolve(root.dir, rel)
  const base = path.resolve(root.dir) + path.sep
  return abs.startsWith(base) ? abs : null
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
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

export function editorMiddleware(repoDir: string) {
  const roots = editorRoots(repoDir)
  fs.mkdirSync(roots[0].dir, { recursive: true })

  return async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith('/__editor/')) {
      next()
      return
    }
    // The game's dev server listens on the LAN; disk access is for this machine only.
    const remote = req.socket.remoteAddress ?? ''
    if (!(remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1')) {
      send(res, 403, { error: 'The track editor file API only answers this machine' })
      return
    }
    try {
      if (url.pathname === '/__editor/roots' && req.method === 'GET') {
        send(res, 200, roots.map((r) => ({ id: r.id, label: r.label, dir: r.dir, writable: r.writable, files: listMrg(r.dir) })))
        return
      }
      if (url.pathname === '/__editor/file') {
        const root = roots.find((r) => r.id === url.searchParams.get('root'))
        const abs = root === undefined ? null : resolveInRoot(root, url.searchParams.get('path') ?? '')
        if (root === undefined || abs === null) {
          send(res, 400, { error: 'Unknown root or not an .mrg path inside it' })
          return
        }
        if (req.method === 'GET') {
          if (!fs.existsSync(abs)) {
            send(res, 404, { error: 'No such file' })
            return
          }
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/octet-stream')
          res.end(fs.readFileSync(abs))
          return
        }
        if (req.method === 'PUT') {
          // A custom header can't be sent cross-origin without a CORS preflight, which this server never grants.
          if (req.headers['x-gd-editor'] !== '1') {
            send(res, 403, { error: 'Missing X-GD-Editor header' })
            return
          }
          if (!root.writable) {
            send(res, 403, { error: `${root.label} is read-only: save a copy to My tracks` })
            return
          }
          const body = await readBody(req)
          if (body.length < 12) {
            send(res, 400, { error: 'Pack is too short' })
            return
          }
          fs.mkdirSync(path.dirname(abs), { recursive: true })
          // Like the original editor, the previous version is kept beside it as .old.
          if (fs.existsSync(abs)) fs.copyFileSync(abs, `${abs}.old`)
          const tmp = `${abs}.tmp-${process.pid}`
          fs.writeFileSync(tmp, body)
          fs.renameSync(tmp, abs)
          send(res, 200, { ok: true, path: path.relative(root.dir, abs), size: body.length })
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
