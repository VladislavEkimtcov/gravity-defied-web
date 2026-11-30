import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GamePhysics } from '../../src/GamePhysics.ts'
import { LevelLoader } from '../../src/LevelLoader.ts'
import type { GhostSnap } from '../../src/mp/protocol.ts'
import { Match } from '../Match.ts'
import { openLoader } from '../testUtil.ts'
import { BotDriver } from './BotDriver.ts'
import { policyFor } from './skill.ts'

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

const [LEVEL, TRACK, LEAGUE] = [1, 2, 2]

/** Rides like the browser does (primary physics, client run timer) and records the input bits. */
function humanRun(loader: LevelLoader, persp: boolean): { bits: string; timeCs: number } {
  const prev = LevelLoader.isEnabledPerspective
  LevelLoader.isEnabledPerspective = persp
  try {
    for (let seed = 1; seed < 40; seed++) {
      loader.loadLevel(LEVEL, TRACK)
      const p = new GamePhysics(loader, 'primary')
      p.setMode(1)
      p.setMotoLeague(LEAGUE)
      p.resetSmth(true)
      const pol = policyFor(1, null, mulberry32(seed))
      pol.onSpawn(p)
      let ms = 0
      let running = false
      let bits = ''
      for (let i = 0; i < 6000; i++) {
        pol.apply(p)
        bits += p.getInputBits().toString(16)
        if (running) ms += 20
        const r = p.updatePhysics()
        if (r === 5) break
        if (r === 4) ms = 0
        else if (r === 1 || r === 2) return { bits, timeCs: Math.trunc((r === 2 ? ms - 10 : ms) / 10) }
        running = r !== 4
      }
    }
  } finally {
    LevelLoader.isEnabledPerspective = prev
  }
  throw new Error('no finishing run to learn from')
}

const snapAt = (x: number): GhostSnap => ({ p: [0, 0, x * 16384, 0, (x - 10) * 16384, 0, 0, 0, 0, 0, 0, 0], w: [0, 0], r: 32768, c: 0 })

for (const persp of [true, false]) {
  test(`bots that trust the teacher replay its inputs and finish ~1% behind (perspective ${persp ? 'on' : 'off'})`, () => {
    const loader = openLoader('src/assets/alt-career.mrg')
    const human = humanRun(loader, persp)
    const config = { serverName: 't', timeLimitS: 120, bots: 3, level: LEVEL, track: TRACK, league: LEAGUE }
    const match = new Match(config, loader.levelNames, 0)
    const map = { ...match.getMap(), level: LEVEL, track: TRACK, league: LEAGUE }
    const d = new BotDriver(loader, match, config, [0.1, 0.5, 0.9])
    d.onMap(map)
    d.observeRunStart('h', 'H', 1, persp ? 1 : 0)
    d.observeState('h', 'H', 1, 0, snapAt(20), human.bits.slice(0, 100))
    for (let x = 21; x < 60; x++) d.observeState('h', 'H', 1, x * 5, snapAt(x))
    d.observeFinish('h', 1, human.timeCs, human.bits.slice(100))
    d.settlePhotoJob()
    assert.ok(d.photo !== null, 'the inputs reproduce the run')
    for (const b of d['bots']) b.mimic.forcedW = 1
    const m0 = match.getMap()
    for (let now = m0.startsAt; now < m0.startsAt + 40000; now += 30) d.tick(now)
    const times = match.standings().rows.filter((r) => r.isBot).map((r) => r.bestTimeCs)
    for (const t of times) {
      assert.ok(t !== null && t > human.timeCs, `bot ${t} must finish behind ${human.timeCs}`)
      assert.ok(t <= human.timeCs * 1.02 + 2, `bot ${t} must be a photo finish with ${human.timeCs}`)
    }
    assert.equal(LevelLoader.isEnabledPerspective, true, 'perspective restored')
  })
}

test('inputs that do not reproduce the claimed time are not replayed', () => {
  const loader = openLoader('src/assets/alt-career.mrg')
  const human = humanRun(loader, true)
  const config = { serverName: 't', timeLimitS: 120, bots: 1, level: LEVEL, track: TRACK, league: LEAGUE }
  const match = new Match(config, loader.levelNames, 0)
  const d = new BotDriver(loader, match, config, [0.5])
  d.onMap({ ...match.getMap(), level: LEVEL, track: TRACK, league: LEAGUE })
  let reason = ''
  d.onPhotoFinish = (_t, o) => (reason = o.ok ? 'ok' : o.reason)
  d.observeRunStart('h', 'H', 1, 1)
  for (let x = 20; x < 60; x++) d.observeState('h', 'H', 1, x * 5, snapAt(x), x === 20 ? human.bits : undefined)
  d.observeFinish('h', 1, human.timeCs - 50)
  d.settlePhotoJob()
  assert.equal(d.photo, null)
  assert.match(reason, /not/)
})
