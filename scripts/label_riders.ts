#!/usr/bin/env node
// Runs the bot panel (server/bots/RoadJudge.ts: demo AI, heuristic, light and full planner) over pieces of
// road and writes down how each rider did and where it crashed, for the track builder and the road critic
// (docs/neural-track-builder.md §11). It is the CPU half of the v2 night; ml/track_builder_v2.py is the
// GPU half, and they talk through files in --dir:
//   queue/<name>.jsonl    drafts to judge first, one {"lead":[[dx,dy],..],"piece":[..],...} per line
//                         (written elsewhere and renamed into place); the newest file goes first
//   labels/<name>.jsonl   one line per judged draft: {"i":<line number>,"r":[rider, ..]}
//   labels/corpus.jsonl   real track windows, judged when the queue is empty: {"t":<track>,"w":<window>,"r":[..]}
//   pause, stop           while these files exist: judge nothing / finish and exit
//   load                  percent of the threads to use (`echo 50 > load`), to quiet the fans; read every 5 s
// Rider: [finished 0|1, share of the piece reached 0..1, attempts, ms, [segment of each crash], segment it was stuck on or null,
// how lively the ride was 0..1 (RoadJudge.rideFun), null if it didn't finish; missing in labels from before 2026-12-22]
// (segments count from 0 at the start of the piece; -1 = on the road before it). "alone":1 = ridden without its lead.
//
// Everything is appended as it is done, so it can be killed at any time and run again. Windows go in the
// same shuffled order as scripts/label_track_difficulty.ts, after the ones in its file (--skip).
//
//   node scripts/label_riders.ts --dir runs/track_builder_v2 [--threads 6] [--limit 0]
//        [--corpus runs/track_builder/corpus.bin] [--skip runs/track_builder/difficulty.tsv]
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import type { RainbowDelta } from '../src/mp/rainbowAi.ts'
import { RAINBOW_AI_JUDGE_SECS } from '../server/RainbowAi.ts'
import { JUDGE_PANEL, mulberry32, rideFun, type RideResult } from '../server/bots/RoadJudge.ts'
import { RoadJudgePool } from '../server/bots/RoadJudgePool.ts'

const WINDOW = 32
const LEAD = 16
const MIN_PIECE = 8

const { values } = parseArgs({
  options: {
    dir: { type: 'string', default: 'runs/track_builder_v2' },
    corpus: { type: 'string', default: 'runs/track_builder/corpus.bin' },
    skip: { type: 'string', default: 'runs/track_builder/difficulty.tsv' },
    threads: { type: 'string', default: '6' },
    limit: { type: 'string', default: '0' },
  },
})
const dir = path.resolve(values.dir)
const queueDir = path.join(dir, 'queue')
const labelDir = path.join(dir, 'labels')
const threads = Math.max(1, Number(values.threads))
const limit = Number(values.limit)

type Job = { out: string; key: Record<string, number>; piece: RainbowDelta[]; lead: RainbowDelta[]; seed: number }

/** Lines of a JSONL file that parse: a kill can leave the last one cut short. */
function readLines<T>(file: string): T[] {
  if (!fs.existsSync(file)) return []
  return fs.readFileSync(file, 'utf8').split('\n').flatMap((l) => {
    try {
      return l === '' ? [] : [JSON.parse(l) as T]
    } catch {
      return []
    }
  })
}

/** Ends a line cut short by a kill, so the next append starts on its own line. */
function mendTail(file: string): void {
  if (!fs.existsSync(file)) return
  const b = fs.readFileSync(file)
  if (b.length > 0 && b[b.length - 1] !== 10) fs.appendFileSync(file, '\n')
}

function* corpusJobs(): Generator<Job> {
  const b = fs.readFileSync(path.resolve(values.corpus))
  if (b.readUInt32LE(0) !== 0x4b544447) throw new Error('not a GDTK corpus')
  const count = b.readUInt32LE(8)
  const segBase = 64 + count * 24
  const windows: [number, number][] = []
  for (let t = 0; t < count; t++) {
    const len = b.readUInt32LE(64 + t * 24 + 8)
    for (let w = 0; w * WINDOW < len; w++) if (Math.min(len, (w + 1) * WINDOW) - w * WINDOW >= MIN_PIECE) windows.push([t, w])
  }
  const rand = mulberry32(20261221)
  for (let i = windows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[windows[i], windows[j]] = [windows[j], windows[i]]
  }
  const out = path.join(labelDir, 'corpus.jsonl')
  mendTail(out)
  const done = new Set(readLines<{ t: number; w: number }>(out).map((l) => `${l.t} ${l.w}`))
  if (fs.existsSync(values.skip)) {
    for (const l of fs.readFileSync(values.skip, 'utf8').split('\n')) if (l !== '' && l[0] !== '#') done.add(l.split(' ').slice(0, 2).join(' '))
  }
  console.log(`[riders] ${windows.length} corpus windows, ${done.size} already judged`)
  for (const [t, w] of windows) {
    if (done.has(`${t} ${w}`)) continue
    const off = Number(b.readBigUInt64LE(64 + t * 24))
    const len = b.readUInt32LE(64 + t * 24 + 8)
    const cut = (from: number, to: number): RainbowDelta[] =>
      Array.from({ length: to - from }, (_, k) => [b[segBase + (off + from + k) * 2], b.readInt8(segBase + (off + from + k) * 2 + 1)])
    const from = w * WINDOW
    yield { out, key: { t, w }, piece: cut(from, Math.min(len, from + WINDOW)), lead: cut(Math.max(0, from - LEAD), from), seed: t * 131 + w }
  }
}

// Drafts waiting, newest file first. The queue is only looked at again every few seconds.
const seen = new Set<string>()
let drafts: Job[] = []
let lookedAt = 0
function nextDraft(): Job | undefined {
  if (Date.now() - lookedAt > 3000) {
    lookedAt = Date.now()
    const files = fs.readdirSync(queueDir).filter((f) => f.endsWith('.jsonl') && !seen.has(f))
    files.sort((a, b) => fs.statSync(path.join(queueDir, a)).mtimeMs - fs.statSync(path.join(queueDir, b)).mtimeMs)
    for (const f of files) {
      seen.add(f)
      const out = path.join(labelDir, f)
      mendTail(out)
      const done = new Set(readLines<{ i: number }>(out).map((l) => l.i))
      const jobs = readLines<{ lead: RainbowDelta[]; piece: RainbowDelta[] }>(path.join(queueDir, f)).flatMap((d, i) =>
        done.has(i) ? [] : [{ out, key: { i }, piece: d.piece, lead: d.lead, seed: 1_000_003 + i }],
      )
      console.log(`[riders] ${f}: ${jobs.length} drafts to judge, ${done.size} done`)
      drafts = [...jobs, ...drafts]
    }
  }
  return drafts.shift()
}

/** The segment of the piece that holds x (file units past its start). */
function segmentAt(piece: readonly RainbowDelta[], x: number): number {
  if (x < 0) return -1
  let at = 0
  for (let k = 0; k < piece.length; k++) if (x < (at += piece[k][0])) return k
  return piece.length - 1
}

const rider = (piece: readonly RainbowDelta[], r: RideResult) => [
  r.done ? 1 : 0,
  Number(r.reach.toFixed(3)),
  r.attempts,
  r.ms,
  r.falls.map((x) => segmentAt(piece, x)),
  r.stall === null ? null : segmentAt(piece, r.stall),
  r.done ? Number(rideFun(r.feel).toFixed(3)) : null,
]

/**
 * The strongest rider goes first. If the road before the piece stops even that one, the ride says
 * nothing about the piece (and the server never builds on such road), so all four ride the piece on
 * its own, from the flat run-up: "alone":1 in the output.
 */
async function ride(pool: RoadJudgePool, job: Job): Promise<{ rides: RideResult[]; alone: boolean }> {
  const base = { piece: job.piece, league: 1, secs: RAINBOW_AI_JUDGE_SECS, seed: job.seed }
  const weaker = JUDGE_PANEL.slice(0, -1)
  const best = (await pool.judge({ ...base, lead: job.lead, panel: JUDGE_PANEL.slice(-1) })).rides[0]
  if (!best.entered && job.lead.length > 0) return { rides: (await pool.judge({ ...base, lead: [] })).rides, alone: true }
  return { rides: [...(await pool.judge({ ...base, lead: job.lead, panel: weaker })).rides, best], alone: false }
}

async function main(): Promise<void> {
  fs.mkdirSync(queueDir, { recursive: true })
  fs.mkdirSync(labelDir, { recursive: true })
  const corpus = corpusJobs()
  const pool = new RoadJudgePool(threads)
  const buffers = new Map<string, string>()
  const flush = () => {
    for (const [file, text] of buffers) fs.appendFileSync(file, text)
    buffers.clear()
  }
  let stopping = false
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => (stopping = true))
  const timer = setInterval(flush, 2000)
  let started = 0
  let finished = 0
  const t0 = Date.now()
  let load = 1
  const readLoad = () => {
    const file = path.join(dir, 'load')
    const pct = fs.existsSync(file) ? Number(fs.readFileSync(file, 'utf8')) : 100
    load = pct >= 1 && pct <= 100 ? pct / 100 : 1
  }
  readLoad()
  const loadTimer = setInterval(readLoad, 5000)
  // Two spare lanes keep the threads fed at full load; below that, a lane is a busy thread.
  const lanesOpen = () => (load >= 1 ? threads + 2 : Math.max(1, Math.round(threads * load)))
  const lane = async (index: number) => {
    while (!stopping && !fs.existsSync(path.join(dir, 'stop')) && (limit === 0 || started < limit)) {
      if (index >= lanesOpen() || fs.existsSync(path.join(dir, 'pause'))) {
        await new Promise((r) => setTimeout(r, 1000))
        continue
      }
      const job = nextDraft() ?? (corpus.next().value as Job | undefined)
      if (job === undefined) {
        await new Promise((r) => setTimeout(r, 1000))
        continue
      }
      started++
      const { rides, alone } = await ride(pool, job)
      buffers.set(job.out, (buffers.get(job.out) ?? '') + JSON.stringify({ ...job.key, ...(alone ? { alone: 1 } : {}), r: rides.map((r) => rider(job.piece, r)) }) + '\n')
      if (++finished % 500 === 0) console.log(`[riders] ${new Date().toISOString()} ${finished} judged, ${(finished / ((Date.now() - t0) / 1000)).toFixed(1)}/s, ${drafts.length} drafts waiting`)
    }
  }
  await Promise.all(Array.from({ length: threads + 2 }, (_, i) => lane(i)))
  clearInterval(timer)
  clearInterval(loadTimer)
  flush()
  pool.close()
  console.log(`[riders] stopped after ${finished}`)
}

await main()
