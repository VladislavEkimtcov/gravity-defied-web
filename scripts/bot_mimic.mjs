#!/usr/bin/env node
// Mimicry bench: a top planner bot stands in for the human; its best run is fed to the real
// BotDriver as a human's snapshots, then the same weak bots race with and without copying.
//   node scripts/bot_mimic.mjs [-- --minutes 3 --league 2 --skills 0.1,0.35,0.55]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { LevelLoader } from '../src/LevelLoader.ts'
import { FileStream } from '../src/utils/FileStream.ts'
import { TICK_MS, SNAPSHOT_INTERVAL_MS } from '../src/mp/protocol.ts'
import { RiderSim } from '../server/RiderSim.ts'
import { Match } from '../server/Match.ts'
import { BotDriver, BotScheduler } from '../server/bots/BotDriver.ts'
import { policyFor } from '../server/bots/skill.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { values } = parseArgs({ options: { minutes: { type: 'string', default: '3' }, league: { type: 'string', default: '2' }, skills: { type: 'string', default: '0.1,0.35,0.55' }, seeds: { type: 'string', default: '2' } } })
const MINUTES = Number(values.minutes)
const LEAGUE = Number(values.league)
const SKILLS = values.skills.split(',').map(Number)
const SEEDS = Number(values.seeds)
const PACKS = [
  ['original', 'src/assets/levels.mrg'],
  ['alt100', 'src/assets/alt-career.mrg'],
]
const TRACKS = [
  [0, 2],
  [1, 2],
  [2, 2],
]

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

function openLoader(file) {
  const buf = fs.readFileSync(path.join(repoRoot, file))
  return new LevelLoader(new FileStream(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)))
}

/** Records the s=1 planner's runs for up to 2 simulated minutes as a "human" message stream. */
function recordTeacher(loader, level, track) {
  loader.loadLevel(level, track)
  const sim = new RiderSim(loader)
  sim.physics.setMode(1)
  sim.physics.setMotoLeague(LEAGUE)
  const scheduler = new BotScheduler()
  const policy = policyFor(1, scheduler, mulberry32(99))
  const msgs = []
  let now = 0
  let lastSnap = -Infinity
  const ev0 = []
  sim.spawn(now, policy, ev0)
  msgs.push({ t: 'runStart', runId: sim.runId })
  for (let i = 0; i < Math.round(120000 / TICK_MS); i++) {
    now += TICK_MS
    scheduler.beginTick()
    for (const e of sim.tick(now, policy)) {
      msgs.push(e.type === 'runStart' ? { t: 'runStart', runId: e.runId } : e.type === 'crash' ? { t: 'crash', runId: e.runId } : { t: 'finish', runId: e.runId, timeCs: e.timeCs })
      if (e.type === 'finish') return { msgs, timeCs: e.timeCs }
    }
    if (sim.state === 'riding' && now - lastSnap >= SNAPSHOT_INTERVAL_MS) {
      lastSnap = now
      msgs.push({ t: 'state', runId: sim.runId, runCs: Math.trunc(sim.runMs / 10), s: sim.snapshot() })
    }
  }
  return { msgs, timeCs: null }
}

function race(loader, level, track, teacherMsgs, mimic, seed) {
  Math.random = mulberry32(seed)
  const config = { serverName: 'bench', timeLimitS: MINUTES * 60, bots: SKILLS.length, level, track, league: LEAGUE }
  const match = new Match(config, loader.levelNames, 0)
  // Match picks its own first map; pin it to the track under test.
  const map = { ...match.getMap(), level, track, league: LEAGUE }
  const driver = new BotDriver(loader, match, config, SKILLS)
  driver.onMap(map)
  if (!mimic) driver.disableMimic()
  for (const m of teacherMsgs) {
    if (m.t === 'runStart') driver.observeRunStart('h', 'Teacher', m.runId)
    else if (m.t === 'state') driver.observeState('h', 'Teacher', m.runId, m.runCs, m.s)
    else if (m.t === 'crash') driver.observeCrash('h', m.runId)
    else driver.observeFinish('h', m.runId, m.timeCs)
  }
  const m0 = match.getMap()
  for (let now = m0.startsAt; now < m0.startsAt + MINUTES * 60000 - TICK_MS; now += TICK_MS) driver.tick(now)
  const rows = new Map(match.standings().rows.map((r) => [r.id, r]))
  return driver.getBots().map((b) => ({ ...b, row: rows.get(b.id) }))
}

const fmt = (r) => (r.bestTimeCs !== null ? `${(r.bestTimeCs / 100).toFixed(2)}s` : `${Math.floor((r.bestProgressF16 * 100) / 65536)}%`)
/** >0 when b is better than a: a finish beats no finish; then 1% of time or 1% of progress. */
function cmp(a, b) {
  if ((a.bestTimeCs === null) !== (b.bestTimeCs === null)) return b.bestTimeCs !== null ? 1 : -1
  if (a.bestTimeCs !== null) return Math.abs(a.bestTimeCs - b.bestTimeCs) <= a.bestTimeCs * 0.01 ? 0 : Math.sign(a.bestTimeCs - b.bestTimeCs)
  return Math.abs(a.bestProgressF16 - b.bestProgressF16) <= 655 ? 0 : Math.sign(b.bestProgressF16 - a.bestProgressF16)
}

console.log(`Mimic bench: ${MINUTES} min per race, league ${LEAGUE}, skills ${SKILLS.join(', ')}, ${SEEDS} seeds\n`)
let better = 0
let worse = 0
let same = 0
for (const [packId, file] of PACKS) {
  const loader = openLoader(file)
  for (const [l, t0] of TRACKS) {
    const t = Math.min(t0, loader.levelNames[l].length - 1)
    const teacher = recordTeacher(loader, l, t)
    const label = `${packId}:${['E', 'M', 'P'][l]}${t} ${loader.levelNames[l][t]}`.slice(0, 26).padEnd(26)
    if (teacher.timeCs === null) {
      console.log(`${label} teacher did not finish; skipped`)
      continue
    }
    const cells = []
    for (let i = 0; i < SKILLS.length; i++) cells.push([])
    for (let seed = 1; seed <= SEEDS; seed++) {
      const off = race(loader, l, t, teacher.msgs, false, seed)
      const on = race(loader, l, t, teacher.msgs, true, seed)
      for (let i = 0; i < SKILLS.length; i++) {
        const c = cmp(off[i].row, on[i].row)
        if (c > 0) better++
        else if (c < 0) worse++
        else same++
        cells[i].push(`${fmt(off[i].row)}→${fmt(on[i].row)} (w${on[i].copying.toFixed(1)}, ${on[i].failures}f)`)
      }
    }
    console.log(`${label} teacher ${(teacher.timeCs / 100).toFixed(2)}s`)
    for (let i = 0; i < SKILLS.length; i++) console.log(`    s=${SKILLS[i].toFixed(2)}  ${cells[i].join('   ')}`)
  }
}
console.log(`\nwith mimicry: better ${better}, same ${same}, worse ${worse}`)
