#!/usr/bin/env node
// Downloads published human runs from Gravity Defied Online (https://gravity.atmel-tech.com, a
// sibling MIT project whose physics is bit-compatible with ours) and writes them as demonstrations
// for native/vision_trainer.cpp --human. Only replays that carry per-tick keyboard/button inputs are
// used; the trainer replays each one in C++ and rejects any that do not finish exactly.
//   node scripts/human_runs.mjs [--out runs/human/human_runs.bin] [--per-cell 20]
// Output records (same as scripts/planner_demos.mjs): int32 pack (0 = levels.mrg), level, track,
// league, steps, then `steps` action bytes (index into NEURAL_ACTIONS), then float32 time (s).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { actionToIndex } from '../server/bots/obs.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'runs/human/human_runs.bin' },
    cache: { type: 'string', default: 'runs/human/cache' },
    'per-cell': { type: 'string', default: '20' },
    'delay-ms': { type: 'string', default: '400' },
  },
})
const BASE = 'https://gravity.atmel-tech.com'
const PER_CELL = Number(values['per-cell'])
const DELAY = Number(values['delay-ms'])
const cacheDir = path.resolve(repoRoot, values.cache)
fs.mkdirSync(cacheDir, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** GET JSON with an on-disk cache, one request at a time and a pause between network requests. */
async function getJson(url, cacheName) {
  const file = path.join(cacheDir, cacheName.replace(/[^\w.-]+/g, '_') + '.json')
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(DELAY * (attempt + 1))
    const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'gd-bot-trainer' } })
    if (res.status === 429 || res.status >= 500) continue
    if (!res.ok) return null
    const text = await res.text()
    if (!text) continue
    fs.writeFileSync(file, text)
    return JSON.parse(text)
  }
  return null
}

const chunks = []
let cells = 0
let usable = 0
let skipped = 0
for (let level = 0; level < 3; level++)
  for (let track = 0; track < 10; track++)
    for (let league = 0; league < 4; league++) {
      const q = `difficulty=${level}&track=${track}&league=${league}&limit=${PER_CELL}&offset=0`
      const board = await getJson(`${BASE}/api/standard-track/scores?${q}`, `scores_${level}_${track}_${league}`)
      cells++
      let kept = 0
      for (const s of board?.scores ?? []) {
        if (!s.hasReplay || !s.replayKey) continue
        const params = new URLSearchParams({ player: s.name, key: s.replayKey, controls: '1' })
        const rep = (await getJson(`${BASE}/api/ghost-replay?${params}`, `replay_${s.replayKey}_${s.name}`))?.replay
        const runs = rep?.inputRuns
        if (!Array.isArray(runs) || !['keyboard', 'buttons'].includes(String(rep.inputSource))) {
          skipped++
          continue
        }
        const actions = []
        for (const [count, throttle, lean] of runs) for (let i = 0; i < count; i++) actions.push(actionToIndex(throttle, lean))
        const head = Buffer.alloc(20)
        ;[0, level, track, league, actions.length].forEach((v, i) => head.writeInt32LE(v, i * 4))
        const tail = Buffer.alloc(4)
        tail.writeFloatLE((s.timeMs ?? 0) / 1000, 0)
        chunks.push(head, Buffer.from(Uint8Array.from(actions)), tail)
        kept++
        usable++
      }
      console.log(`${'EMP'[level]}${track} league ${league}: ${board?.scores?.length ?? 0} published, ${kept} with inputs`)
    }
const outPath = path.resolve(repoRoot, values.out)
fs.mkdirSync(path.dirname(outPath), { recursive: true })
fs.writeFileSync(outPath, Buffer.concat(chunks))
console.log(`\n${usable} runs with inputs from ${cells} track/league boards (${skipped} replays without input data) -> ${path.relative(repoRoot, outPath)}`)
