#!/usr/bin/env node
// Evaluates neural bot tiers through the live stack (TS physics + NeuralPolicy + ANE worker):
// one attempt from the spawn on every track of both packs in every league, all riders stepping in
// lockstep with batched inference, the way BotDriver runs them.
//   npm run bots:eval [-- --skills 0.1,0.4,0.7,1 --leagues 0,1,2,3 --weights file.bin]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { LevelLoader } from '../src/LevelLoader.ts'
import { FileStream } from '../src/utils/FileStream.ts'
import { TICK_MS } from '../src/mp/protocol.ts'
import { RiderSim } from '../server/RiderSim.ts'
import { AneInferenceClient, resolveDefaultWeightsPath } from '../server/bots/AneClient.ts'
import { NeuralBatcher, NeuralPolicy } from '../server/bots/NeuralPolicy.ts'
import { StuntTracker } from '../src/mp/StuntTracker.ts'
import { stuntPoints } from '../src/mp/protocol.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { values } = parseArgs({
  options: {
    skills: { type: 'string', default: '0.1,0.4,0.7,1' },
    leagues: { type: 'string', default: '0,1,2,3' },
    weights: { type: 'string' },
    minutes: { type: 'string', default: '2' },
    flavor: { type: 'string' },
    style: { type: 'string', default: '0' },
  },
})
// Flavor policies: --flavor speed|safe|stunt|human rides every bot with that pure personality.
const FLAVORS = { speed: [1, 0, 0, 0], safe: [0, 1, 0, 0], stunt: [0, 0, 1, 0], human: [0, 0, 0, 1] }
const flavor = values.flavor ? FLAVORS[values.flavor] : null
if (values.flavor && !flavor) throw new Error(`unknown flavor ${values.flavor}`)
const SKILLS = values.skills.split(',').map(Number)
const LEAGUES = values.leagues.split(',').map(Number)
const MAX_TICKS = Math.round((Number(values.minutes) * 60000) / TICK_MS)
const PACKS = [
  ['orig', 'src/assets/levels.mrg'],
  ['alt', 'src/assets/alt-career.mrg'],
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

const weightsPath = values.weights ? path.resolve(values.weights) : resolveDefaultWeightsPath()
const ane = new AneInferenceClient(weightsPath)
console.log(`Neural eval: ${path.relative(repoRoot, weightsPath)} (${ane.numTiers} tiers, obs ${ane.obsDim}), one ${values.minutes}-min attempt per track\n`)

const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`
const summary = []
for (const skill of SKILLS) {
  // GamePhysics league parameters are globals, so all riders in one lockstep batch share a league.
  const perLeague = []
  for (const league of LEAGUES) {
    const riders = []
    for (const [packId, file] of PACKS) {
      const buf = fs.readFileSync(path.join(repoRoot, file))
      for (let level = 0; level < 3; level++) {
        const probe = new LevelLoader(new FileStream(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)))
        for (let track = 0; track < probe.levelNames[level].length; track++) {
          const loader = new LevelLoader(new FileStream(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)))
          loader.loadLevel(level, track)
          const sim = new RiderSim(loader)
          sim.physics.setMode(1)
          sim.physics.setMotoLeague(league)
          riders.push({ name: `${packId}:${'EMP'[level]}${track}`, sim, policy: null, done: false, timeCs: -1, best: 0, improvedAt: 0, stunts: new StuntTracker(sim.physics), points: 0 })
        }
      }
    }
    let seed = 1
    for (let i = 0; i < riders.length; i += 8) {
      const batcher = new NeuralBatcher(ane)
      const group = riders.slice(i, i + 8)
      for (const r of group) {
        r.policy = new NeuralPolicy(skill, ane, null, mulberry32(seed++), batcher)
        if (flavor) {
          r.policy.setFlavor({ speed: flavor[0], safe: flavor[1], stunt: flavor[2], human: flavor[3] }, Number(values.style))
          const inner = r.policy
          const tracker = r.stunts
          r.policy = {
            reset: () => inner.reset(),
            onSpawn: (p) => inner.onSpawn(p),
            prepare: (p) => inner.prepare(p),
            apply: (p) => inner.apply(p),
            afterStep: () => tracker.step(),
          }
        }
        r.sim.spawn(0, r.policy, [])
      }
      for (let tick = 1; tick <= MAX_TICKS; tick++) {
        const now = tick * TICK_MS
        const active = group.filter((r) => !r.done)
        if (active.length === 0) break
        let live = active.map((r) => ({ r, g: r.sim.tickSteps(now, r.policy, true) }))
        while (live.length > 0) {
          const next = []
          for (const x of live) {
            const res = x.g.next()
            if (!res.done) next.push(x)
            else
              for (const ev of res.value) {
                if (ev.type === 'finish') {
                  x.r.done = true
                  x.r.timeCs = ev.timeCs
                } else if (ev.type === 'crash') x.r.done = true
              }
          }
          batcher.flush()
          live = next
        }
        for (const r of active) {
          for (const rep of r.stunts.takeReports()) r.points += stuntPoints(rep.kind, rep.count)
          const p = r.sim.progressF16() / 65536
          if (p > r.best + 0.001) {
            r.best = p
            r.improvedAt = now
          }
          // BotDriver gives up on a run that has not progressed for 15 s.
          if (now - r.improvedAt > 15000) r.done = true
        }
      }
    }
    perLeague.push({ league, riders })
  }
  summary.push({ skill, perLeague })
  const tierName = new NeuralPolicy(skill, ane).cfg.label
  let fins = 0
  let total = 0
  let tsum = 0
  const byLeague = perLeague.map(({ league, riders }) => {
    const f = riders.filter((r) => r.timeCs >= 0)
    fins += f.length
    total += riders.length
    tsum += f.reduce((a, r) => a + r.timeCs / 100, 0)
    return `${['100cc', '175cc', '220cc', '325cc'][league]} ${f.length}/${riders.length}`
  })
  const pts = perLeague.reduce((a, { riders }) => a + riders.reduce((b, r) => b + r.points, 0), 0) / total
  console.log(
    `skill ${skill.toFixed(2)} (${tierName}${values.flavor ? `, ${values.flavor}` : ''}): ${fins}/${total} finished (${byLeague.join(', ')}), mean finish ${fins ? fmt(tsum / fins) : '-'}${flavor ? `, ${pts.toFixed(1)} stunt pts/run` : ''}`,
  )
}

console.log('\nper track: finish time or best progress, columns = skills x leagues')
const names = summary[0].perLeague[0].riders.map((r) => r.name)
names.forEach((name, i) => {
  const cells = []
  for (const { perLeague } of summary)
    for (const { riders } of perLeague) {
      const r = riders[i]
      cells.push(r.timeCs >= 0 ? fmt(r.timeCs / 100).padStart(8) : `${Math.round(r.best * 100)}%`.padStart(8))
    }
  console.log(`${name.padEnd(8)} ${cells.join('')}`)
})
ane.close()
