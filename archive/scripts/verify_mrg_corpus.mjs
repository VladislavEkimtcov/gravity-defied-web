#!/usr/bin/env node
/**
 * Validate every .mrg pack in the archive against Gravity Defied Web's exact LevelLoader/GameLevel rules,
 * compute SHA-256 deduplication across sources (gdtr.net, gdmod.ru, motofan, dinedi.ru, gd-club.at.ua), and emit summary stats.
 * Also checks the repaired copies in levels/repaired/ (see repair_mrg_corpus.mjs) and counts the playable corpus.
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { redactNames } from './redact.mjs'

const ARCHIVE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

class FileStream {
  constructor(buf) {
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
    this.bytes = buf
    this.pos = 0
  }
  setPos(pos) { this.pos = pos }
  readInt8() {
    if (this.pos + 1 > this.view.byteLength) throw new Error(`EOF at ${this.pos}`)
    const v = this.view.getInt8(this.pos)
    this.pos += 1
    return v
  }
  readUint8() {
    if (this.pos + 1 > this.view.byteLength) throw new Error(`EOF at ${this.pos}`)
    const v = this.view.getUint8(this.pos)
    this.pos += 1
    return v
  }
  readInt16(swap = true) {
    if (this.pos + 2 > this.view.byteLength) throw new Error(`EOF at ${this.pos}`)
    const v = this.view.getInt16(this.pos, !swap)
    this.pos += 2
    return v
  }
  readInt32(swap = true) {
    if (this.pos + 4 > this.view.byteLength) throw new Error(`EOF at ${this.pos}`)
    const v = this.view.getInt32(this.pos, !swap)
    this.pos += 4
    return v
  }
  readBytes(len) {
    if (this.pos + len > this.view.byteLength) throw new Error(`EOF at ${this.pos}`)
    this.pos += len
  }
}

function decodeName(raw) {
  // Try UTF-8 strict first, fall back to windows-1251 (common in Russian J2ME mods)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(raw).replaceAll('_', ' ')
  } catch {
    return new TextDecoder('windows-1251').decode(raw).replaceAll('_', ' ')
  }
}

function validateMrgBuffer(buf) {
  if (buf.byteLength === 0) throw new Error('empty buffer')
  const stream = new FileStream(buf)
  const offsets = [[], [], []]
  const names = [[], [], []]

  for (let league = 0; league < 3; league++) {
    const trackCount = stream.readInt32(true)
    if (!Number.isInteger(trackCount) || trackCount < 1 || trackCount > 10000) {
      throw new Error(`league ${league + 1} invalid trackCount=${trackCount}`)
    }
    for (let t = 0; t < trackCount; t++) {
      const off = stream.readInt32(true)
      offsets[league].push(off)
      const raw = []
      for (let k = 0; k < 40; k++) {
        const b = stream.readUint8()
        if (b === 0) break
        raw.push(b)
      }
      names[league].push(decodeName(Uint8Array.from(raw)))
    }
  }

  for (let league = 0; league < 3; league++) {
    for (let t = 0; t < offsets[league].length; t++) {
      const off = offsets[league][t]
      if (off < 0 || off >= buf.byteLength) {
        throw new Error(`track (${league},${t}) "${names[league][t]}" offset=${off} out of bounds (size=${buf.byteLength})`)
      }
      stream.setPos(off)
      const c = stream.readInt8()
      if (c === 50) stream.readBytes(20)
      stream.readInt32(true) // startX
      stream.readInt32(true) // startY
      stream.readInt32(true) // finishX
      stream.readInt32(true) // finishY
      const pointsCount = stream.readInt16(true)
      if (pointsCount < 2) {
        throw new Error(`track (${league},${t}) "${names[league][t]}" pointsCount=${pointsCount} < 2`)
      }
      let px = stream.readInt32(true)
      let py = stream.readInt32(true)
      let ox = px
      let oy = py
      const pts = [[(ox << 16) >> 3, (oy << 16) >> 3]]
      for (let i = 1; i < pointsCount; i++) {
        const modeOrDx = stream.readInt8()
        if (modeOrDx === -1) {
          ox = 0
          oy = 0
          px = stream.readInt32(true)
          py = stream.readInt32(true)
        } else {
          px = modeOrDx
          py = stream.readInt8()
        }
        ox += px
        oy += py
        const fx = (ox << 16) >> 3
        const fy = (oy << 16) >> 3
        if (pts[pts.length - 1][0] < fx) {
          pts.push([fx, fy])
        }
      }
      if (pts.length < 2) {
        throw new Error(`track (${league},${t}) "${names[league][t]}" monotonic pts=${pts.length} < 2`)
      }
    }
  }

  return {
    counts: offsets.map(o => o.length),
    totalTracks: offsets.reduce((s, o) => s + o.length, 0),
    sampleNames: names.map(arr => redactNames(arr).slice(0, 5)),
  }
}

function scanDir(sourceName, dirPath) {
  const files = fs.readdirSync(dirPath).filter(f => f.toLowerCase().endsWith('.mrg')).sort()
  const results = []
  for (const fn of files) {
    const full = path.join(dirPath, fn)
    const buf = fs.readFileSync(full)
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex')
    try {
      const parsed = validateMrgBuffer(buf)
      results.push({ source: sourceName, file: fn, size: buf.byteLength, sha256, valid: true, ...parsed })
    } catch (err) {
      results.push({ source: sourceName, file: fn, size: buf.byteLength, sha256, valid: false, error: err.message })
    }
  }
  return results
}

const all = [
  ...scanDir('gdtr_net', path.join(ARCHIVE_ROOT, 'levels/gdtr_net/mrg')),
  ...scanDir('gdmod_ru', path.join(ARCHIVE_ROOT, 'levels/gdmod_ru/mrg')),
  ...scanDir('motofan', path.join(ARCHIVE_ROOT, 'levels/motofan/mrg')),
  ...scanDir('dinedi_ru', path.join(ARCHIVE_ROOT, 'levels/dinedi_ru/mrg')),
  ...scanDir('gd_club_at_ua', path.join(ARCHIVE_ROOT, 'levels/gd_club_at_ua/mrg')),
  ...scanDir('mod_jars', path.join(ARCHIVE_ROOT, 'levels/mod_jars/mrg')),
]

// Repaired copies made by repair_mrg_corpus.mjs, checked on their own so the per-source numbers above
// still describe the files as they were found.
const repairsPath = path.join(ARCHIVE_ROOT, 'levels/repaired/repairs.json')
const repairs = fs.existsSync(repairsPath) ? JSON.parse(fs.readFileSync(repairsPath, 'utf8')) : []
const repairedDir = path.join(ARCHIVE_ROOT, 'levels/repaired')
const repaired = fs.existsSync(repairedDir)
  ? fs.readdirSync(repairedDir, { withFileTypes: true }).filter(d => d.isDirectory())
    .flatMap(d => scanDir('repaired', path.join(repairedDir, d.name)).map(r => ({ ...r, file: `${d.name}/${r.file}` })))
  : []
const repairedBySha = new Map(repaired.map(r => [r.sha256, r]))

const bySource = {}
const uniqueValid = new Map()
const uniqueAll = new Map()

for (const r of all) {
  if (!bySource[r.source]) bySource[r.source] = { total: 0, valid: 0, invalid: 0, totalTracks: 0, uniqueSha: new Set(), errors: [] }
  const s = bySource[r.source]
  s.total++
  s.uniqueSha.add(r.sha256)
  uniqueAll.set(r.sha256, (uniqueAll.get(r.sha256) || 0) + 1)
  if (r.valid) {
    s.valid++
    s.totalTracks += r.totalTracks
    if (!uniqueValid.has(r.sha256)) uniqueValid.set(r.sha256, r)
  } else {
    s.invalid++
    s.errors.push({ file: r.file, error: r.error })
  }
}

// Playable corpus: every distinct original pack, using its repaired copy where there is one.
const playable = new Map()
for (const r of all) {
  if (playable.has(r.sha256)) continue
  const fix = repairs.find(e => e.sha256 === r.sha256)
  const use = fix?.repaired_sha256 ? repairedBySha.get(fix.repaired_sha256) : r
  playable.set(r.sha256, use && use.valid ? use : null)
}
const playableValid = Array.from(playable.values()).filter(Boolean)

const summary = {
  totalMrgFilesChecked: all.length,
  uniqueShaAll: uniqueAll.size,
  uniqueShaValid: uniqueValid.size,
  uniqueValidTotalTracks: Array.from(uniqueValid.values()).reduce((acc, x) => acc + x.totalTracks, 0),
  playableUniquePacks: playableValid.length,
  playableTotalTracks: playableValid.reduce((acc, x) => acc + x.totalTracks, 0),
  repairedPacks: repaired.length,
  repairedValid: repaired.filter(r => r.valid).length,
  repairedErrors: repaired.filter(r => !r.valid).map(r => ({ file: r.file, error: r.error })),
  sources: Object.fromEntries(
    Object.entries(bySource).map(([k, v]) => [k, {
      total: v.total,
      valid: v.valid,
      invalid: v.invalid,
      uniqueSha: v.uniqueSha.size,
      totalTracks: v.totalTracks,
      sampleErrors: v.errors.slice(0, 10),
    }])
  ),
}

fs.writeFileSync(path.join(ARCHIVE_ROOT, 'levels/mrg_verification_report.json'), JSON.stringify({ summary, records: [...all, ...repaired] }, null, 2))
console.log(JSON.stringify(summary, null, 2))
