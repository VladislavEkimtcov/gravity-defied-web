import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { isRainbowDelta, type RainbowDelta } from '../../src/mp/rainbowAi.ts'
import { decodeBank, encodeBank, leadShape, MARKOV_BANK_PATH, MarkovBuilder, shapeDistance, type MarkovChunk } from './MarkovBuilder.ts'
import type { TrackGenRequest } from './TrackBuilderClient.ts'

const run = (n: number, dx: number, dy: number): RainbowDelta[] => Array.from({ length: n }, () => [dx, dy])

const chunk = (source: number, lead: RainbowDelta[], over: Partial<MarkovChunk> = {}): MarkovChunk => ({
  source,
  level: 1,
  difficulty: 0.4,
  lead,
  deltas: run(32, 16, source % 2 === 0 ? 1 : -1),
  ...over,
})

const request = (over: Partial<TrackGenRequest> = {}): TrackGenRequest => ({
  level: 1,
  count: 32,
  anchorY: 0,
  targetY: 0,
  meanDx: 16,
  roughness: 0.5,
  seed: 1,
  seedDeltas: run(16, 16, 0),
  difficulty: 0.4,
  temp: 0.75,
  ...over,
})

test('the chunk bank survives a round trip', () => {
  const chunks = [
    chunk(70000, []),
    chunk(3, [[127, -128], [1, 127]], { level: 2, difficulty: 0.57, deltas: [[1, -1], [127, 127], [5, -128]] }),
  ]
  assert.deepEqual(decodeBank(encodeBank(chunks)), chunks)
  assert.throws(() => decodeBank(Buffer.from('not a bank, clearly')), /not a Markov chunk bank/)
})

test('lead shapes compare the road, not how finely it is cut', () => {
  const coarse = leadShape(run(8, 20, 10))
  const fine = leadShape(run(80, 2, 1))
  assert.ok(shapeDistance(coarse, fine) < 1e-9)
  assert.ok(coarse.every((s) => Math.abs(s - 0.5) < 1e-9))
  // No road before a track's start: the bots rode in on the flat.
  assert.equal(shapeDistance(leadShape([]), leadShape(run(16, 16, 0))), 0)
  // The road at the seam counts more than road further back.
  const flat = leadShape(run(16, 16, 0))
  const bumpNear = leadShape([...run(15, 16, 0), [16, 8]])
  const bumpFar = leadShape([...run(7, 16, 0), [16, 8], ...run(8, 16, 0)])
  assert.ok(shapeDistance(flat, bumpNear) > shapeDistance(flat, bumpFar))
})

test('picks continue road shaped like the end of ours, and vary with the seed', async () => {
  // 40 tracks went uphill into their chunk, 40 downhill.
  const chunks = Array.from({ length: 80 }, (_, i) => chunk(i, run(16, 16, i < 40 ? 8 : -8), { deltas: run(32, 16, i < 40 ? 1 : -1) }))
  const picks = new Set<number>()
  for (let seed = 1; seed <= 10; seed++) {
    const b = new MarkovBuilder(chunks.map((c, i) => ({ ...c, deltas: [[20 + i, c.deltas[0][1]], ...c.deltas.slice(1)] })))
    const up = await b.gen(request({ seed, seedDeltas: run(16, 16, 8) }))
    assert.equal(up.deltas[1][1], 1, 'an uphill end continues as an uphill track did')
    picks.add(up.deltas[0][0])
    const down = await b.gen(request({ seed, seedDeltas: run(16, 16, -8) }))
    assert.equal(down.deltas[1][1], -1)
  }
  assert.ok(picks.size > 3, `only ${picks.size} different picks in 10 seeds`)
})

test('among equal fits, the difficulty asked for decides', async () => {
  const chunks = Array.from({ length: 90 }, (_, i) => chunk(i, [], { difficulty: i < 45 ? 0.1 : 0.7, deltas: run(32, 16, i < 45 ? 1 : 2) }))
  const b = new MarkovBuilder(chunks)
  assert.equal((await b.gen(request({ difficulty: 0.1 }))).deltas[0][1], 1)
  assert.equal((await b.gen(request({ difficulty: 0.7 }))).deltas[0][1], 2)
})

test('the road heads back when it has drifted far from the height it left the track at', async () => {
  const chunks = Array.from({ length: 80 }, (_, i) => chunk(i, [], { deltas: run(32, 16, i < 40 ? 10 : -10) }))
  const b = new MarkovBuilder(chunks)
  assert.ok((await b.gen(request({ anchorY: 2000, targetY: 0 }))).deltas[0][1] < 0)
  assert.ok((await b.gen(request({ anchorY: -2000, targetY: 0 }))).deltas[0][1] > 0)
})

test('a track is not picked again while others are left', async () => {
  const chunks = Array.from({ length: 5 }, (_, i) => chunk(i, [], { deltas: run(32, 10 + i, 0) }))
  const b = new MarkovBuilder(chunks)
  let last = -1
  for (let seed = 0; seed < 30; seed++) {
    const dx = (await b.gen(request({ seed }))).deltas[0][0]
    assert.notEqual(dx, last)
    last = dx
  }
  // One track is all there is: it repeats rather than failing.
  const one = new MarkovBuilder(chunks.slice(0, 1))
  await one.gen(request())
  assert.equal((await one.gen(request())).deltas.length, 32)
})

test('the shipped bank is valid road for every level', async () => {
  const chunks = decodeBank(fs.readFileSync(MARKOV_BANK_PATH))
  assert.ok(chunks.length > 3000)
  for (const lv of [0, 1, 2]) assert.ok(chunks.filter((c) => c.level === lv).length > 500)
  assert.ok(chunks.every((c) => c.deltas.length > 0 && c.deltas.length <= 32 && c.lead.length <= 16))
  assert.ok(chunks.every((c) => [...c.lead, ...c.deltas].every(isRainbowDelta)))
  assert.ok(chunks.every((c) => c.difficulty >= 0 && c.difficulty <= 1))
  const b = await MarkovBuilder.start()
  const reply = await b.gen(request())
  assert.ok(reply.deltas.length > 0 && reply.deltas.every(isRainbowDelta))
})
