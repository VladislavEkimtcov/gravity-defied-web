import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GHOST_ALPHA, NEAR_BOT_ALPHA, botAlpha, stepFade } from '../src/mp/ghostFade.ts'

const close = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)

test('a bot on top of the bike you ride all but disappears, and one far away does not change', () => {
  close(botAlpha(0, 1), NEAR_BOT_ALPHA)
  close(botAlpha(1000, 1), GHOST_ALPHA)
})

test('a bot only gets more visible as it moves away', () => {
  for (let d = 1; d < 300; d++) assert.ok(botAlpha(d, 1) >= botAlpha(d - 1, 1))
})

test('bots look the same at any distance while you are not riding', () => {
  for (const d of [0, 50, 100, 1000]) close(botAlpha(d, 0), GHOST_ALPHA)
})

test('the fade eases in and out, and stays between 0 and 1', () => {
  const half = stepFade(0, true, 125)
  assert.ok(half > 0 && half < 1)
  assert.equal(stepFade(half, true, 10_000), 1)
  assert.equal(stepFade(half, false, 10_000), 0)
  assert.equal(stepFade(half, true, -5), half)
})
