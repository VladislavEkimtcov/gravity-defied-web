import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getHostPrefs } from '../src/mp/Cookies.ts'
import { GOALS, ROADS, ROADS_FOR, goesPastFinish, isBuiltRoad, isModeValid, modeFields, modeOf, ridesCheckpoints, roadOrFallback } from '../src/mp/modes.ts'

test('every goal has a default road, and every mode survives its fields', () => {
  for (const goal of GOALS) {
    assert.deepEqual(modeOf({ goal }), { goal, road: ROADS_FOR[goal][0] })
    for (const road of ROADS) {
      const ok = ROADS_FOR[goal].includes(road)
      assert.equal(isModeValid({ goal, road }), ok, `${goal} on ${road}`)
      if (ok) assert.deepEqual(modeOf(modeFields({ goal, road })), { goal, road })
    }
  }
  assert.deepEqual(modeFields({}), {})
})

test('what a mode means for the ride', () => {
  assert.equal(goesPastFinish({ goal: 'time-attack', road: 'track' }), false)
  for (const road of ['next-tracks', 'markov', 'ai'] as const) assert.equal(goesPastFinish({ goal: 'time-attack', road }), true)
  for (const goal of ['furthest', 'battle-royale'] as const) {
    assert.equal(ridesCheckpoints({ goal, road: 'next-tracks' }), true)
    assert.equal(goesPastFinish({ goal, road: 'next-tracks' }), false)
  }
  assert.deepEqual(ROADS.filter(isBuiltRoad), ['markov', 'ai'])
  assert.equal(roadOrFallback('ai', () => false), 'next-tracks')
  assert.equal(roadOrFallback('ai', () => true), 'ai')
  assert.equal(roadOrFallback('track', () => false), 'track')
})

test('host settings saved when goal and road were one setting still work', () => {
  const saved = (o: object) => {
    ;(globalThis as { document?: unknown }).document = { cookie: `gd_mp_host=${encodeURIComponent(JSON.stringify(o))}` }
    try {
      const { goal, road } = getHostPrefs()
      return [goal, road]
    } finally {
      delete (globalThis as { document?: unknown }).document
    }
  }
  assert.deepEqual(saved({}), ['time-attack', 'track'])
  assert.deepEqual(saved({ afterFinish: 'vanilla' }), ['time-attack', 'track'])
  assert.deepEqual(saved({ afterFinish: 'rainbow-next' }), ['time-attack', 'next-tracks'])
  assert.deepEqual(saved({ afterFinish: 'rainbow-markov' }), ['time-attack', 'markov'])
  assert.deepEqual(saved({ afterFinish: 'rainbow-ai' }), ['time-attack', 'ai'])
  assert.deepEqual(saved({ afterFinish: 'career-runner' }), ['battle-royale', 'next-tracks'])
  assert.deepEqual(saved({ goal: 'furthest', road: 'ai' }), ['furthest', 'ai'], 'the picked road is kept for goals that can use it')
})
