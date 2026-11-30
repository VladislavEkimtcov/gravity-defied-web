// "Sharing" support for the launcher: the addresses other devices can open, and a source zip.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { SHARE_INFO_PATH, SOURCE_ZIP_PATH, type ShareInfo } from '../src/mp/protocol.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ZIP_ROOT = 'gravity-defied-web'

/** RFC 1918, CGNAT (100.64/10, used by Tailscale and carriers) and link-local. */
export function isPrivateIPv4(ip: string): boolean {
  const p = ip.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  const [a, b] = p
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
}

export function getShareInfo(port: number, ifaces = networkInterfaces()): ShareInfo {
  const lan: string[] = []
  const internet: string[] = []
  for (const list of Object.values(ifaces)) {
    for (const a of list ?? []) {
      if (a.internal || a.family !== 'IPv4' || a.address.startsWith('169.254.')) continue
      const url = `http://${a.address}:${port}/`
      const bucket = isPrivateIPv4(a.address) ? lan : internet
      if (!bucket.includes(url)) bucket.push(url)
    }
  }
  return { lan, internet, port }
}

// --- source zip ------------------------------------------------------------------

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'dist-ssr', 'target', '.idea', '.vscode', '.claude'])

/** Never ship local secrets or editor state, whatever the file list says. */
function isShareable(rel: string): boolean {
  const parts = rel.split('/')
  if (parts.some((p) => SKIP_DIRS.has(p))) return false
  const base = parts[parts.length - 1]
  return !(base.startsWith('.env') || base.endsWith('.local') || base.includes('.local.') || base === '.DS_Store' || base.endsWith('.log'))
}

/** Tracked plus untracked-but-not-ignored files; without git, a walk of the tree. */
export function listSourceFiles(root = repoRoot): string[] {
  let files: string[]
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 })
    files = out.toString('utf8').split('\0').filter((f) => f !== '')
  } catch {
    files = []
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const rel = dir === '' ? e.name : `${dir}/${e.name}`
        if (e.isDirectory()) {
          if (!SKIP_DIRS.has(e.name)) walk(rel)
        } else if (e.isFile()) files.push(rel)
      }
    }
    walk('')
  }
  return [...new Set(files)]
    .filter(isShareable)
    .filter((f) => {
      try {
        return fs.lstatSync(path.join(root, f)).isFile()
      } catch {
        return false // deleted in the working tree
      }
    })
    .sort()
}

function dosDateTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  }
}

/** A plain deflate zip, with Unix modes so run.sh stays executable after unzip. */
export function buildZip(entries: { name: string; data: Buffer; mode: number; mtime: Date }[]): Buffer {
  const chunks: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8')
    const crc = zlib.crc32(e.data)
    const deflated = zlib.deflateRawSync(e.data)
    const stored = deflated.length >= e.data.length
    const body = stored ? e.data : deflated
    const method = stored ? 0 : 8
    const { time, date } = dosDateTime(e.mtime)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(e.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, name, body)

    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE((3 << 8) | 20, 4) // made by Unix
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(method, 10)
    cd.writeUInt16LE(time, 12)
    cd.writeUInt16LE(date, 14)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(body.length, 20)
    cd.writeUInt32LE(e.data.length, 24)
    cd.writeUInt16LE(name.length, 28)
    cd.writeUInt32LE(((0o100000 | (e.mode & 0o777)) << 16) >>> 0, 38)
    cd.writeUInt32LE(offset, 42)
    central.push(cd, name)
    offset += local.length + name.length + body.length
  }
  const cdSize = central.reduce((n, b) => n + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(cdSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...chunks, ...central, end])
}

export function buildSourceZip(root = repoRoot): Buffer {
  const entries = listSourceFiles(root).map((rel) => {
    const full = path.join(root, rel)
    const st = fs.statSync(full)
    return { name: `${ZIP_ROOT}/${rel}`, data: fs.readFileSync(full), mode: st.mode, mtime: st.mtime }
  })
  return buildZip(entries)
}

// --- HTTP ------------------------------------------------------------------------

/** Connect-style middleware for the Vite dev and preview servers. */
export function shareMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const pathname = (req.url ?? '/').split('?')[0]
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  try {
    if (pathname === SHARE_INFO_PATH) {
      const body = JSON.stringify(getShareInfo(req.socket.localPort ?? 3000))
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(req.method === 'HEAD' ? undefined : body)
      return
    }
    if (pathname === SOURCE_ZIP_PATH) {
      const zip = buildSourceZip()
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': String(zip.length),
        'Content-Disposition': `attachment; filename="${ZIP_ROOT}.zip"`,
        'Cache-Control': 'no-store',
      })
      res.end(req.method === 'HEAD' ? undefined : zip)
      return
    }
  } catch (err) {
    console.error('[gdmp] sharing endpoint failed:', err)
    res.writeHead(500, { 'Content-Type': 'text/plain' })
    res.end('Sharing failed')
    return
  }
  next()
}
