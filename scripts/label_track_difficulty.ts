#!/usr/bin/env node
// Labels the track builder's training corpus with how hard each stretch is for the bots, so the model
// can learn difficulty (docs/neural-track-builder.md §9). Each track is cut into 32-segment windows;
// the bot panel (server/bots/RoadJudge.ts: demo AI, heuristic, light and full planner) rides each one,
// coming in from the 16 segments before it, exactly as the server judges Rainbow Road chunks.
//
// Output: text, one line per window, appended as it goes:
//   # GDDF v1 tracks=61179 window=32 ...     (header; the trainer checks the track count)
//   <track index> <window index> <label>     (label 0..100 = difficulty in percent, 255 = impassable)
// Windows go in a fixed shuffled order, so a run stopped early still covers the corpus evenly, and
// running the same command again skips what is already in the file and carries on.
//
//   node scripts/label_track_difficulty.ts [--corpus runs/track_builder/corpus.bin]
//        [--out runs/track_builder/difficulty.tsv] [--threads 6] [--limit 0] [--secs 15] [--league 1]
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import type { RainbowDelta } from '../src/mp/rainbowAi.ts'
import { JUDGE_PANEL, mulberry32 } from '../server/bots/RoadJudge.ts'
import { RoadJudgePool } from '../server/bots/RoadJudgePool.ts'

const WINDOW = 32
const LEAD = 16
/** Shorter last windows are left unlabeled. */
const MIN_PIECE = 8

const { values } = parseArgs({
  options: {
    corpus: { type: 'string', default: 'runs/track_builder/corpus.bin' },
    out: { type: 'string', default: 'runs/track_builder/difficulty.tsv' },
    threads: { type: 'string', default: '6' },
    limit: { type: 'string', default: '0' },
    secs: { type: 'string', default: '15' },
    league: { type: 'string', default: '1' },
  },
})

type Window = { track: number; w: number; piece: RainbowDelta[]; lead: RainbowDelta[] }

function readWindows(file: string): { tracks: number; windows: Window[] } {
  const b = fs.readFileSync(file)
  if (b.readUInt32LE(0) !== 0x4b544447) throw new Error(`${file} is not a GDTK corpus`)
  const count = b.readUInt32LE(8)
  const segBase = 64 + count * 24
  const windows: Window[] = []
  for (let t = 0; t < count; t++) {
    const o = 64 + t * 24
    const off = Number(b.readBigUInt64LE(o))
    const len = b.readUInt32LE(o + 8)
    const seg = (k: number): RainbowDelta => [b[segBase + (off + k) * 2], b.readInt8(segBase + (off + k) * 2 + 1)]
    for (let w = 0; w * WINDOW < len; w++) {
      const from = w * WINDOW
      const to = Math.min(len, from + WINDOW)
      if (to - from < MIN_PIECE) continue
      const piece: RainbowDelta[] = []
      for (let k = from; k < to; k++) piece.push(seg(k))
      const lead: RainbowDelta[] = []
      for (let k = Math.max(0, from - LEAD); k < from; k++) lead.push(seg(k))
      windows.push({ track: t, w, piece, lead })
    }
  }
  return { tracks: count, windows }
}

async function main(): Promise<void> {
  const corpus = path.resolve(values.corpus)
  const out = path.resolve(values.out)
  const secs = Number(values.secs)
  const league = Number(values.league)
  const threads = Math.max(1, Number(values.threads))
  const limit = Number(values.limit)

  const { tracks, windows } = readWindows(corpus)
  // Fixed shuffle: any prefix is an even sample of the corpus.
  const rand = mulberry32(20261221)
  for (let i = windows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[windows[i], windows[j]] = [windows[j], windows[i]]
  }

  const done = new Set<string>()
  if (fs.existsSync(out)) {
    const text = fs.readFileSync(out, 'utf8')
    const header = text.split('\n')[0]
    if (!header.includes(`tracks=${tracks} `)) throw new Error(`${out} was made for another corpus (${header}); move it away or pass another --out`)
    for (const line of text.split('\n')) {
      const m = /^(\d+) (\d+) (\d+)$/.exec(line)
      if (m) done.add(`${m[1]} ${m[2]}`)
    }
  } else {
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, `# GDDF v1 tracks=${tracks} window=${WINDOW} lead=${LEAD} panel=${JUDGE_PANEL.join(',')} secs=${secs} league=${league}\n`)
  }
  const todo = windows.filter((w) => !done.has(`${w.track} ${w.w}`))
  const target = limit > 0 ? Math.min(limit, todo.length) : todo.length
  console.log(`[label] ${windows.length} windows in ${tracks} tracks; ${done.size} already labeled; labeling ${target} with ${threads} threads -> ${out}`)

  const pool = new RoadJudgePool(threads)
  const t0 = Date.now()
  let next = 0
  let finished = 0
  let impassable = 0
  let pendingLines: string[] = []
  const flush = () => {
    if (pendingLines.length > 0) fs.appendFileSync(out, pendingLines.join(''))
    pendingLines = []
  }
  const worker = async () => {
    while (next < target) {
      const win = todo[next++]
      const j = await pool.judge({ piece: win.piece, lead: win.lead, league, secs, seed: win.track * 131 + win.w })
      const label = j.passable ? Math.round(j.difficulty * 100) : 255
      if (label === 255) impassable++
      pendingLines.push(`${win.track} ${win.w} ${label}\n`)
      finished++
      if (finished % 200 === 0 || finished === target) {
        flush()
        const rate = finished / ((Date.now() - t0) / 1000)
        const eta = (target - finished) / Math.max(rate, 1e-9)
        console.log(
          `[label] ${finished}/${target} (${((100 * finished) / target).toFixed(1)}%), ${rate.toFixed(1)}/s, ` +
            `${((100 * impassable) / finished).toFixed(1)}% impassable, ETA ${(eta / 3600).toFixed(1)} h`,
        )
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: threads * 2 }, () => worker()))
  } finally {
    flush()
    pool.close()
  }
  console.log(`[label] done: ${finished} labeled this run, ${done.size + finished} in ${out}`)
}

await main()
