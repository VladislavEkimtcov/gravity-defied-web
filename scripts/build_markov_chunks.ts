#!/usr/bin/env node
// Builds the chunk bank of Rainbow Road - Markov-style builder (server/bots/MarkovBuilder.ts): every
// corpus window the bot panel has ridden to the end, with the road that led into it and its difficulty.
//
// Needs the corpus (scripts/build_track_corpus.mjs) and the panel's labels for it
// (scripts/label_track_difficulty.ts). The more windows are labeled, the bigger the bank: after a longer
// labeling run, run this again and commit the new bank.
//
// The strongest bot also has to ride out of each chunk's own last stretch from a flat run-up, as it will
// when the server judges what comes after it: a chunk ending in the middle of a big obstacle would fail
// every candidate for the next one. That takes a few minutes per thousand chunks; verdicts are kept in
// --exits, so running this again only rides the new chunks.
//
//   node scripts/build_markov_chunks.ts [--corpus runs/track_builder/corpus.bin]
//        [--labels runs/track_builder/difficulty.tsv] [--exits runs/track_builder/markov_exits.tsv]
//        [--threads 4] [--out server/bots/markov_chunks.bin]
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { encodeBank, MARKOV_BANK_PATH, type MarkovChunk } from '../server/bots/MarkovBuilder.ts'
import { RoadJudgePool } from '../server/bots/RoadJudgePool.ts'
import { RAINBOW_AI_BRIDGE, RAINBOW_AI_JUDGE_SECS, RAINBOW_AI_SERVE_SEED } from '../server/RainbowAi.ts'
import type { RainbowDelta } from '../src/mp/rainbowAi.ts'

/** Shorter chunks (file units) are needle combs and track ends: too little road for the judging they cost. */
const MIN_LENGTH = 120
/** Flatter than this is no road to speak of; taller is mostly one long fall. */
const MIN_HEIGHT = 6
const MAX_HEIGHT = 700

const { values } = parseArgs({
  options: {
    corpus: { type: 'string', default: 'runs/track_builder/corpus.bin' },
    labels: { type: 'string', default: 'runs/track_builder/difficulty.tsv' },
    exits: { type: 'string', default: 'runs/track_builder/markov_exits.tsv' },
    threads: { type: 'string', default: '4' },
    out: { type: 'string', default: MARKOV_BANK_PATH },
  },
})

const corpus = fs.readFileSync(path.resolve(values.corpus))
if (corpus.readUInt32LE(0) !== 0x4b544447) throw new Error(`${values.corpus} is not a GDTK corpus`)
const tracks = corpus.readUInt32LE(8)
const segBase = 64 + tracks * 24

const lines = fs.readFileSync(path.resolve(values.labels), 'utf8').split('\n')
const header = /^# GDDF v1 tracks=(\d+) window=(\d+) lead=(\d+) /.exec(lines[0])
if (header === null) throw new Error(`${values.labels} is not a difficulty label file`)
if (Number(header[1]) !== tracks) throw new Error(`${values.labels} is for a corpus with ${header[1]} tracks; this one has ${tracks}`)
const WINDOW = Number(header[2])
const LEAD = Number(header[3])

const drops = { impassable: 0, short: 0, flat: 0, tall: 0, duplicate: 0 }
const seen = new Set<string>()
const chunks: (MarkovChunk & { id: string })[] = []
let labeled = 0
for (const line of lines) {
  const m = /^(\d+) (\d+) (\d+)$/.exec(line)
  if (m === null) continue
  labeled++
  const [track, window, label] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (label > 100) {
    drops.impassable++
    continue
  }
  const o = 64 + track * 24
  const off = Number(corpus.readBigUInt64LE(o))
  const len = corpus.readUInt32LE(o + 8)
  const segs = (from: number, to: number): RainbowDelta[] => {
    const out: RainbowDelta[] = []
    for (let k = from; k < to; k++) out.push([corpus[segBase + (off + k) * 2], corpus.readInt8(segBase + (off + k) * 2 + 1)])
    return out
  }
  const from = window * WINDOW
  const deltas = segs(from, Math.min(len, from + WINDOW))
  let x = 0
  let y = 0
  let lo = 0
  let hi = 0
  for (const [dx, dy] of deltas) {
    x += dx
    y += dy
    lo = Math.min(lo, y)
    hi = Math.max(hi, y)
  }
  const key = deltas.join(' ')
  if (x < MIN_LENGTH) drops.short++
  else if (hi - lo < MIN_HEIGHT) drops.flat++
  else if (hi - lo > MAX_HEIGHT) drops.tall++
  else if (seen.has(key)) drops.duplicate++
  else {
    seen.add(key)
    chunks.push({ id: `${track} ${window}`, source: track, level: corpus[o + 12], difficulty: label / 100, lead: segs(Math.max(0, from - LEAD), from), deltas })
  }
}

// Exits: "<track> <window> <1 rideable, 0 not>" per line, for this corpus.
const exitsPath = path.resolve(values.exits)
const exitsHeader = `# markov exits v1 tracks=${tracks} window=${WINDOW}`
const exits = new Map<string, boolean>()
if (fs.existsSync(exitsPath)) {
  const text = fs.readFileSync(exitsPath, 'utf8')
  if (text.split('\n')[0] !== exitsHeader) throw new Error(`${values.exits} was made for another corpus; move it away or pass another --exits`)
  for (const line of text.split('\n')) {
    const m = /^(\d+ \d+) ([01])$/.exec(line)
    if (m !== null) exits.set(m[1], m[2] === '1')
  }
} else {
  fs.writeFileSync(exitsPath, exitsHeader + '\n')
}
const todo = chunks.filter((c) => !exits.has(c.id))
if (todo.length > 0) {
  const threads = Math.max(1, Number(values.threads))
  console.log(`[markov] riding out of ${todo.length} chunks with ${threads} threads`)
  const pool = new RoadJudgePool(threads)
  let next = 0
  let done = 0
  const worker = async () => {
    while (next < todo.length) {
      const c = todo[next++]
      const tail = [...c.lead, ...c.deltas].slice(-RAINBOW_AI_SERVE_SEED)
      const v = await pool.judge({ piece: RAINBOW_AI_BRIDGE, lead: tail, league: 1, secs: RAINBOW_AI_JUDGE_SECS, seed: 1, panel: [1] })
      exits.set(c.id, v.passable)
      fs.appendFileSync(exitsPath, `${c.id} ${v.passable ? 1 : 0}\n`)
      if (++done % 500 === 0) console.log(`[markov] ${done}/${todo.length}`)
    }
  }
  try {
    await Promise.all(Array.from({ length: threads * 2 }, worker))
  } finally {
    pool.close()
  }
}
const bank = chunks.filter((c) => exits.get(c.id))
const badExits = chunks.length - bank.length

// Corpus order, so the file doesn't depend on the order the labeler finished in.
bank.sort((a, b) => a.source - b.source)

const bytes = encodeBank(bank)
fs.writeFileSync(path.resolve(values.out), bytes)
console.log(`[markov] ${labeled} labeled windows, left out: ${Object.entries(drops).map(([k, n]) => `${n} ${k}`).join(', ')}, ${badExits} with a blocked exit`)
console.log(`[markov] ${bank.length} chunks of ${new Set(bank.map((c) => c.source)).size} tracks, ${(bytes.length / 1024).toFixed(0)} KB -> ${values.out}`)
