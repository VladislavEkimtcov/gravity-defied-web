#!/usr/bin/env node
// Bot skill ladder (multi.md §12.3): skills [0, .25, .5, .75, 1] on 6 tracks (Easy/Medium/Pro,
// both packs), 2 simulated minutes of retries each; then 7 bots through the real BotDriver to
// measure CPU per 30 ms tick.   npm run bots:ladder [-- --minutes 2 --league 2]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { LevelLoader } from '../src/LevelLoader.ts'
import { GamePhysics } from '../src/GamePhysics.ts'
import { FileStream } from '../src/utils/FileStream.ts'
import { TICK_MS } from '../src/mp/protocol.ts'
import { RiderSim } from '../server/RiderSim.ts'
import { Match } from '../server/Match.ts'
import { BotDriver, BotScheduler } from '../server/bots/BotDriver.ts'
import { AneInferenceClient } from '../server/bots/AneClient.ts'
import { HeuristicController } from '../server/bots/HeuristicPolicy.ts'
import { policyFor } from '../server/bots/skill.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { values } = parseArgs({
  options: {
    minutes: { type: 'string', default: '2' },
    league: { type: 'string', default: '2' },
    skills: { type: 'string' },
    neural: { type: 'boolean', default: false },
  },
})
const MINUTES = Number(values.minutes)
const LEAGUE = Number(values.league)
const NEURAL = values.neural
const SKILLS = values.skills ? values.skills.split(',').map(Number) : [0, 0.25, 0.5, 0.75, 1.0]
const aneClient = NEURAL ? new AneInferenceClient() : null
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

/** One bot retrying for MINUTES of simulated time. */
function runLadderCell(loader, level, track, skill, seed) {
  loader.loadLevel(level, track)
  const sim = new RiderSim(loader)
  sim.physics.setMode(1)
  sim.physics.setMotoLeague(LEAGUE)
  const scheduler = new BotScheduler()
  const policy = policyFor(skill, scheduler, mulberry32(seed), null, aneClient)
  let now = 0
  const ticks = Math.round((MINUTES * 60000) / TICK_MS)
  let finishes = 0
  let runs = 0
  let bestTimeCs = null
  let bestProgress = 0
  let runBest = 0
  let lastImprove = 0
  const ev0 = []
  sim.spawn(now, policy, ev0)
  runs++
  let cpuMs = 0
  for (let i = 0; i < ticks; i++) {
    now += TICK_MS
    scheduler.beginTick()
    const t0 = performance.now()
    const events = sim.tick(now, policy)
    cpuMs += performance.now() - t0
    for (const e of events) {
      if (e.type === 'runStart') {
        runs++
        runBest = 0
        lastImprove = now
      } else if (e.type === 'finish') {
        finishes++
        bestProgress = 65536
        if (bestTimeCs === null || e.timeCs < bestTimeCs) bestTimeCs = e.timeCs
      } else {
        bestProgress = Math.max(bestProgress, e.progressF16)
      }
    }
    const prog = sim.progressF16()
    bestProgress = Math.max(bestProgress, prog)
    if (prog > runBest + 64) {
      runBest = prog
      lastImprove = now
    }
    if (sim.state === 'riding' && now - lastImprove > 15000) {
      sim.spawn(now, policy, [])
      runs++
      runBest = 0
      lastImprove = now
    }
  }
  return { finishes, runs, bestTimeCs, bestProgress, cpuMsPerTick: cpuMs / ticks }
}

/** verify_career's baseline: each of its 6 profiles gets one 14000-step attempt; any finish counts. */
const VC_PROFILES = [
  { baseRelPitch: 0.02, airBias: 0.05, wheelieBoost: 0.34, maxPitch: 1.18, minPitch: -0.95, speedCap: 48, airThrottle: 0 },
  { baseRelPitch: -0.04, airBias: 0.08, wheelieBoost: 0.42, maxPitch: 1.25, minPitch: -1.05, speedCap: 75, airThrottle: 1 },
  { baseRelPitch: 0.08, airBias: 0.02, wheelieBoost: 0.48, maxPitch: 1.12, minPitch: -0.85, speedCap: 34, airThrottle: 0 },
  { baseRelPitch: -0.08, airBias: 0.0, wheelieBoost: 0.24, maxPitch: 1.05, minPitch: -0.85, speedCap: 28, airThrottle: 0 },
  { baseRelPitch: 0.0, airBias: 0.14, wheelieBoost: 0.52, maxPitch: 1.28, minPitch: -1.1, speedCap: 95, airThrottle: 1 },
  { baseRelPitch: -0.12, airBias: -0.04, wheelieBoost: 0.38, maxPitch: 1.15, minPitch: -0.9, speedCap: 22, airThrottle: 0 },
]
function verifyCareerFinishes(loader, level, track) {
  for (const profile of VC_PROFILES) {
    loader.loadLevel(level, track)
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(LEAGUE)
    const c = new HeuristicController(profile)
    for (let step = 0; step < 14000; step++) {
      const [t, l] = c.decide(p)
      p.setInputDirection(t, l)
      const res = p.updatePhysics()
      if (res === 1 || res === 2) return true
      if (res === 3 || res === 5) break
      if (c.stuckTicks >= 5) break
    }
  }
  return false
}

const fmtTime = (cs) => (cs === null ? '   -    ' : `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`)
const pct = (f) => `${Math.floor((f * 100) / 65536)}%`.padStart(4)
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length === 0 ? 0 : s.length % 2 ? s[(s.length - 1) >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

console.log(`Bot ladder (${NEURAL ? 'ANE neural' : 'classic'}): ${MINUTES} simulated min per cell, league ${['100cc', '175cc', '220cc', '325cc'][LEAGUE]}\n`)
const header = ['track'.padEnd(26), ...SKILLS.map((s) => `s=${s.toFixed(2)}`.padEnd(24)), 'verify']
console.log(header.join(' '))
const perSkill = new Map(SKILLS.map((s) => [s, { progress: [], finishedTracks: 0, cpu: [] }]))
let vcFinished = 0
let seed = 1
for (const [packId, file] of PACKS) {
  const loader = openLoader(file)
  for (const [l, t0] of TRACKS) {
    const t = Math.min(t0, loader.levelNames[l].length - 1)
    const name = `${packId}:${['E', 'M', 'P'][l]}${t} ${loader.levelNames[l][t]}`.slice(0, 26).padEnd(26)
    const cells = []
    for (const skill of SKILLS) {
      const r = runLadderCell(loader, l, t, skill, seed++)
      const agg = perSkill.get(skill)
      agg.progress.push(r.bestProgress)
      agg.cpu.push(r.cpuMsPerTick)
      if (r.finishes > 0) agg.finishedTracks++
      cells.push(`${String(r.finishes).padStart(2)}/${String(r.runs).padEnd(3)} ${fmtTime(r.bestTimeCs)} ${pct(r.bestProgress)}`.padEnd(24))
    }
    const vc = verifyCareerFinishes(loader, l, t)
    if (vc) vcFinished++
    console.log([name, ...cells, vc ? 'PASS' : 'fail'].join(' '))
  }
}

console.log('\nper skill: tracks finished | median best progress | bot CPU ms/tick (single bot)')
let prevMedian = -1
let monotone = true
for (const s of SKILLS) {
  const a = perSkill.get(s)
  const m = median(a.progress)
  if (m < prevMedian) monotone = false
  prevMedian = m
  console.log(`  s=${s.toFixed(2)}  ${String(a.finishedTracks).padStart(2)}/6  ${pct(m)}  ${(a.cpu.reduce((x, y) => x + y, 0) / a.cpu.length).toFixed(2)}`)
}

// 7 bots through the real BotDriver + scheduler (close standalone ANE client first so only one ANE session owns the model).
aneClient?.close()
const loader = openLoader(PACKS[1][1])
const config = { serverName: 'ladder', timeLimitS: 120, bots: 7, level: 1, track: 2, league: LEAGUE, ...(NEURAL ? { botMode: 'neural' } : {}) }
const match = new Match(config, loader.levelNames, 0)
const driver = new BotDriver(loader, match, config, [0.1, 0.3, 0.45, 0.6, 0.75, 0.9, 1.0])
driver.onMap(match.getMap())
const tickMs = []
for (let now = match.getMap().startsAt; now < match.getMap().startsAt + 60000; now += TICK_MS) {
  const t0 = performance.now()
  driver.tick(now)
  tickMs.push(performance.now() - t0)
}
driver.dispose()
const mean = tickMs.reduce((a, b) => a + b, 0) / tickMs.length
const p95 = [...tickMs].sort((a, b) => a - b)[Math.floor(tickMs.length * 0.95)]
console.log(`\n7 bots (skills .1-1.0) via BotDriver: mean ${mean.toFixed(2)} ms/tick, p95 ${p95.toFixed(2)} ms, max ${Math.max(...tickMs).toFixed(2)} ms`)

const top = perSkill.get(SKILLS[SKILLS.length - 1])
const checks = [
  ['median best progress non-decreasing with skill', monotone],
  [`s=${SKILLS[SKILLS.length - 1]} finishes >= verify_career heuristic (${top.finishedTracks} vs ${vcFinished})`, top.finishedTracks >= vcFinished],
  [`7-bot mean CPU <= 8 ms/tick (${mean.toFixed(2)})`, mean <= 8],
]
console.log('')
for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
if (checks.some(([, ok]) => !ok)) process.exitCode = 1
