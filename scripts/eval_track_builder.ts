#!/usr/bin/env node
// Rideability check for the Rainbow Road AI builder (docs/neural-track-builder.md §6).
//
// For held-out (val split) corpus tracks, a bot rides: a flat run-up, the first --seed-segs segments
// of the real track (the model's seed; default 0, so the model starts a track from scratch, as it
// does for a quarter of its training windows), then --segs segments that are either the real
// track's own ("real") or the model's ("ai", one per --weights file), conditioned on the real
// track's level and style. Paired by track, so the only difference between rows is who built the
// road. The bot gets --secs of simulated time with respawns; the score is how far into the built
// road it got. --skill picks the server's bot (skill.ts: 1 = the planner, 0.5 = heuristic).
// Style lines compare the roads themselves: mean |dy/dx|, walls (dx <= 2, |dy| >= 8), and the
// vertical range (file units).
//
//   node scripts/eval_track_builder.ts --weights runs/track_builder_v1/best_f16.bin [--weights other.bin]
//        [--corpus runs/track_builder/corpus.bin] [--n 60] [--segs 128] [--seed-segs 0] [--secs 90] [--temp 0.9] [--top-p 0.92]
//        [--skill 1] [--league 1] [--seed 1] [--json out.json]
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { LevelLoader } from '../src/LevelLoader.ts'
import { ENGINE_SCALE, fixStart, newTrack, singleTrackPack, type Track } from '../src/editor/mrg.ts'
import { TICK_MS } from '../src/mp/protocol.ts'
import type { RainbowDelta } from '../src/mp/rainbowAi.ts'
import { FileStream } from '../src/utils/FileStream.ts'
import { RiderSim } from '../server/RiderSim.ts'
import { policyFor } from '../server/bots/skill.ts'
import { TrackBuilderClient } from '../server/bots/TrackBuilderClient.ts'

const { values } = parseArgs({
  options: {
    weights: { type: 'string', multiple: true, default: [] },
    corpus: { type: 'string', default: 'runs/track_builder/corpus.bin' },
    n: { type: 'string', default: '60' },
    segs: { type: 'string', default: '128' },
    'seed-segs': { type: 'string', default: '0' },
    secs: { type: 'string', default: '90' },
    temp: { type: 'string', default: '0.9' },
    'top-p': { type: 'string', default: '0.92' },
    skill: { type: 'string', default: '1' },
    league: { type: 'string', default: '1' },
    seed: { type: 'string', default: '1' },
    json: { type: 'string' },
  },
})

const SEED_SEGS = Math.max(0, Math.min(63, Number(values['seed-segs'])))
const N = Number(values.n)
const SEGS = Number(values.segs)
const SECS = Number(values.secs)
const TEMP = Number(values.temp)
const TOP_P = Number(values['top-p'])
const SKILL = Number(values.skill)
const LEAGUE = Number(values.league)

type CorpusTrack = { level: number; meanDx: number; roughness: number; segs: RainbowDelta[] }

/** GDTK v1 (scripts/build_track_corpus.mjs): the val split only. */
function readValTracks(file: string): CorpusTrack[] {
  const b = fs.readFileSync(file)
  if (b.readUInt32LE(0) !== 0x4b544447) throw new Error(`${file} is not a GDTK corpus`)
  const count = b.readUInt32LE(8)
  const segBase = 64 + count * 24
  const out: CorpusTrack[] = []
  for (let i = 0; i < count; i++) {
    const o = 64 + i * 24
    if (b[o + 13] !== 1) continue
    const off = Number(b.readBigUInt64LE(o))
    const len = b.readUInt32LE(o + 8)
    const segs: RainbowDelta[] = []
    for (let k = 0; k < len; k++) segs.push([b[segBase + (off + k) * 2], b.readInt8(segBase + (off + k) * 2 + 1)])
    out.push({ level: b[o + 12], meanDx: b.readFloatLE(o + 16), roughness: b.readFloatLE(o + 20), segs })
  }
  return out
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Run-up, seed, continuation, then a flat run-out with the finish on it. */
function buildTrack(seed: RainbowDelta[], cont: RainbowDelta[]): { track: Track; contStartX: number; contEndX: number } {
  const t = newTrack('eval')
  const pts: [number, number][] = []
  let x = 0
  let y = 0
  pts.push([x, y])
  for (let i = 0; i < 8; i++) pts.push([(x += 25), y])
  for (const [dx, dy] of seed) pts.push([(x += dx), (y += dy)])
  const contStartX = x
  for (const [dx, dy] of cont) pts.push([(x += dx), (y += dy)])
  const contEndX = x
  for (let i = 0; i < 12; i++) pts.push([(x += 25), y])
  t.points = pts
  t.startX = 40 * ENGINE_SCALE
  t.finishX = (contEndX + 20) * ENGINE_SCALE
  return { track: fixStart(t), contStartX, contEndX }
}

type Ride = { reach: number; done: boolean; seedOk: boolean; attempts: number; slope: number; walls: number; range: number }

function style(cont: RainbowDelta[]): { slope: number; walls: number; range: number } {
  let y = 0
  let lo = 0
  let hi = 0
  let slope = 0
  let walls = 0
  for (const [dx, dy] of cont) {
    slope += Math.abs(dy / dx)
    if (dx <= 2 && Math.abs(dy) >= 8) walls++
    y += dy
    lo = Math.min(lo, y)
    hi = Math.max(hi, y)
  }
  return { slope: slope / Math.max(1, cont.length), walls, range: hi - lo }
}

function ride(track: Track, contStartX: number, contEndX: number): Ride {
  const bytes = singleTrackPack(track)
  const loader = new LevelLoader(new FileStream(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer))
  loader.loadLevel(0, 0)
  const sim = new RiderSim(loader)
  sim.physics.setMode(1)
  sim.physics.setMotoLeague(LEAGUE)
  const policy = policyFor(SKILL, null, mulberry32(contStartX ^ contEndX))
  let now = 0
  let maxX = -Infinity
  let attempts = 0
  let done = false
  sim.spawn(now, policy, [])
  attempts++
  while (now < SECS * 1000 && !done) {
    now += TICK_MS
    for (const ev of sim.tick(now, policy)) {
      if (ev.type === 'runStart') attempts++
      if (ev.type === 'finish') done = true
    }
    const p = sim.physics.bikeParts
    const x = Math.max(p[1].motoComponents[5].xF16, p[2].motoComponents[5].xF16) / 2 / ENGINE_SCALE
    if (x > maxX) maxX = x
  }
  const reach = Math.max(0, Math.min(1, (maxX - contStartX) / (contEndX - contStartX)))
  return { reach: done ? 1 : reach, done, seedOk: maxX >= contStartX, attempts }
}

async function main(): Promise<void> {
  // 2D collision: the heuristic controller reads the ground as drawn (the 3D view lowers it 8 units).
  LevelLoader.isEnabledPerspective = false
  const all = readValTracks(path.resolve(values.corpus))
  const usable = all.filter((t) => t.segs.length >= SEED_SEGS + SEGS)
  const rand = mulberry32(Number(values.seed))
  const picks: CorpusTrack[] = []
  // Even split over Easy / Medium / Pro.
  for (let lv = 0; picks.length < N && lv < 3 * N; lv++) {
    const pool = usable.filter((t) => t.level === lv % 3)
    if (pool.length > 0) picks.push(pool[Math.floor(rand() * pool.length)])
  }
  console.log(`[eval] ${usable.length} val tracks long enough; riding ${picks.length} x (${['real', ...values.weights.map((w) => path.basename(path.dirname(w)) + '/' + path.basename(w))].join(', ')})`)

  const clients: TrackBuilderClient[] = []
  for (const w of values.weights) clients.push(await TrackBuilderClient.start(path.resolve(w)))

  const names = ['real', ...values.weights]
  const rows: Record<string, Ride[]> = Object.fromEntries(names.map((n) => [n, []]))
  const byLevel: Record<string, Ride[][]> = Object.fromEntries(names.map((n) => [n, [[], [], []]]))
  for (const [i, t] of picks.entries()) {
    const seed = t.segs.slice(0, SEED_SEGS)
    const conts: RainbowDelta[][] = [t.segs.slice(SEED_SEGS, SEED_SEGS + SEGS)]
    for (const c of clients) {
      const anchorY = seed.reduce((s, d) => s + d[1], 0)
      // targetY = anchorY: the drift governor keeps the road level overall, as the server does.
      const r = await c.gen({ level: t.level, count: SEGS, anchorY, targetY: anchorY, meanDx: t.meanDx, roughness: t.roughness, seed: 1000 + i, seedDeltas: seed, temp: TEMP, topP: TOP_P })
      conts.push(r.deltas)
    }
    const line: string[] = []
    for (const [k, cont] of conts.entries()) {
      const { track, contStartX, contEndX } = buildTrack(seed, cont)
      const r = { ...ride(track, contStartX, contEndX), ...style(cont) }
      rows[names[k]].push(r)
      byLevel[names[k]][t.level].push(r)
      line.push(`${k === 0 ? 'real' : `ai${k}`} ${(r.reach * 100).toFixed(0).padStart(3)}%${r.done ? '*' : ' '}`)
    }
    console.log(`[eval] ${String(i + 1).padStart(3)} ${['E', 'M', 'P'][t.level]}  ${line.join('  ')}`)
  }
  for (const c of clients) c.close()

  const summary = (rs: Ride[]) => {
    const ok = rs.filter((r) => r.seedOk)
    const mean = (xs: number[]) => (xs.length === 0 ? NaN : xs.reduce((a, b) => a + b, 0) / xs.length)
    return {
      n: rs.length,
      seedOk: ok.length,
      done: rs.filter((r) => r.done).length,
      reach: mean(ok.map((r) => r.reach)),
      median: ok.map((r) => r.reach).sort((a, b) => a - b)[Math.floor(ok.length / 2)] ?? NaN,
      slope: mean(rs.map((r) => r.slope)),
      walls: mean(rs.map((r) => r.walls)),
      range: mean(rs.map((r) => r.range)),
    }
  }
  const report: Record<string, unknown> = { segs: SEGS, secs: SECS, temp: TEMP, topP: TOP_P, skill: SKILL, seedSegs: SEED_SEGS, results: {} }
  console.log('\n[eval] continuation reached (mean over rides that got through the seed; * = finished)')
  for (const n of names) {
    const s = summary(rows[n])
    const lv = byLevel[n].map((r) => summary(r))
    ;(report.results as Record<string, unknown>)[n] = { all: s, easy: lv[0], medium: lv[1], pro: lv[2] }
    const f = (x: { reach: number; done: number; n: number }) => `${(x.reach * 100).toFixed(1)}% reach, ${x.done}/${x.n} finished`
    console.log(`  ${n}\n    ${f(s)}  |  E ${f(lv[0])}  M ${f(lv[1])}  P ${f(lv[2])}`)
    console.log(`    style: |dy/dx| ${s.slope.toFixed(2)}, walls ${s.walls.toFixed(1)}, vertical range ${s.range.toFixed(0)}`)
  }
  if (values.json) fs.writeFileSync(values.json, JSON.stringify(report, null, 2))
}

await main()
