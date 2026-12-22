import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import type { GameLevel } from '../../src/GameLevel.ts'
import type { GamePhysics } from '../../src/GamePhysics.ts'
import { LevelLoader } from '../../src/LevelLoader.ts'
import { FileStream } from '../../src/utils/FileStream.ts'
import { RiderSim } from '../RiderSim.ts'
import { STEP_S, type Mimic } from './Mimic.ts'
import { policyFor, topSpeedFor } from './skill.ts'
import { settledRoadAhead, TrailCaution } from './TrailCaution.ts'

/** A level of 20-unit segments with the given heights; the finish flag is on point 5, the rainbow road starts at point 10. */
function levelOf(ys: number[], rainbowStartIndex = 10): GameLevel {
  return { pointPositions: ys.map((y, i) => [i * 20 * 8192, y * 8192]), pointsCount: ys.length, finishFlagPoint: 5, rainbowStartIndex } as unknown as GameLevel
}

const FLAT = levelOf(new Array(200).fill(0))

/** Rides along `level` at `speed` for `steps`, wheels `height` above the ground; returns how often the throttle was released. */
function released(c: TrailCaution, level: GameLevel, speed: number, steps: number, height = 0): number {
  let n = 0
  let x = 400
  const wheel = (wx: number) => ({ xF16: wx * 16384, yF16: (16 + height) * 16384, velocityXF16: 0 })
  const p = {
    getSimPart: (i: number) => wheel(i === 1 ? x : x - 10),
    getLevelLoader: () => ({ gameLevel: level }),
    releaseThrottle: () => n++,
  } as unknown as GamePhysics
  for (let i = 0; i < steps; i++) {
    c.apply(p)
    x += speed * STEP_S
  }
  return n
}

function careful(settledAhead: number): TrailCaution {
  const c = new TrailCaution()
  c.settledAhead = settledAhead
  return c
}

test('the front rider has the settled stretch ahead, those behind have more, and the track itself is all settled', () => {
  assert.equal(settledRoadAhead(FLAT, 1000, 1000), 95)
  assert.equal(settledRoadAhead(FLAT, 700, 1000), 395)
  assert.equal(settledRoadAhead(FLAT, 90, 90), Infinity, 'before the finish flag')
  assert.equal(settledRoadAhead(levelOf(new Array(200).fill(0), -1), 1000, 1000), Infinity, 'no rainbow road')
})

test('a fast bot breaking new ground lets go of the throttle; on ridden road, or slow, it does not', () => {
  assert.ok(released(careful(95), FLAT, 90, 60) > 30)
  assert.equal(released(careful(400), FLAT, 90, 60), 0)
  assert.equal(released(careful(95), FLAT, 20, 60), 0)
})

test('caution leaves the throttle alone in the air, and on a climb', () => {
  assert.equal(released(careful(95), FLAT, 90, 60, 30), 0)
  assert.equal(released(careful(95), levelOf(Array.from({ length: 200 }, (_, i) => i * 8)), 90, 60, 500), 0)
  const climb = levelOf(Array.from({ length: 200 }, (_, i) => i * 8))
  const c = careful(95)
  let n = 0
  let x = 400
  const p = {
    getSimPart: (i: number) => ({ xF16: (i === 1 ? x : x - 10) * 16384, yF16: ((i === 1 ? x : x - 10) * 0.4 + 16) * 16384, velocityXF16: 0 }),
    getLevelLoader: () => ({ gameLevel: climb }),
    releaseThrottle: () => n++,
  } as unknown as GamePhysics
  for (let i = 0; i < 60; i++, x += 2.7) c.apply(p)
  assert.equal(n, 0)
})

test('a bot keeps under its top speed on any road, unless it has come to trust a human it copies', () => {
  const slow = careful(Infinity)
  slow.topSpeed = 50
  assert.ok(released(slow, FLAT, 90, 60) > 30)
  slow.reset()
  assert.equal(released(slow, FLAT, 45, 60), 0)
  slow.reset()
  slow.mimic = { peakWeight: () => 1 } as unknown as Mimic
  assert.equal(released(slow, FLAT, 90, 60), 0)
})

test('top speed rises with skill among the mid-tier bots and leaves the others alone', () => {
  const tops = [0.2, 0.3, 0.45, 0.6].map(topSpeedFor)
  assert.deepEqual([...tops].sort((a, b) => a - b), tops)
  assert.equal(new Set(tops).size, tops.length)
  for (const s of [0.1, 0.65, 1]) assert.equal(topSpeedFor(s), Infinity)
})

for (const persp of [true, false]) {
  test(`a bot riding a real track at the front is held back (perspective ${persp ? 'on' : 'off'})`, () => {
    const saved = LevelLoader.isEnabledPerspective
    LevelLoader.isEnabledPerspective = persp
    try {
      const b = fs.readFileSync('src/assets/levels.mrg')
      const loader = new LevelLoader(new FileStream(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer))
      loader.loadLevel(0, 0)
      const sim = new RiderSim(loader)
      sim.physics.setMode(1)
      const inner = policyFor(0.5, null, () => 0.5)
      const c = careful(95)
      let held = 0
      const policy = {
        reset: () => inner.reset(),
        onSpawn: (p: GamePhysics) => inner.onSpawn(p),
        apply: (p: GamePhysics) => {
          inner.apply(p)
          const before = p.getInputBits()
          c.apply(p)
          if (p.getInputBits() !== before) held++
        },
      }
      sim.spawn(0, policy, [])
      for (let now = 30; now < 6000; now += 30) sim.tick(now, policy)
      assert.ok(held > 10, `throttle released on ${held} steps`)
    } finally {
      LevelLoader.isEnabledPerspective = saved
    }
  })
}
