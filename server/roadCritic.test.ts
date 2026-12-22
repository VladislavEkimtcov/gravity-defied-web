import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { RainbowDelta } from '../src/mp/rainbowAi.ts'
import { pickChunk, RAINBOW_AI_CANDIDATES, RAINBOW_AI_DRAFTS } from './RainbowAi.ts'
import { RoadCritic } from './bots/RoadCritic.ts'

test('the road critic gives the same answer as the trainer', () => {
  const critic = RoadCritic.load()
  const got = critic.predict(critic.example.piece, critic.example.lead)
  assert.equal(got.length, critic.example.probs.length)
  for (const [i, want] of critic.example.probs.entries()) assert.ok(Math.abs(got[i] - want) < 1e-4, `class ${i}: ${got[i]} vs ${want}`)
})

test('the road critic prefers rolling road to a comb of tall spikes, with any lead', () => {
  const critic = RoadCritic.load()
  const easy: RainbowDelta[] = Array.from({ length: 32 }, (_, i) => [20, i % 4 < 2 ? 3 : -3])
  const comb: RainbowDelta[] = Array.from({ length: 32 }, (_, i) => [1, i % 2 === 0 ? 120 : -120])
  for (const lead of [[], easy.slice(0, 16)]) {
    const [good, bad] = [easy, comb].map((p) => 1 - critic.predict(p, lead)[10])
    assert.ok(good > 0.8 && bad < 0.2, `passable: rolling ${good}, comb ${bad}`)
    assert.ok(critic.score(easy, lead, 0.1, 0.15) > critic.score(comb, lead, 0.1, 0.15))
  }
})

test('with a critic, only the best-scored drafts are ridden, and the bots still decide', async () => {
  let made = 0
  const ridden: number[] = []
  const pick = await pickChunk({
    gen: () => Promise.resolve([[++made, 0]]),
    score: (piece) => (piece[0][0] === 5 ? 2 : piece[0][0] === 9 ? 1 : 0),
    judge: (req) => {
      ridden.push(req.piece[0][0])
      return Promise.resolve({ difficulty: 0.4, passable: req.piece[0][0] === 9, rides: [] })
    },
    lead: [],
    league: 1,
    target: 0.4,
  })
  assert.equal(made, RAINBOW_AI_DRAFTS)
  assert.deepEqual(ridden, [5, 9])
  assert.equal(ridden.length, RAINBOW_AI_CANDIDATES)
  assert.deepEqual(pick?.deltas, [[9, 0]])
})
