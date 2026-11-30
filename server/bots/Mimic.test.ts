import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GhostSnap } from '../../src/mp/protocol.ts'
import { Mimic, TeacherBoard } from './Mimic.ts'

/** A snapshot with the front wheel at world x and the bike pitched by `pitch`. */
function snap(x: number, pitch = 0, crashed = false): GhostSnap {
  const p = new Array(12).fill(0)
  const len = 10
  p[4] = Math.round((x - len * Math.cos(pitch)) * 16384)
  p[5] = 0
  p[2] = Math.round(x * 16384)
  p[3] = Math.round(len * Math.sin(pitch) * 16384)
  return { p, w: [0, 0], r: 32768, c: crashed ? 1 : 0 }
}

/** Feeds a run moving at `speed` units/s from x=0 to `to`, one snapshot per 50 ms of run time. */
function ride(board: TeacherBoard, id: string, runId: number, to: number, speed: number, pitchAt: (x: number) => number = () => 0.1): void {
  board.runStart(id, id, runId)
  for (let tCs = 5; ; tCs += 5) {
    const x = (speed * tCs) / 100
    if (x > to) break
    board.state(id, id, runId, tCs, snap(x, pitchAt(x)))
  }
}

test('a finished run becomes the teacher with its pitch and speed profile', () => {
  const board = new TeacherBoard()
  ride(board, 'a', 1, 200, 40, (x) => (x < 100 ? 0.1 : -0.3))
  board.finish('a', 1, 500)
  const t = board.teacher
  assert.ok(t !== null && t.finished)
  assert.ok(Math.abs((t.at(50)?.pitch ?? 9) - 0.1) < 0.01)
  assert.ok(Math.abs((t.at(150)?.pitch ?? 9) + 0.3) < 0.01)
  assert.ok(Math.abs((t.at(50)?.speed ?? 0) - 40) < 1)
  assert.equal(t.at(500), null)
})

test('a crashed run is trimmed and ranked by reach; finishes beat it, faster finishes beat those', () => {
  const board = new TeacherBoard()
  ride(board, 'a', 1, 120, 40)
  board.state('a', 'a', 1, 400, snap(125, 2, true))
  board.crash('a', 1)
  const crashed = board.teacher
  assert.ok(crashed !== null && !crashed.finished)
  assert.ok(crashed.validX < crashed.reachX && crashed.at(crashed.reachX - 1) === null)

  ride(board, 'b', 1, 80, 40)
  board.crash('b', 1)
  assert.equal(board.teacher, crashed, 'a shorter crash does not replace it')

  ride(board, 'b', 2, 200, 40)
  board.finish('b', 2, 600)
  assert.equal(board.teacher?.playerId, 'b')
  ride(board, 'a', 2, 200, 50)
  board.finish('a', 2, 700)
  assert.equal(board.teacher?.playerId, 'b', 'a slower finish does not replace it')
  ride(board, 'a', 3, 200, 60)
  board.finish('a', 3, 400)
  assert.equal(board.teacher?.timeCs, 400)
})

test('stale run ids and roll-backs do not rewrite a run', () => {
  const board = new TeacherBoard()
  ride(board, 'a', 2, 100, 40)
  board.state('a', 'a', 1, 10, snap(500))
  board.state('a', 'a', 2, 300, snap(20, 1.5))
  board.finish('a', 2, 300)
  const t = board.teacher
  assert.ok(t !== null)
  assert.ok(t.reachX < 101)
  assert.ok(Math.abs((t.at(20)?.pitch ?? 9) - 0.1) < 0.01)
})

test('failures short of the teacher raise trust most where the bot keeps failing', () => {
  const board = new TeacherBoard()
  ride(board, 'h', 1, 300, 40)
  board.finish('h', 1, 750)
  const m = new Mimic(board)
  assert.equal(m.guide(150), null, 'no trust yet')
  m.onFail(150)
  const near = m.weightAt(145)
  const far = m.weightAt(40)
  assert.ok(near > far && far > 0)
  m.onFail(150)
  m.onFail(150)
  assert.ok(m.weightAt(145) > near)
  assert.ok((m.guide(145)?.w ?? 0) > 0.9)
  assert.equal(m.failures, 3)
})

test('failures the teacher never got past teach nothing', () => {
  const board = new TeacherBoard()
  ride(board, 'h', 1, 100, 40)
  board.crash('h', 1)
  const m = new Mimic(board)
  m.onFail(150)
  assert.equal(m.peakWeight(), 0)
})

test('copying that fails where the bot used to get past backs off; beating the teacher fades trust', () => {
  const board = new TeacherBoard()
  ride(board, 'h', 1, 300, 40)
  board.finish('h', 1, 750)
  const m = new Mimic(board)
  m.onFail(250)
  for (let i = 0; i < 10 && m.weightAt(150) < 0.6; i++) m.onFail(150)
  const high = m.weightAt(145)
  assert.ok(high >= 0.6)
  assert.equal(m.backoffs, 0)
  m.onFail(150)
  assert.ok(m.weightAt(145) < high)
  assert.equal(m.backoffs, 1)
  const before = m.peakWeight()
  m.onFinish(700)
  assert.ok(m.peakWeight() < before)
})
