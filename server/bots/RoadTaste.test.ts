import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { RainbowDelta } from '../../src/mp/rainbowAi.ts'
import { pickChunk } from '../RainbowAi.ts'
import { MixedBuilder } from './MixedBuilder.ts'
import { judgePiece, panelFun, rideFun, type Judgement } from './RoadJudge.ts'
import { PLANNED_THEMES, plannedTheme, roadTheme, sameness, type RoadTheme } from './RoadTaste.ts'
import type { RoadBuilder, TrackGenRequest } from './TrackBuilderClient.ts'

const times = (n: number, piece: RainbowDelta[]): RainbowDelta[] => Array.from({ length: n }, () => piece).flat()
const EXAMPLES: Record<RoadTheme, RainbowDelta[]> = {
  flat: times(20, [[20, 0]]),
  hills: [[40, 5], [40, 20], [40, 10], [40, -5], [40, -20], [40, -10], [40, 0], [40, 10]],
  climb: times(12, [[30, 10]]),
  drop: [[60, 0], [30, -20], [20, -60], [15, -50], [30, -10], [60, 0], [60, 5]],
  stairs: times(6, [[30, 0], [2, 18]]),
  pits: [[80, 0], [4, -40], [30, 0], [4, 40], [90, 0], [90, 3]],
  bumps: times(6, [[20, 14], [20, -14]]),
  jagged: times(8, [[3, 14], [20, -2], [3, -12], [20, 0]]),
}
/** pickChunk hands the judge copies, so by shape, not identity. */
const isClimb = (piece: readonly RainbowDelta[]) => roadTheme(piece) === 'climb'

test('sections are told apart', () => {
  for (const [theme, piece] of Object.entries(EXAMPLES)) assert.equal(roadTheme(piece), theme)
})

test('a repeated hill is noticed wherever it was, and other road is not', () => {
  const hill: RainbowDelta[] = [[40, 0], [30, 10], [30, 25], [30, 30], [30, 10], [40, 0], [60, 0], [60, -2]]
  assert.ok(sameness(hill, [...EXAMPLES.stairs, ...hill, ...EXAMPLES.pits]) > 0.85)
  assert.ok(sameness(hill, [...EXAMPLES.drop, ...EXAMPLES.pits, ...EXAMPLES.drop]) < 0.6)
  assert.ok(sameness(EXAMPLES.flat, times(30, [[25, 0]])) > 0.95)
  assert.equal(sameness(hill, []), 0)
})

test('the plan uses every kind of section and never the same one twice within three', () => {
  for (let seed = 0; seed < 20; seed++) {
    const plan = Array.from({ length: 42 }, (_, i) => plannedTheme(seed, i))
    for (const t of PLANNED_THEMES) assert.equal(plan.filter((p) => p === t).length, 6)
    const repeats = plan.filter((t, i) => plan.slice(Math.max(0, i - 2), i).includes(t)).length
    assert.ok(repeats <= 3, `seed ${seed}: ${repeats} repeats`)
  }
  assert.notDeepEqual(Array.from({ length: 7 }, (_, i) => plannedTheme(1, i)), Array.from({ length: 7 }, (_, i) => plannedTheme(2, i)))
})

test('a ride with air and changes of speed is livelier than flat road', () => {
  const kicker: RainbowDelta[] = [[60, 0], [30, 8], [30, 16], [30, 24], [4, -40], [60, -20], [60, 0], [60, 0]]
  const fun = (piece: RainbowDelta[]) => panelFun(judgePiece(piece, { secs: 15, panel: [1] }).rides)
  assert.ok(fun(kicker) > fun(EXAMPLES.flat) + 0.1)
  assert.equal(rideFun({ ms: 0, airMs: 0, flips: 0, speedSwing: 0 }), 0)
  assert.equal(panelFun([]), 0)
})

test('with a wish, the planned kind of section beats a repeat; without one, only difficulty counts', async () => {
  const pieces = [EXAMPLES.climb, EXAMPLES.stairs]
  const pick = (wish: boolean) =>
    pickChunk({
      gen: async (attempt) => pieces[attempt % 2],
      judge: async ({ piece }): Promise<Judgement> => ({ passable: true, difficulty: isClimb(piece) ? 0.4 : 0.3, rides: [] }),
      lead: [],
      league: 1,
      target: 0.4,
      ...(wish ? { wish: { theme: 'stairs' as const, past: times(4, EXAMPLES.climb) } } : {}),
    })
  assert.deepEqual((await pick(false))?.deltas, EXAMPLES.climb)
  assert.deepEqual((await pick(true))?.deltas, EXAMPLES.stairs)
})

test('looks never buy road that is far from the difficulty asked for', async () => {
  const pick = await pickChunk({
    gen: async (attempt) => (attempt % 2 === 0 ? EXAMPLES.climb : EXAMPLES.stairs),
    judge: async ({ piece }): Promise<Judgement> => ({ passable: true, difficulty: isClimb(piece) ? 0.4 : 0.8, rides: [] }),
    lead: [],
    league: 1,
    target: 0.4,
    wish: { theme: 'stairs', past: [] },
  })
  assert.deepEqual(pick?.deltas, EXAMPLES.climb)
})

test('the model and the Markov-style builder take turns, and one can carry on alone', async () => {
  const asked: Record<string, TrackGenRequest[]> = { model: [], markov: [] }
  let modelDead = false
  const fake = (name: string, takesDifficulty: boolean): RoadBuilder => ({
    backend: name,
    takesDifficulty,
    isDead: () => name === 'model' && modelDead,
    gen: async (req) => {
      asked[name].push(req)
      return { deltas: [[10, 0]], ms: 0, backend: name }
    },
    close: () => {},
  })
  const mixed = new MixedBuilder(fake('model', false), fake('markov', true))
  const req = { level: 0, count: 32, anchorY: 0, targetY: 0, meanDx: 16, roughness: 0.5, seed: 1, seedDeltas: [], difficulty: 0.4, theme: 'drop' as const }
  for (let i = 0; i < 4; i++) await mixed.gen(req)
  assert.equal(asked.model.length, 2)
  assert.equal(asked.markov.length, 2)
  // v1 weights weren't trained on difficulty, so they don't get one.
  assert.equal(asked.model[0].difficulty, undefined)
  assert.equal(asked.markov[0].difficulty, 0.4)
  modelDead = true
  assert.equal(mixed.isDead(), false)
  await mixed.gen(req)
  assert.equal(asked.markov.length, 3)
})
