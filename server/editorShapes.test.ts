import assert from 'node:assert/strict'
import { test } from 'node:test'
import { History } from '../src/editor/history.ts'
import { emptyPack, newTrack, type Pack } from '../src/editor/mrg.ts'
import { PRESETS, insertRun, moveSelection, runs, scaleHeight, simplify, smooth, straighten, subdivide, toRun, type Points } from '../src/editor/shapes.ts'

const increasing = (p: Points) => p.every((q, i) => i === 0 || q[0] > p[i - 1][0])
const line: Points = Array.from({ length: 11 }, (_, i) => [i * 10, i % 2 === 0 ? 0 : 10])

test('runs groups contiguous indices', () => {
  assert.deepEqual(runs([1, 2, 3, 7, 9, 10]), [[1, 3], [7, 7], [9, 10]])
})

test('moving a selection never passes an unselected neighbour', () => {
  const r = moveSelection(line, [3, 4], 25, 5)
  assert.equal(r.dx, 9)
  assert.ok(increasing(r.points))
  assert.deepEqual(r.points[3], [39, 15])
  assert.equal(moveSelection(line, [3], -40, 0).dx, -9)
})

test('shape tools keep x increasing and act only on the selection', () => {
  const sel = [2, 3, 4, 5, 6, 7, 8]
  for (const out of [smooth(line, sel), straighten(line, sel), scaleHeight(line, sel, 1.5), scaleHeight(line, sel, -1), subdivide(line, sel), simplify(line, sel, 20)]) {
    assert.ok(increasing(out))
    assert.deepEqual(out[0], line[0])
    assert.deepEqual(out[out.length - 1], line[line.length - 1])
  }
  assert.ok(straighten(line, sel).slice(2, 9).every(([, y]) => y === 0))
  assert.equal(subdivide(line, sel).length, line.length + 6)
  assert.ok(simplify(line, sel, 20).length < line.length)
  assert.deepEqual(simplify(line, sel, 0.1), line)
})

test('presets and pasted runs insert after a point and shift what follows', () => {
  for (const p of PRESETS) {
    assert.ok(increasing(p.points), p.id)
    const r = insertRun(line, 4, p.points)
    assert.ok(increasing(r.points), p.id)
    assert.equal(r.points.length, line.length + p.points.length)
    const last = p.points[p.points.length - 1]
    assert.deepEqual(r.points[r.points.length - 1], [100 + last[0], line[10][1] + last[1]])
  }
  const copied = toRun(line, [3, 4, 5])
  const pasted = insertRun(line, 10, copied)
  assert.ok(increasing(pasted.points))
  assert.deepEqual(pasted.inserted, [11, 12, 13])
})

test('history swaps track objects back and forth, merges steps, and undoes list changes', () => {
  const pack: Pack = emptyPack()
  const h = new History(() => pack)
  const v = { level: 0, track: 0, selection: [] }
  const a = pack.levels[0][0]
  const b = { ...a, startY: 1 }
  const c = { ...a, startY: 2 }
  pack.levels[0][0] = b
  h.recordTrack('one', 0, 0, a, b, v, v, 'k')
  pack.levels[0][0] = c
  h.recordTrack('two', 0, 0, b, c, v, v, 'k')
  assert.deepEqual(h.labels().past, ['one'])
  h.undo()
  assert.equal(pack.levels[0][0], a)
  h.redo()
  assert.equal(pack.levels[0][0], c)

  const before = pack.levels.map((l) => l.slice())
  pack.levels[1].push(newTrack('extra'))
  h.recordList('add', before, v, v)
  assert.equal(pack.levels[1].length, 2)
  h.undo()
  assert.equal(pack.levels[1].length, 1)
  h.redo()
  assert.equal(pack.levels[1].length, 2)
})
