#!/usr/bin/env node
// Records the classic physics-model planner's finishing runs as demonstrations for the vision
// trainer (native/vision_trainer.cpp --demos). Each demo is the planner's per-physics-step action
// sequence from the spawn; the C++ trainer replays it bit-exactly to recover every state.
//   node scripts/planner_demos.mjs --out runs/demos/planner.bin [--levels 1,2] [--attempts 4] [--shard 0/3]
// Output: repeated records of int32 pack, level, track, league, steps, then `steps` action bytes
// (index into NEURAL_ACTIONS), followed by float32 finish time in seconds.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { LevelLoader } from '../src/LevelLoader.ts'
import { FileStream } from '../src/utils/FileStream.ts'
import { TICK_MS } from '../src/mp/protocol.ts'
import { RiderSim } from '../server/RiderSim.ts'
import { BotScheduler } from '../server/bots/BotDriver.ts'
import { PlannerPolicy } from '../server/bots/PlannerPolicy.ts'
import { actionToIndex } from '../server/bots/obs.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'runs/demos/planner.bin' },
    levels: { type: 'string', default: '1,2' },
    leagues: { type: 'string', default: '0,1,2,3' },
    attempts: { type: 'string', default: '4' },
    keep: { type: 'string', default: '2' },
    shard: { type: 'string', default: '0/1' },
    minutes: { type: 'string', default: '2' },
  },
})
const LEVELS = values.levels.split(',').map(Number)
const LEAGUES = values.leagues.split(',').map(Number)
const ATTEMPTS = Number(values.attempts)
const KEEP = Number(values.keep)
const [SHARD, SHARDS] = values.shard.split('/').map(Number)
const MAX_TICKS = Math.round((Number(values.minutes) * 60000) / TICK_MS)
const PACKS = ['src/assets/levels.mrg', 'src/assets/alt-career.mrg']

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One planner attempt from the spawn; returns the action sequence and time if it finishes. */
function attempt(loader, level, track, league, k) {
  loader.loadLevel(level, track)
  const sim = new RiderSim(loader)
  sim.physics.setMode(1)
  sim.physics.setMotoLeague(league)
  const scheduler = new BotScheduler(1e9) // never skip a replan: demonstrations at full strength
  const inner = new PlannerPolicy({ N: 16, D: 6, K: 6 }, { delayMs: 0, temperature: k === 0 ? 0 : 0.06, scheduler, rand: mulberry32(k * 7919 + level * 31 + track) })
  const actions = []
  const policy = {
    reset: () => inner.reset(),
    onSpawn: (p) => inner.onSpawn(p),
    apply: (p) => {
      inner.apply(p)
      const th = p.isInputUp ? 1 : p.isInputDown ? -1 : 0
      const le = p.isInputRight ? 1 : p.isInputLeft ? -1 : 0
      actions.push(actionToIndex(th, le))
    },
  }
  sim.spawn(0, policy, [])
  let best = 0
  let improvedAt = 0
  for (let tick = 1; tick <= MAX_TICKS; tick++) {
    const now = tick * TICK_MS
    scheduler.beginTick()
    for (const ev of sim.tick(now, policy)) {
      if (ev.type === 'finish') return { actions, timeS: ev.timeCs / 100 }
      if (ev.type === 'crash') return null
    }
    const prog = sim.progressF16()
    if (prog > best + 64) {
      best = prog
      improvedAt = now
    }
    if (now - improvedAt > 15000) return null
  }
  return null
}

const outPath = path.resolve(repoRoot, values.out)
fs.mkdirSync(path.dirname(outPath), { recursive: true })
const chunks = []
let cell = 0
let solved = 0
let total = 0
for (let pack = 0; pack < PACKS.length; pack++) {
  const buf = fs.readFileSync(path.join(repoRoot, PACKS[pack]))
  const loader = new LevelLoader(new FileStream(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)))
  for (const level of LEVELS)
    for (let track = 0; track < loader.levelNames[level].length; track++)
      for (const league of LEAGUES) {
        if (cell++ % SHARDS !== SHARD) continue
        total++
        const wins = []
        for (let k = 0; k < ATTEMPTS && wins.length < KEEP; k++) {
          const r = attempt(loader, level, track, league, k)
          if (r) wins.push(r)
        }
        if (wins.length > 0) solved++
        for (const w of wins) {
          const head = Buffer.alloc(20)
          ;[pack, level, track, league, w.actions.length].forEach((v, i) => head.writeInt32LE(v, i * 4))
          const tail = Buffer.alloc(4)
          tail.writeFloatLE(w.timeS, 0)
          chunks.push(head, Buffer.from(Uint8Array.from(w.actions)), tail)
        }
        const name = `${pack ? 'alt' : 'orig'}:${'EMP'[level]}${track} ${['100cc', '175cc', '220cc', '325cc'][league]}`
        console.log(`${name.padEnd(20)} ${wins.length ? wins.map((w) => `${w.timeS.toFixed(2)}s`).join(' ') : 'no finish'}`)
        fs.writeFileSync(outPath, Buffer.concat(chunks))
      }
}
console.log(`\nplanner finished ${solved}/${total} cells -> ${path.relative(repoRoot, outPath)}`)
