// Files for the Cartridge Museum (public/museum/*.json, built by archive/scripts/build_museum.mjs).
//
// Exhibits point at packs, cover art, sprite sheets and sounds in the archive ("archive/…"). The dev server
// serves those under <base>museum/files/…, and a build copies every file the museum names to the same place,
// so the archive is not duplicated in the repo.
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

const TYPES: Record<string, string> = {
  '.mrg': 'application/octet-stream',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.bmp': 'image/bmp',
  '.mid': 'audio/midi',
}

/** The file under `root` that `rel` names, or null if it escapes `root` or is not a museum file type. */
function inside(root: string, rel: string): string | null {
  if (rel.includes('\0') || !(path.extname(rel).toLowerCase() in TYPES)) return null
  const abs = path.resolve(root, rel)
  return abs.startsWith(path.resolve(root) + path.sep) ? abs : null
}

/** Every archive file the museum's data names, as repo-relative paths. */
export function museumFiles(repoDir: string): string[] {
  const out = new Set<string>()
  const collect = (value: unknown): void => {
    if (typeof value === 'string') {
      if (value.startsWith('archive/') && path.extname(value).toLowerCase() in TYPES) out.add(value)
    } else if (typeof value === 'object' && value !== null) {
      for (const v of Object.values(value)) collect(v)
    }
  }
  for (const name of ['catalog.json', 'assets.json']) {
    const p = path.join(repoDir, 'public/museum', name)
    if (fs.existsSync(p)) collect(JSON.parse(fs.readFileSync(p, 'utf8')))
  }
  return [...out]
}

export function museumPlugin(repoDir: string): Plugin {
  const archiveDir = path.join(repoDir, 'archive')
  let base = '/'
  return {
    name: 'gd-museum-files',
    configResolved(config) {
      base = config.base
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const prefix = `${base}museum/files/`
        const url = (req.url ?? '').split('?')[0]
        if (!url.startsWith(prefix)) return next()
        let file: string | null = null
        try {
          file = inside(archiveDir, decodeURIComponent(url.slice(prefix.length)))
        } catch {
          // a malformed escape: not one of ours
        }
        if (file === null || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          res.statusCode = 404
          res.end()
          return
        }
        res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()])
        res.setHeader('Cache-Control', 'max-age=3600')
        fs.createReadStream(file).pipe(res)
      })
    },
    generateBundle() {
      for (const rel of museumFiles(repoDir)) {
        this.emitFile({ type: 'asset', fileName: `museum/files/${rel.slice('archive/'.length)}`, source: fs.readFileSync(path.join(repoDir, rel)) })
      }
    },
  }
}
