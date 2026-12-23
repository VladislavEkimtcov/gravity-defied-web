#!/usr/bin/env node
/**
 * Builds the deduplicated Gravity Defied track corpus (`GDTK` v1) from the playable archived
 * `.mrg` packs (preferring repaired copies in `archive/levels/repaired/` over broken originals),
 * using the game's exact `parsePack`, `keptIndices`, and `toEngine` rules from `src/editor/mrg.ts`.
 *
 * Output:
 *   - `<out>`   : GDTK v1 binary (64B header + N*24B index + totalSegs*2B packed uint8 dx, int8 dy)
 *   - `<stats>` : JSON diagnostics (pack/track dedup counts, drop reasons, vocab quantization error)
 *
 * Usage (DO NOT run automatically; review first):
 *   node scripts/build_track_corpus.mjs --dry-run --limit 25
 *   node scripts/build_track_corpus.mjs --out runs/track_builder/corpus.bin
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { keptIndices, parsePack, toEngine } from '../src/editor/mrg.ts'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ARCHIVE_ROOT = path.join(REPO_ROOT, 'archive')

const GDTK_MAGIC = 0x4b544447 // "GDTK"
const GDTK_VERSION = 1

// Mirror of native/gd_track_vocab.hpp DX_TABLE / DY_TABLE (used only for quantization stats).
const DX_TABLE = (() => {
  const t = []
  for (let v = 1; v <= 32; v++) t.push(v)
  for (let v = 34; v <= 64; v += 2) t.push(v)
  for (let v = 68; v <= 124; v += 4) t.push(v)
  t.push(127)
  return t
})()

const DY_TABLE = (() => {
  const t = [-128]
  for (let v = -126; v <= -66; v += 4) t.push(v)
  for (let v = -62; v <= -34; v += 2) t.push(v)
  for (let v = -32; v <= 32; v++) t.push(v)
  for (let v = 34; v <= 62; v += 2) t.push(v)
  for (let v = 66; v <= 122; v += 4) t.push(v)
  t.push(127)
  return t
})()

function nearestVal(table, v) {
  let best = table[0]
  let bestD = Math.abs(v - best)
  for (let i = 1; i < table.length; i++) {
    const d = Math.abs(v - table[i])
    if (d < bestD || (d === bestD && Math.abs(table[i]) < Math.abs(best))) {
      best = table[i]
      bestD = d
    }
  }
  return best
}

const SOURCE_DIRS = {
  gdtr_net: path.join(ARCHIVE_ROOT, 'levels/gdtr_net/mrg'),
  gdmod_ru: path.join(ARCHIVE_ROOT, 'levels/gdmod_ru/mrg'),
  motofan: path.join(ARCHIVE_ROOT, 'levels/motofan/mrg'),
  dinedi_ru: path.join(ARCHIVE_ROOT, 'levels/dinedi_ru/mrg'),
  gd_club_at_ua: path.join(ARCHIVE_ROOT, 'levels/gd_club_at_ua/mrg'),
  mod_jars: path.join(ARCHIVE_ROOT, 'levels/mod_jars/mrg'),
}

function listPlayablePacks() {
  const reportPath = path.join(ARCHIVE_ROOT, 'levels/mrg_verification_report.json')
  const repairsPath = path.join(ARCHIVE_ROOT, 'levels/repaired/repairs.json')
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  const repairs = fs.existsSync(repairsPath) ? JSON.parse(fs.readFileSync(repairsPath, 'utf8')) : []

  const repairByOrigSha = new Map()
  for (const r of repairs) {
    if (r.sha256 && r.repaired) repairByOrigSha.set(r.sha256, r)
  }

  const seenSha = new Set()
  const chosen = []
  let duplicatePacks = 0
  let repairedUsed = 0

  for (const rec of report.records) {
    if (rec.source === 'repaired') continue
    if (!rec.sha256 || seenSha.has(rec.sha256)) {
      if (rec.sha256) duplicatePacks++
      continue
    }
    seenSha.add(rec.sha256)
    const fix = repairByOrigSha.get(rec.sha256)
    if (fix) {
      const p = path.join(ARCHIVE_ROOT, fix.repaired)
      if (fs.existsSync(p)) {
        chosen.push({ path: p, source: `repaired:${rec.source}`, file: fix.repaired, origSha: rec.sha256 })
        repairedUsed++
        continue
      }
    }
    if (!rec.valid) continue
    const dir = SOURCE_DIRS[rec.source]
    if (!dir) continue
    const p = path.join(dir, rec.file)
    if (fs.existsSync(p)) {
      chosen.push({ path: p, source: rec.source, file: rec.file, origSha: rec.sha256 })
    }
  }
  return { chosen, duplicatePacks, repairedUsed }
}

/**
 * Extracts strictly monotonic (dx, dy) integer delta sequences in engine-wrapped file units.
 * Oversized jumps (dx > maxJump or |dy| outside int8 / maxJump) split, drop, or clamp per jumpMode.
 */
function extractRuns(track, { minSegs, maxSegs, maxJump, jumpMode }) {
  const kept = keptIndices(track.points)
  if (kept.length < minSegs + 1) return { runs: [], reason: 'too-short', jumpBreaks: 0 }

  // Engine stores (v << 16) >> 3 == fileUnit * 8192 (wraps outside -32768..32767).
  const pts = kept.map((i) => [toEngine(track.points[i][0]) >> 13, toEngine(track.points[i][1]) >> 13])
  const dxCap = Math.min(127, maxJump)
  const dyLo = -(maxJump >= 127 ? 128 : maxJump)
  const dyHi = Math.min(127, maxJump)

  const runs = []
  let cur = []
  let jumpBreaks = 0

  for (let i = 1; i < pts.length; i++) {
    let dx = pts[i][0] - pts[i - 1][0]
    let dy = pts[i][1] - pts[i - 1][1]
    if (dx < 1) continue

    const oversized = dx > dxCap || dy < dyLo || dy > dyHi
    if (oversized) {
      jumpBreaks++
      if (jumpMode === 'drop') return { runs: [], reason: 'oversized-jump', jumpBreaks }
      if (jumpMode === 'clamp') {
        dx = Math.max(1, Math.min(dxCap, dx))
        dy = Math.max(dyLo, Math.min(dyHi, dy))
      } else {
        if (cur.length >= minSegs) runs.push(cur.slice(0, maxSegs))
        cur = []
        continue
      }
    }
    cur.push([dx, dy])
    if (cur.length === maxSegs) {
      runs.push(cur)
      cur = []
    }
  }
  if (cur.length >= minSegs) runs.push(cur)
  if (runs.length === 0) return { runs: [], reason: 'runs-too-short', jumpBreaks }
  return { runs, reason: null, jumpBreaks }
}

function main() {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: 'runs/track_builder/corpus.bin' },
      stats: { type: 'string', default: 'runs/track_builder/corpus_stats.json' },
      'min-segs': { type: 'string', default: '16' },
      'max-segs': { type: 'string', default: '2048' },
      'max-jump': { type: 'string', default: '127' },
      'jump-mode': { type: 'string', default: 'split' },
      'val-pct': { type: 'string', default: '5' },
      limit: { type: 'string', default: '0' },
      'dry-run': { type: 'boolean', default: false },
    },
  })

  if (DX_TABLE.length !== 64 || DY_TABLE.length !== 128) {
    throw new Error(`Vocab table size mismatch: DX=${DX_TABLE.length}, DY=${DY_TABLE.length}`)
  }
  const minSegs = Math.max(4, Number.parseInt(values['min-segs'], 10))
  const maxSegs = Math.max(minSegs, Number.parseInt(values['max-segs'], 10))
  const maxJump = Math.max(8, Math.min(127, Number.parseInt(values['max-jump'], 10)))
  const jumpMode = values['jump-mode']
  if (!['split', 'drop', 'clamp'].includes(jumpMode)) {
    throw new Error(`Invalid --jump-mode: ${jumpMode}`)
  }
  const valPct = Math.max(1, Math.min(50, Number.parseInt(values['val-pct'], 10)))
  const limit = Math.max(0, Number.parseInt(values.limit, 10))

  const { chosen, duplicatePacks, repairedUsed } = listPlayablePacks()
  const packs = limit > 0 ? chosen.slice(0, limit) : chosen

  const drops = { parseError: 0, placeholder: 0, 'too-short': 0, 'oversized-jump': 0, 'runs-too-short': 0, flat: 0 }
  let rawTracksSeen = 0
  let dupTracksRemoved = 0
  let totalJumpBreaks = 0

  // Map trackDeltaSha256 -> { buf, segLen, levelVotes: [e,m,p], meanDx, roughness, split }
  const uniqueTracks = new Map()

  for (const packInfo of packs) {
    let parsed
    try {
      const bytes = new Uint8Array(fs.readFileSync(packInfo.path))
      parsed = parsePack(bytes).pack
    } catch {
      drops.parseError++
      continue
    }

    for (let level = 0; level < 3; level++) {
      for (const track of parsed.levels[level]) {
        rawTracksSeen++
        if (track.placeholder) {
          drops.placeholder++
          continue
        }
        const { runs, reason, jumpBreaks } = extractRuns(track, { minSegs, maxSegs, maxJump, jumpMode })
        totalJumpBreaks += jumpBreaks
        if (reason) {
          drops[reason]++
          continue
        }
        for (const run of runs) {
          let sumDx = 0
          let sumDy = 0
          let sumDySq = 0
          let sumAbsSlope = 0
          const buf = Buffer.allocUnsafe(run.length * 2)
          for (let i = 0; i < run.length; i++) {
            const [dx, dy] = run[i]
            buf[i * 2] = dx & 0xff
            buf.writeInt8(dy, i * 2 + 1)
            sumDx += dx
            sumDy += dy
            sumDySq += dy * dy
            sumAbsSlope += Math.abs(dy / dx)
          }
          const meanDy = sumDy / run.length
          const varDy = sumDySq / run.length - meanDy * meanDy
          if (varDy < 0.5) {
            drops.flat++
            continue
          }
          const hash = crypto.createHash('sha256').update(buf).digest('hex')
          const existing = uniqueTracks.get(hash)
          if (existing) {
            existing.levelVotes[level]++
            dupTracksRemoved++
            continue
          }
          const levelVotes = [0, 0, 0]
          levelVotes[level] = 1
          const split = Number.parseInt(hash.slice(0, 8), 16) % 100 < valPct ? 1 : 0
          uniqueTracks.set(hash, {
            hash,
            buf,
            segLen: run.length,
            levelVotes,
            meanDx: sumDx / run.length,
            roughness: sumAbsSlope / run.length,
            split,
          })
        }
      }
    }
  }

  // Finalize sorted tracks & summary stats.
  const tracks = Array.from(uniqueTracks.values()).sort((a, b) => (a.hash < b.hash ? -1 : 1))
  let totalSegments = 0n
  let trainCount = 0
  let valCount = 0
  const byLevel = [0, 0, 0]
  let dxErrSum = 0
  let dyErrSum = 0
  let dxExact = 0
  let dyExact = 0
  let maxDxSeen = 0
  let minDySeen = 0
  let maxDySeen = 0

  for (const tr of tracks) {
    // Majority vote difficulty (ties favor higher difficulty).
    let bestLv = 0
    for (let lv = 1; lv < 3; lv++) {
      if (tr.levelVotes[lv] >= tr.levelVotes[bestLv]) bestLv = lv
    }
    tr.level = bestLv
    byLevel[bestLv]++
    if (tr.split === 0) trainCount++
    else valCount++
    totalSegments += BigInt(tr.segLen)

    for (let i = 0; i < tr.segLen; i++) {
      const dx = tr.buf[i * 2]
      const dy = tr.buf.readInt8(i * 2 + 1)
      if (dx > maxDxSeen) maxDxSeen = dx
      if (dy < minDySeen) minDySeen = dy
      if (dy > maxDySeen) maxDySeen = dy
      const qx = nearestVal(DX_TABLE, dx)
      const qy = nearestVal(DY_TABLE, dy)
      if (qx === dx) dxExact++
      if (qy === dy) dyExact++
      dxErrSum += Math.abs(qx - dx)
      dyErrSum += Math.abs(qy - dy)
    }
  }

  const segNum = Number(totalSegments)
  const stats = {
    packsScanned: packs.length,
    duplicatePacksSkipped: duplicatePacks,
    repairedPacksUsed: repairedUsed,
    rawTracksSeen,
    uniqueTrackRuns: tracks.length,
    duplicateTracksRemoved: dupTracksRemoved,
    totalJumpBreaks,
    drops,
    totalSegments: segNum,
    trainCount,
    valCount,
    byLevel: { easy: byLevel[0], medium: byLevel[1], pro: byLevel[2] },
    config: { minSegs, maxSegs, maxJump, jumpMode, valPct },
    ranges: { maxDxSeen, minDySeen, maxDySeen },
    quantization: segNum > 0
      ? {
          dxExactRate: Number((dxExact / segNum).toFixed(4)),
          dyExactRate: Number((dyExact / segNum).toFixed(4)),
          dxMeanAbsErr: Number((dxErrSum / segNum).toFixed(4)),
          dyMeanAbsErr: Number((dyErrSum / segNum).toFixed(4)),
        }
      : null,
  }

  console.log(JSON.stringify(stats, null, 2))
  if (values['dry-run']) return

  const outPath = path.resolve(REPO_ROOT, values.out)
  const statsPath = path.resolve(REPO_ROOT, values.stats)
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.mkdirSync(path.dirname(statsPath), { recursive: true })

  // Write GDTK v1 binary atomically.
  const tmpPath = `${outPath}.tmp`
  const fd = fs.openSync(tmpPath, 'w')
  try {
    const hdr = Buffer.alloc(64)
    hdr.writeUInt32LE(GDTK_MAGIC, 0)
    hdr.writeUInt32LE(GDTK_VERSION, 4)
    hdr.writeUInt32LE(tracks.length, 8)
    hdr.writeUInt32LE(0, 12)
    hdr.writeBigUInt64LE(totalSegments, 16)
    hdr.writeUInt32LE(trainCount, 24)
    hdr.writeUInt32LE(valCount, 28)
    hdr.writeUInt32LE(DX_TABLE.length, 32)
    hdr.writeUInt32LE(DY_TABLE.length, 36)
    fs.writeSync(fd, hdr)

    const idxBuf = Buffer.allocUnsafe(tracks.length * 24)
    let segOffset = 0n
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i]
      const off = i * 24
      idxBuf.writeBigUInt64LE(segOffset, off)
      idxBuf.writeUInt32LE(tr.segLen, off + 8)
      idxBuf[off + 12] = tr.level
      idxBuf[off + 13] = tr.split
      idxBuf.writeUInt16LE(0, off + 14)
      idxBuf.writeFloatLE(tr.meanDx, off + 16)
      idxBuf.writeFloatLE(tr.roughness, off + 20)
      segOffset += BigInt(tr.segLen)
    }
    fs.writeSync(fd, idxBuf)

    for (const tr of tracks) {
      fs.writeSync(fd, tr.buf)
    }
  } finally {
    fs.closeSync(fd)
  }
  fs.renameSync(tmpPath, outPath)
  fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2))
  console.log(`[corpus] Wrote ${outPath} and ${statsPath}`)
}

main()
