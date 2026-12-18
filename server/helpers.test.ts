import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assignHue, hueForSkill, uniqueName } from './names.ts'
import { formatClock, formatPercent, formatRunTime } from '../src/mp/format.ts'

test('uniqueName appends a counter', () => {
  assert.equal(uniqueName('Vlad', []), 'Vlad')
  assert.equal(uniqueName('Vlad', ['Vlad']), 'Vlad 2')
  assert.equal(uniqueName('Vlad', ['Vlad', 'Vlad 2']), 'Vlad 3')
  assert.equal(uniqueName('ABCDEFGHIJKL', ['ABCDEFGHIJKL']).length <= 12, true)
})

test('hueForSkill shifts toward red as skill increases', () => {
  assert.ok(hueForSkill(0) > hueForSkill(0.5))
  assert.ok(hueForSkill(0.5) > hueForSkill(1))
  assert.equal(hueForSkill(1), 0)
  assert.ok(hueForSkill(0) >= 180 && hueForSkill(0) <= 220)
})

test('assignHue spreads hues apart', () => {
  const hues: number[] = []
  for (let i = 0; i < 8; i++) hues.push(assignHue(hues, 17))
  assert.equal(new Set(hues).size, 8)
  for (const h of hues) assert.ok(h >= 0 && h < 360)
  const far = assignHue([0], 0)
  assert.ok(Math.min(Math.abs(far - 0), 360 - Math.abs(far - 0)) > 100)
})

test('formatRunTime matches drawTime m:ss.cc', () => {
  assert.equal(formatRunTime(0), '0:00.00')
  assert.equal(formatRunTime(2812), '0:28.12')
  assert.equal(formatRunTime(6205), '1:02.05')
  assert.equal(formatClock(120000), '2:00')
  assert.equal(formatClock(59001), '1:00')
  assert.equal(formatClock(45000), '0:45')
  assert.equal(formatClock(5000), '0:05')
  assert.equal(formatClock(0), '0:00')
  assert.equal(formatPercent(57017), '87%')
})

test('isAllowedOrigin: loopback and same-host IP literals only (no DNS-rebinding)', async () => {
  const { isAllowedOrigin } = await import('./agent.ts')
  assert.equal(isAllowedOrigin('http://localhost:5173', 'localhost:5173'), true)
  assert.equal(isAllowedOrigin('http://192.168.1.5:5173', '192.168.1.5:5173'), true)
  assert.equal(isAllowedOrigin('http://evil.example:5173', 'evil.example:5173'), false)
  assert.equal(isAllowedOrigin('http://192.168.1.5:5173', '10.0.0.1:5173'), false)
  assert.equal(isAllowedOrigin(undefined, 'localhost'), false)
})
