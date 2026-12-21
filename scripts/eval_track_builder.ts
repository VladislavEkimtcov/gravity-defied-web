#!/usr/bin/env node
// Rideability checks for the Rainbow Road AI builder (docs/neural-track-builder.md §8).
//
// --mode scratch (default): for held-out (val split) corpus tracks, one bot (--skill; 1 = the
// planner, 0.45 = heuristic) rides a flat run-up, the first --seed-segs segments of the real track,
// then --segs segments that are either the real track's own ("real") or the model's (one row per
// --weights file), conditioned on the real track's level and style. Paired by track. The bot gets
// --secs of simulated time with respawns; the score is how far into the built road it got. Style
// lines compare the roads: mean |dy/dx|, walls (dx <= 2, |dy| >= 8), vertical range (file units).
//
// --mode served: does exactly what the server does for each chunk (server/RainbowAi.ts pickChunk):
// seeds the model with a val track's 16-segment tail, judges candidates with the bot panel, takes
// one near the target difficulty, or lays a gentle bridge when none pass. --temp is ignored here:
// the server starts each chunk at RAINBOW_AI_TEMP and lets the bots' verdicts move it. Reports how many candidates
// a chunk takes, how often the bridge is needed, and the spread of difficulty served. Two --weights
// or more: each later one is also compared with the first, paired by chunk, with 90% intervals.
//   "First round" lines are about the raw candidates of each chunk's first round, before the server
// picks any: with --fixed-target <d> (every chunk asks for d, not the level's wave) they show whether
// the model follows the difficulty it is asked for. Served difficulty can't show that: picking the
// candidate nearest the target moves it toward the target whatever the model does.
//
//   node scripts/eval_track_builder.ts --weights server/bots/weights/track_builder.bin [--weights other.bin]
//        [--mode scratch|served] [--corpus runs/track_builder/corpus.bin] [--n 60] [--segs 128] [--seed-segs 0]
//        [--secs 90] [--temp 0.9] [--top-p 0.92] [--skill 1] [--league 1] [--seed 1] [--threads 2] [--json out.json]
//        [--fixed-target 0.4] [--jobs 1]
// "--weights markov" is Rainbow Road's Markov-style builder (server/bots/MarkovBuilder.ts), no model.
// Served mode with --jobs J rides J chunks at once (give it --threads J or so): same picks, sooner,
// but the seconds per chunk then say nothing about the server; measure those with --jobs 1.
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import type { RainbowDelta } from '../src/mp/rainbowAi.ts'
import { pickChunk, RAINBOW_AI_CANDIDATES, RAINBOW_AI_CHUNK_SEGS, RAINBOW_AI_SERVE_SEED, targetDifficulty } from '../server/RainbowAi.ts'
import { buildJudgeTrack, mulberry32, rideTrack, type Judgement, type RideResult } from '../server/bots/RoadJudge.ts'
import { RoadJudgePool } from '../server/bots/RoadJudgePool.ts'
import { MarkovBuilder } from '../server/bots/MarkovBuilder.ts'
import { TrackBuilderClient, type RoadBuilder } from '../server/bots/TrackBuilderClient.ts'

const { values } = parseArgs({
  options: {
    weights: { type: 'string', multiple: true, default: [] },
    mode: { type: 'string', default: 'scratch' },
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
    threads: { type: 'string', default: '2' },
    json: { type: 'string' },
    'fixed-target': { type: 'string' },
    jobs: { type: 'string', default: '1' },
  },
})

const N = Number(values.n)
const SEGS = Number(values.segs)
const SEED_SEGS = Math.max(0, Math.min(63, Number(values['seed-segs'])))
const SECS = Number(values.secs)
const TEMP = Number(values.temp)
const TOP_P = Number(values['top-p'])
const SKILL = Number(values.skill)
const LEAGUE = Number(values.league)
const JOBS = Math.max(1, Number(values.jobs))
const FIXED_TARGET = values['fixed-target'] === undefined ? null : Number(values['fixed-target'])
if (FIXED_TARGET !== null && !(FIXED_TARGET >= 0 && FIXED_TARGET <= 1)) throw new Error('--fixed-target must be 0..1')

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

/** N tracks at least `minLen` long, an even split over Easy / Medium / Pro, the same for every run. */
function pickTracks(all: CorpusTrack[], minLen: number): CorpusTrack[] {
  const usable = all.filter((t) => t.segs.length >= minLen)
  const rand = mulberry32(Number(values.seed))
  const picks: CorpusTrack[] = []
  for (let lv = 0; picks.length < N && lv < 3 * N; lv++) {
    const pool = usable.filter((t) => t.level === lv % 3)
    if (pool.length > 0) picks.push(pool[Math.floor(rand() * pool.length)])
  }
  console.log(`[eval] ${usable.length} val tracks long enough; using ${picks.length}`)
  return picks
}

const mean = (xs: number[]) => (xs.length === 0 ? NaN : xs.reduce((a, b) => a + b, 0) / xs.length)
const label = (w: string) => w === 'markov' ? w : `${path.basename(path.dirname(w))}/${path.basename(w)}`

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

type Row = RideResult & { slope: number; walls: number; range: number }

async function scratch(clients: RoadBuilder[]): Promise<Record<string, unknown>> {
  const picks = pickTracks(readValTracks(path.resolve(values.corpus)), SEED_SEGS + SEGS)
  const names = ['real', ...values.weights.map(label)]
  const rows: Record<string, Row[]> = Object.fromEntries(names.map((n) => [n, []]))
  const byLevel: Record<string, Row[][]> = Object.fromEntries(names.map((n) => [n, [[], [], []]]))
  for (const [i, t] of picks.entries()) {
    const seed = t.segs.slice(0, SEED_SEGS)
    const conts: RainbowDelta[][] = [t.segs.slice(SEED_SEGS, SEED_SEGS + SEGS)]
    for (const c of clients) {
      // targetY = anchorY: the drift governor keeps the road level overall, as the server does.
      const anchorY = seed.reduce((s, d) => s + d[1], 0)
      const r = await c.gen({ level: t.level, count: SEGS, anchorY, targetY: anchorY, meanDx: t.meanDx, roughness: t.roughness, seed: 1000 + i, seedDeltas: seed, temp: TEMP, topP: TOP_P })
      conts.push(r.deltas)
    }
    const line: string[] = []
    for (const [k, cont] of conts.entries()) {
      const { track, startX, endX } = buildJudgeTrack(cont, seed)
      const r: Row = { ...rideTrack(track, startX, endX, SKILL, { league: LEAGUE, secs: SECS, seed: i }), ...style(cont) }
      rows[names[k]].push(r)
      byLevel[names[k]][t.level].push(r)
      line.push(`${k === 0 ? 'real' : `ai${k}`} ${(r.reach * 100).toFixed(0).padStart(3)}%${r.done ? '*' : ' '}`)
    }
    console.log(`[eval] ${String(i + 1).padStart(3)} ${['E', 'M', 'P'][t.level]}  ${line.join('  ')}`)
  }
  const summary = (rs: Row[]) => {
    const ok = rs.filter((r) => r.entered)
    return {
      n: rs.length,
      entered: ok.length,
      done: rs.filter((r) => r.done).length,
      reach: mean(ok.map((r) => r.reach)),
      slope: mean(rs.map((r) => r.slope)),
      walls: mean(rs.map((r) => r.walls)),
      range: mean(rs.map((r) => r.range)),
    }
  }
  const results: Record<string, unknown> = {}
  console.log('\n[eval] built road reached (mean over rides that got onto it; * = finished)')
  for (const n of names) {
    const s = summary(rows[n])
    const lv = byLevel[n].map((r) => summary(r))
    results[n] = { all: s, easy: lv[0], medium: lv[1], pro: lv[2] }
    const f = (x: { reach: number; done: number; n: number }) => `${(x.reach * 100).toFixed(1)}% reach, ${x.done}/${x.n} finished`
    console.log(`  ${n}\n    ${f(s)}  |  E ${f(lv[0])}  M ${f(lv[1])}  P ${f(lv[2])}`)
    console.log(`    style: |dy/dx| ${s.slope.toFixed(2)}, walls ${s.walls.toFixed(1)}, vertical range ${s.range.toFixed(0)}`)
  }
  return { mode: 'scratch', segs: SEGS, seedSegs: SEED_SEGS, secs: SECS, temp: TEMP, topP: TOP_P, skill: SKILL, league: LEAGUE, results }
}

/**
 * On the server the lead-in is road the bots already rode, so here too: only val tracks whose
 * 16-segment tail the strongest panel rider gets through (else every candidate would fail on it).
 * Checked in a fixed shuffled order until each level has enough (checking all 3k takes long).
 */
async function rideableTails(all: CorpusTrack[], pool: RoadJudgePool): Promise<CorpusTrack[]> {
  const rand = mulberry32(Number(values.seed) + 99)
  const shuffled = all.map((t) => ({ t, k: rand() })).sort((a, b) => a.k - b.k).map((x) => x.t)
  const perLevel = Math.ceil(N / 3)
  const ok: CorpusTrack[] = []
  const full = (t: CorpusTrack) => ok.filter((o) => o.level === t.level).length >= perLevel
  const BATCH = 24
  for (let from = 0; from < shuffled.length && ok.length < 3 * perLevel; from += BATCH) {
    const batch = shuffled.slice(from, from + BATCH).filter((t) => t.segs.length >= RAINBOW_AI_SERVE_SEED && !full(t))
    const verdicts = await Promise.all(
      batch.map((t) => pool.judge({ piece: t.segs.slice(t.segs.length - RAINBOW_AI_SERVE_SEED), lead: [], league: LEAGUE, secs: 15, seed: 1, panel: [1] })),
    )
    for (const [k, t] of batch.entries()) if (verdicts[k].passable && !full(t)) ok.push(t)
  }
  return ok
}

/** One chunk of served mode; `first` holds its first-round candidates' difficulty (1 = impassable, as in the labels). */
type ServedRow = { track: number; level: number; target: number; bridge: boolean; difficulty: number | null; tried: number; ms: number; first: number[]; firstPassed: number }

/** Mean of `xs` with a 90% bootstrap interval. */
function interval(xs: number[]): { mean: number; lo: number; hi: number } {
  const rand = mulberry32(4242)
  const means = Array.from({ length: 4000 }, () => mean(xs.map(() => xs[Math.floor(rand() * xs.length)]))).sort((a, b) => a - b)
  return { mean: mean(xs), lo: means[200], hi: means[3799] }
}

/** `b` minus `a`, paired by chunk. "Off target" only over chunks where neither needed the bridge. */
function compare(a: ServedRow[], b: ServedRow[]) {
  const byTrack = new Map(a.map((r) => [r.track, r]))
  const pairs = b.flatMap((r) => (byTrack.has(r.track) ? [[byTrack.get(r.track)!, r] as const] : []))
  const both = pairs.filter(([x, y]) => !x.bridge && !y.bridge)
  const miss = (r: ServedRow) => Math.abs(r.difficulty! - r.target)
  return {
    bridgeShare: interval(pairs.map(([x, y]) => Number(y.bridge) - Number(x.bridge))),
    miss: interval(both.map(([x, y]) => miss(y) - miss(x))),
    firstPassShare: interval(pairs.map(([x, y]) => y.firstPassed / Math.max(1, y.first.length) - x.firstPassed / Math.max(1, x.first.length))),
  }
}

async function served(clients: RoadBuilder[]): Promise<Record<string, unknown>> {
  const all = readValTracks(path.resolve(values.corpus))
  const pool = new RoadJudgePool(Number(values.threads))
  const results: Record<string, unknown> = {}
  const allRows: ServedRow[][] = []
  try {
    const picks = pickTracks(await rideableTails(all, pool), RAINBOW_AI_SERVE_SEED)
    for (const [k, c] of clients.entries()) {
      const rows: ServedRow[] = []
      const rideOne = async (i: number, t: CorpusTrack) => {
        const lead = t.segs.slice(t.segs.length - RAINBOW_AI_SERVE_SEED)
        const target = FIXED_TARGET ?? targetDifficulty(t.level, i)
        const verdicts: Promise<Judgement>[] = []
        const t0 = Date.now()
        const pick = await pickChunk({
          gen: async (attempt, temp) =>
            (
              await c.gen({
                ...(c.takesDifficulty ? { difficulty: target } : {}),
                level: t.level,
                count: RAINBOW_AI_CHUNK_SEGS,
                anchorY: 0,
                targetY: 0,
                meanDx: t.meanDx,
                roughness: t.roughness,
                seed: 7000 + i * 31 + attempt,
                seedDeltas: lead,
                temp,
                topP: TOP_P,
              })
            ).deltas,
          judge: (req) => {
            const v = pool.judge(req)
            verdicts.push(v)
            return v
          },
          quitIfLeadBlocks: values.weights[k] === 'markov',
          lead,
          league: LEAGUE,
          target,
        })
        if (pick === null) return
        const ms = Date.now() - t0
        const first = (await Promise.all(verdicts)).slice(0, RAINBOW_AI_CANDIDATES)
        rows.push({
          track: i,
          level: t.level,
          target,
          bridge: pick.bridge,
          difficulty: pick.bridge ? null : pick.difficulty,
          tried: pick.tried,
          ms,
          first: first.map((v) => (v.passable ? v.difficulty : 1)),
          firstPassed: first.filter((v) => v.passable).length,
        })
        const verdict = pick.bridge ? 'BRIDGE' : `d ${pick.difficulty!.toFixed(2)}`
        console.log(`[served] ${String(i + 1).padStart(3)} ${['E', 'M', 'P'][t.level]} target ${target.toFixed(2)} -> ${verdict} (${pick.tried} tried, ${ms} ms)`)
      }
      let next = 0
      await Promise.all(
        Array.from({ length: JOBS }, async () => {
          while (next < picks.length) {
            const i = next++
            await rideOne(i, picks[i])
          }
        }),
      )
      rows.sort((a, b) => a.track - b.track)
      const out = rows
      const real = out.filter((p) => !p.bridge)
      const s = {
        chunks: out.length,
        bridges: out.length - real.length,
        triedPerChunk: mean(out.map((p) => p.tried)),
        msPerChunk: mean(out.map((p) => p.ms)),
        meanDifficulty: mean(real.map((p) => p.difficulty!)),
        meanMiss: mean(real.map((p) => Math.abs(p.difficulty! - p.target))),
        byFifths: [0, 1, 2, 3, 4].map((b) => real.filter((p) => Math.min(4, Math.floor(p.difficulty! * 5)) === b).length),
        firstPassShare: rows.reduce((a, r) => a + r.firstPassed, 0) / Math.max(1, rows.reduce((a, r) => a + r.first.length, 0)),
        firstDifficulty: interval(rows.map((r) => mean(r.first))),
        rows,
      }
      allRows.push(rows)
      results[label(values.weights[k])] = s
      console.log(
        `\n[served] ${label(values.weights[k])}: ${s.bridges}/${s.chunks} bridges, ${s.triedPerChunk.toFixed(1)} candidates and ` +
          `${(s.msPerChunk / 1000).toFixed(1)} s per chunk${JOBS > 1 ? ` (${JOBS} at once)` : ''}; difficulty mean ${s.meanDifficulty.toFixed(2)}, ` +
          `off target by ${s.meanMiss.toFixed(2)}; chunks by difficulty fifth ${s.byFifths.join(' ')}`,
      )
      const pm = (x: { mean: number; lo: number; hi: number }) => `${x.mean.toFixed(3)} (90%: ${x.lo.toFixed(3)} to ${x.hi.toFixed(3)})`
      console.log(`[served]   first round, before picking: ${(100 * s.firstPassShare).toFixed(1)}% passable, difficulty ${pm(s.firstDifficulty)}`)
      if (k > 0) {
        const d = compare(allRows[0], rows)
        console.log(
          `[served]   minus ${label(values.weights[0])}, paired: bridge share ${pm(d.bridgeShare)}, off target ${pm(d.miss)}, ` +
            `first-round passable share ${pm(d.firstPassShare)}`,
        )
      }
    }
  } finally {
    pool.close()
  }
  return { mode: 'served', fixedTarget: FIXED_TARGET, temp: TEMP, topP: TOP_P, league: LEAGUE, results }
}

async function main(): Promise<void> {
  const clients: RoadBuilder[] = []
  for (const w of values.weights) clients.push(w === 'markov' ? await MarkovBuilder.start() : await TrackBuilderClient.start(path.resolve(w)))
  try {
    const report = values.mode === 'served' ? await served(clients) : await scratch(clients)
    if (values.json) fs.writeFileSync(values.json, JSON.stringify(report, null, 2))
  } finally {
    for (const c of clients) c.close()
  }
}

await main()
