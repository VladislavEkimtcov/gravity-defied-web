#!/usr/bin/env node
/**
 * Repair broken tracks in the archived .mrg packs. Originals are never modified: a repaired copy of each
 * affected pack is written to levels/repaired/<source>/<file>, and every change is logged in
 * levels/repaired/repairs.json.
 *
 * Problems found and how each is handled (see levels/repaired/README.md):
 *  - point count wrong in the track header (old editors wrapped it, e.g. 257 points stored as 1):
 *    the real count is recovered by walking the point data up to the next track's offset.
 *  - finish flag past the end of the track: the engine then puts the finish line at the first point,
 *    behind the rider, so the track is won the moment it starts. The finish moves to the last point.
 *  - finish flag at or behind the start: same instant win. If the start sits near the end of the track,
 *    start and finish are swapped; otherwise the finish moves to the last point.
 *  - start past the end of the track: the rider spawns over nothing. The start moves 30 units into the
 *    track, 16 units over the highest ground under the wheels.
 *  - start in or under the ground: the rider crashes or falls through at once. Every track is ridden
 *    for 60 idle physics steps with the 3D view on and off (src/editor/engine.ts); a start that fails
 *    goes 16 units over the highest ground under the wheels, kept only if the rider then survives.
 *  - track data truncated or unrecoverable: the track is dropped from the directory.
 *  - a league with no tracks: the engine needs at least one, so it gets the tracks of the nearest
 *    non-empty league (directory entries only; no track data is duplicated or invented).
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { spawnTest } from '../../src/editor/engine.ts'
import { ENGINE_SCALE, fixStart, groundUnderWheels } from '../../src/editor/mrg.ts'
import { redact } from './redact.mjs'

const ARCHIVE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_ROOT = path.join(ARCHIVE_ROOT, 'levels/repaired')
const SOURCES = {
  gdtr_net: 'levels/gdtr_net/mrg',
  gdmod_ru: 'levels/gdmod_ru/mrg',
  motofan: 'levels/motofan/mrg',
  dinedi_ru: 'levels/dinedi_ru/mrg',
  gd_club_at_ua: 'levels/gd_club_at_ua/mrg',
  mod_jars: 'levels/mod_jars/mrg',
}

/** Engine point units: file values are integers, the engine stores (v << 16) >> 3. Start/finish are stored already scaled. */
const scale = v => (v << 16) >> 3

function parseDirectory(buf, extraNul = false) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let p = 0
  const leagues = []
  for (let l = 0; l < 3; l++) {
    if (p + 4 > buf.length) throw new Error(`directory truncated in league ${l + 1}`)
    const n = dv.getInt32(p)
    p += 4
    if (n < 0 || n > 10000) throw new Error(`league ${l + 1} has track count ${n}`)
    const tracks = []
    for (let t = 0; t < n; t++) {
      if (p + 4 > buf.length) throw new Error(`directory truncated in league ${l + 1}`)
      const off = dv.getInt32(p)
      p += 4
      const start = p
      while (p < buf.length && p - start < 40 && buf[p] !== 0) p++
      const name = buf.slice(start, p)
      // The engine reads at most 40 bytes, stopping after a 0; a 40-byte name has no terminator.
      // Some editors still wrote a 0 after a 40-byte name (extraNul reads those packs as written).
      if ((extraNul || p - start < 40) && p < buf.length && buf[p] === 0) p++
      tracks.push({ off, name })
    }
    leagues.push(tracks)
  }
  return { leagues, headerEnd: p }
}

/** Parse one track. With countOverride = 'walk', read points until `limit` is reached exactly. */
function parseTrack(buf, off, limit, walk = false) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let p = off
  const need = k => {
    if (p + k > limit) throw new Error(`track data runs past ${limit}`)
  }
  need(1)
  const prefix = buf[p] === 50 ? 21 : 1
  need(prefix)
  p += prefix
  need(18)
  const headerPos = p
  const sx = dv.getInt32(p)
  const sy = dv.getInt32(p + 4)
  const fx = dv.getInt32(p + 8)
  const fy = dv.getInt32(p + 12)
  const storedCount = dv.getInt16(p + 16)
  p += 18
  need(8)
  let ox = dv.getInt32(p)
  let oy = dv.getInt32(p + 4)
  p += 8
  const pts = [[ox, oy]]
  const step = () => {
    need(1)
    const m = dv.getInt8(p)
    p++
    if (m === -1) {
      need(8)
      ox = dv.getInt32(p)
      oy = dv.getInt32(p + 4)
      p += 8
    } else {
      need(1)
      ox += m
      oy += dv.getInt8(p)
      p++
    }
    pts.push([ox, oy])
  }
  if (walk) {
    // Editor-written tracks often end with one 0 padding byte before the next track.
    while (limit - p >= 2) step()
    if (p === limit - 1 && buf[p] === 0) p = limit
  } else {
    for (let i = 1; i < storedCount; i++) step()
  }
  return { off, headerPos, sx, sy, fx, fy, storedCount, pts, end: p }
}

/** The points the engine keeps: only those with strictly increasing x. */
function enginePoints(pts) {
  const xs = []
  for (const [x] of pts) {
    const fx = scale(x)
    if (xs.length === 0 || xs[xs.length - 1] < fx) xs.push(fx)
  }
  return xs
}

/** Engine flag points: start = first index after a point past startPosX; finish = first point past finishPosX (0 if none). */
function flagPoints(xs, sx, fx) {
  let s = 0
  let f = 0
  for (let i = 0; i < xs.length; i++) {
    if (s === 0 && xs[i] > sx) s = i + 1
    if (f === 0 && xs[i] > fx) f = i
  }
  return { s: Math.min(s, xs.length - 1), f }
}

function repairPack(buf) {
  // Read the directory as the engine does and as the writer meant it; keep whichever loses fewer tracks.
  let best = null
  let lastError = null
  for (const extraNul of [false, true]) {
    let r
    try {
      const dir = parseDirectory(buf, extraNul)
      const shifted = extraNul && dir.leagues.flat().some(t => t.name.length >= 40)
      if (extraNul && !shifted) continue
      const note = shifted ? [{ fix: "directory: a 40-byte track name is followed by an extra 0 byte, which shifts the engine's reading; rewritten" }] : []
      r = repairWith(buf, dir, note)
    } catch (err) {
      lastError = err
      continue
    }
    const drops = r.fixes.filter(f => f.fix.startsWith('dropped')).length
    if (!best || drops < best.drops) best = { ...r, drops }
  }
  if (!best) throw lastError
  return best
}

function repairWith(buf, { leagues, headerEnd }, note) {
  const boundaries = [...new Set([...leagues.flat().map(t => t.off), buf.length])].sort((a, b) => a - b)
  const nextBoundary = off => boundaries.find(b => b > off) ?? buf.length
  const fixes = [...note]
  const out = [[], [], []]

  for (let l = 0; l < 3; l++) {
    for (let t = 0; t < leagues[l].length; t++) {
      const entry = leagues[l][t]
      const where = { league: l + 1, track: t + 1, name: redact(new TextDecoder('windows-1251').decode(entry.name)) }
      const fix = msg => fixes.push({ ...where, fix: msg })
      // A directory can claim more entries than it holds, so an offset inside it is kept when a track
      // header (0x33, or 0x32 with its 20-byte prefix) starts there.
      const inDirectory = entry.off < headerEnd && buf[entry.off] !== 0x33 && buf[entry.off] !== 0x32
      if (entry.off < 0 || entry.off >= buf.length || inDirectory) {
        fix(`dropped: offset ${entry.off} points ${inDirectory ? 'into the directory' : 'past the end of the file'}`)
        continue
      }
      const limit = nextBoundary(entry.off)
      // The engine reads exactly the stored point count from the offset; track data may overlap, so the
      // next offset is only used to recover a count that is visibly wrong.
      let tr
      let count
      let walked = null
      try {
        walked = parseTrack(buf, entry.off, limit, true)
        if (walked.end !== limit) walked = null
      } catch {
        walked = null
      }
      try {
        tr = parseTrack(buf, entry.off, buf.length)
        if (enginePoints(tr.pts).length < 2) throw new Error('bad count')
        count = tr.storedCount
        // A count that wrapped past 255 or 65535 still parses but silently loses the end of the track.
        const n = walked?.pts.length
        if (walked && n > count && tr.end < limit && (n - count) % 256 === 0 && n <= 32767) {
          fix(`point count ${count} in the header, ${n} points in the data`)
          tr = walked
          count = n
        }
      } catch {
        tr = walked
        if (!tr || enginePoints(tr.pts).length < 2 || tr.pts.length > 32767) {
          fix('dropped: track data is truncated or unreadable')
          continue
        }
        count = tr.pts.length
        fix(`point count ${tr.storedCount} in the header, ${count} points in the data`)
      }

      const xs = enginePoints(tr.pts)
      let { sx, sy, fx, fy } = tr
      const first = xs[0]
      const last = xs[xs.length - 1]
      const asTrack = () => ({ nameBytes: entry.name, name: '', extHeader: null, startX: sx, startY: sy, finishX: fx, finishY: fy, points: tr.pts })
      if (sx >= last) {
        fix(`start (x=${sx}) is past the end of the track (x=${last}): moved into the track, over the ground`)
        // A little into the track, unless that leaves no room for the flags: then just before the first point.
        const candidates = [first + 30 * ENGINE_SCALE, Math.floor((first + last) / 2), first - 1].filter(x => x < last)
        sx = candidates.find(x => { const p = flagPoints(xs, x, last - 1); return p.f > p.s }) ?? first - 1
        sy = groundUnderWheels(asTrack(), sx) + 16 * ENGINE_SCALE
      }
      let { s, f } = flagPoints(xs, sx, fx)
      if (f === 0 || f <= s) {
        const startNearEnd = s >= xs.length - 2
        if (fx < sx && fx >= first && startNearEnd) {
          fix(`start and finish swapped (start x=${sx}, finish x=${fx})`)
          ;[sx, sy, fx, fy] = [fx, fy, sx, sy]
          ;({ s, f } = flagPoints(xs, sx, fx))
        }
        if (f === 0 || f <= s) {
          const why = fx >= last ? `past the end of the track (x=${last})` : `at or behind the start (x=${sx})`
          // finishPosX just below the last point puts the finish flag on the last point
          const nfx = last - 1
          fix(`finish (x=${fx}) is ${why}: moved to the last point`)
          fx = nfx
          ;({ s, f } = flagPoints(xs, sx, fx))
          if (f === 0 || f <= s) {
            fixes.pop()
            fix('dropped: too short for separate start and finish flags')
            continue
          }
        }
      }

      const ok = r => r !== null && r.perspective === 'ok' && r.flat === 'ok'
      const spawn = spawnTest(asTrack())
      if (spawn !== null && !ok(spawn)) {
        const lifted = fixStart(asTrack())
        if (ok(spawnTest(lifted))) {
          const how = spawn.perspective === 'fell' || spawn.flat === 'fell' ? 'falls through the ground' : 'crashes at once'
          fix(`start (y=${sy}) is in the ground, the rider ${how}: lifted to ${lifted.startY}`)
          sx = lifted.startX
          sy = lifted.startY
        }
      }

      const bytes = Buffer.from(buf.subarray(entry.off, tr.end))
      const h = tr.headerPos - entry.off
      bytes.writeInt32BE(sx, h)
      bytes.writeInt32BE(sy, h + 4)
      bytes.writeInt32BE(fx, h + 8)
      bytes.writeInt32BE(fy, h + 12)
      bytes.writeInt16BE(count, h + 16)
      out[l].push({ name: entry.name, bytes })
    }
  }

  for (let l = 0; l < 3; l++) {
    if (out[l].length > 0) continue
    const donor = [l - 1, l + 1, l - 2, l + 2].find(d => d >= 0 && d < 3 && out[d].length > 0)
    if (donor === undefined) throw new Error('no playable tracks')
    out[l] = out[donor]
    fixes.push({ league: l + 1, fix: `league was empty: given league ${donor + 1}'s tracks` })
  }
  return { fixes, bytes: fixes.length ? serialize(out) : null }
}

/** Write a pack in the standard layout: directory, then each distinct track's data once. */
function serialize(leagues) {
  const dirSize = leagues.reduce((s, tr) => s + 4 + tr.reduce((a, t) => a + 4 + (t.name.length >= 40 ? 40 : t.name.length + 1), 0), 0)
  const dataPos = new Map()
  const chunks = []
  let pos = dirSize
  for (const tr of leagues) {
    for (const t of tr) {
      if (dataPos.has(t.bytes)) continue
      dataPos.set(t.bytes, pos)
      chunks.push(t.bytes)
      pos += t.bytes.length
    }
  }
  const dir = Buffer.alloc(dirSize)
  let p = 0
  for (const tr of leagues) {
    p = dir.writeInt32BE(tr.length, p)
    for (const t of tr) {
      p = dir.writeInt32BE(dataPos.get(t.bytes), p)
      // Names keep their exact bytes; a 40-byte name is written without a terminator, as the engine expects.
      const name = t.name.subarray(0, 40)
      name.copy(dir, p)
      p += name.length
      if (name.length < 40) dir[p++] = 0
    }
  }
  return Buffer.concat([dir, ...chunks])
}

const sha = b => crypto.createHash('sha256').update(b).digest('hex')

/** Riding every start is slow, so the distinct packs are shared out between threads: [path] -> [{ fixes, bytes } | { error }]. */
function repairAll(paths) {
  const threads = Math.max(1, Math.min(6, os.availableParallelism() - 2))
  // Largest first, dealt round, so no thread is left with all the megapacks.
  const bySize = paths.map((p, i) => ({ i, p, size: fs.statSync(p).size })).sort((a, b) => b.size - a.size)
  const results = new Array(paths.length)
  return Promise.all(Array.from({ length: threads }, (_, n) => new Promise((resolve, reject) => {
    const mine = bySize.filter((_, k) => k % threads === n)
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: mine.map(m => m.p) })
    w.on('message', out => out.forEach((r, k) => (results[mine[k].i] = r)))
    w.on('error', reject)
    w.on('exit', code => (code === 0 ? resolve() : reject(new Error(`repair thread exited with ${code}`))))
  }))).then(() => results)
}

if (!isMainThread) {
  parentPort.postMessage(workerData.map(p => {
    try {
      return repairPack(fs.readFileSync(p))
    } catch (err) {
      return { error: err.message }
    }
  }))
} else {
  await main()
}

async function main() {
  const log = []
  const done = new Map()
  for (const [source, dir] of Object.entries(SOURCES)) {
    for (const file of fs.readdirSync(path.join(ARCHIVE_ROOT, dir)).filter(f => f.toLowerCase().endsWith('.mrg')).sort()) {
      const original = `${dir}/${file}`
      const hash = sha(fs.readFileSync(path.join(ARCHIVE_ROOT, original)))
      if (done.has(hash)) done.get(hash).duplicates.push(original)
      else done.set(hash, { original, sha256: hash, rel: `levels/repaired/${source}/${file}`, duplicates: [] })
    }
  }
  const packs = [...done.values()]
  const results = await repairAll(packs.map(p => path.join(ARCHIVE_ROOT, p.original)))
  // Start from scratch, but keep the hand-written README.
  for (const name of Object.keys(SOURCES)) fs.rmSync(path.join(OUT_ROOT, name), { recursive: true, force: true })
  packs.forEach(({ original, sha256, rel, duplicates }, i) => {
    const { fixes, bytes, error } = results[i]
    if (error !== undefined) {
      log.push({ original, sha256, repaired: null, duplicates, error })
    } else if (bytes) {
      fs.mkdirSync(path.dirname(path.join(ARCHIVE_ROOT, rel)), { recursive: true })
      fs.writeFileSync(path.join(ARCHIVE_ROOT, rel), bytes)
      log.push({ original, sha256, repaired: rel, repaired_sha256: sha(bytes), duplicates, fixes })
    }
  })

  fs.mkdirSync(OUT_ROOT, { recursive: true })
  fs.writeFileSync(path.join(OUT_ROOT, 'repairs.json'), JSON.stringify(log, null, 1) + '\n')

  const kinds = {}
  for (const e of log) for (const f of e.fixes ?? []) {
    const k = f.fix.replace(/\(.*?\)|-?\d+/g, '').replace(/\s+/g, ' ').replace(/:.*?(moved|given)/, ': $1').trim()
    kinds[k] = (kinds[k] || 0) + 1
  }
  console.log({ packsRepaired: log.filter(e => e.repaired).length, packsUnrepairable: log.filter(e => !e.repaired).map(e => `${e.original}: ${e.error}`) })
  console.log(kinds)
}
