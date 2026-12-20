// Files for the Cartridge Museum (public/museum/catalog.json, built by archive/scripts/build_museum.mjs).
//
// Exhibits point at packs and cover art in the archive ("archive/levels/…"). The dev server serves those
// under <base>museum/files/…, and a build copies every file the catalog names to the same place, so the
// archive is not duplicated in the repo.
//
// Mod assets that are not committed (the images pulled out of the downloaded JARs) are served in dev
// from GD_MOD_ASSETS, by default ~/Downloads/gravity-defied-jars/mod_assets, under <base>museum/mod_assets/….
// They are never copied into a build.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Plugin } from 'vite'

const TYPES: Record<string, string> = {
  '.mrg': 'application/octet-stream',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
}

/** The file under `root` that `rel` names, or null if it escapes `root` or is not a museum file type. */
function inside(root: string, rel: string): string | null {
  if (rel.includes('\0') || !(path.extname(rel).toLowerCase() in TYPES)) return null
  const abs = path.resolve(root, rel)
  return abs.startsWith(path.resolve(root) + path.sep) ? abs : null
}

interface CatalogFiles {
  exhibits: { file: string; original: string | null; restored: string | null; cover: string | null; covers: string[]; collectionCovers?: { src: string }[] }[]
}

function catalogFiles(repoDir: string): string[] {
  const p = path.join(repoDir, 'public/museum/catalog.json')
  if (!fs.existsSync(p)) return []
  const catalog = JSON.parse(fs.readFileSync(p, 'utf8')) as CatalogFiles
  const out = new Set<string>()
  for (const e of catalog.exhibits) {
    for (const f of [e.file, e.original, e.restored, e.cover, ...e.covers, ...(e.collectionCovers ?? []).map((c) => c.src)]) if (f?.startsWith('archive/')) out.add(f)
  }
  const assets = path.join(repoDir, 'public/museum/assets.json')
  if (fs.existsSync(assets)) {
    const byExhibit = JSON.parse(fs.readFileSync(assets, 'utf8')) as Record<string, { images: { src: string }[] }[]>
    for (const mods of Object.values(byExhibit)) for (const m of mods) for (const i of m.images) if (i.src.startsWith('archive/')) out.add(i.src)
  }
  return [...out]
}

export function museumPlugin(repoDir: string): Plugin {
  const archiveDir = path.join(repoDir, 'archive')
  const modAssetsDir = process.env.GD_MOD_ASSETS ?? path.join(os.homedir(), 'Downloads/gravity-defied-jars/mod_assets')
  let base = '/'
  return {
    name: 'gd-museum-files',
    configResolved(config) {
      base = config.base
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? '').split('?')[0])
        let file: string | null = null
        if (url.startsWith(`${base}museum/files/`)) file = inside(archiveDir, url.slice(`${base}museum/files/`.length))
        else if (url.startsWith(`${base}museum/mod_assets/`)) file = inside(modAssetsDir, url.slice(`${base}museum/mod_assets/`.length))
        else return next()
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
      for (const rel of catalogFiles(repoDir)) {
        const abs = path.join(repoDir, rel)
        if (!fs.existsSync(abs)) continue
        this.emitFile({ type: 'asset', fileName: `museum/files/${rel.slice('archive/'.length)}`, source: fs.readFileSync(abs) })
      }
    },
  }
}
