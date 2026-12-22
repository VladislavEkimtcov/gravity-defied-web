import assert from 'node:assert/strict'
import { test } from 'node:test'
import { firstRowShowing, lastRowFrom, withoutGap } from '../src/menuWindow.ts'

const ARROW = 4
const rows = (n: number): number[] => new Array<number>(n).fill(18)

test('a menu that fits shows every row, however many there are', () => {
  assert.equal(lastRowFrom(rows(30), 0, 30 * 18, ARROW), 29)
})

test('one pixel too short and the last rows give way to the scroll arrow', () => {
  assert.equal(lastRowFrom(rows(30), 0, 30 * 18 - 1, ARROW), 28)
  assert.equal(lastRowFrom(rows(30), 0, 29 * 18 + 3, ARROW), 27)
})

test('scrolling down reaches the end, each step showing the next row, with rows of two heights', () => {
  const heights = [18, 14, 14, 18, 14, 18, 18, 14, 14, 14, 18]
  let first = 0
  let last = lastRowFrom(heights, first, 60, ARROW)
  while (last < heights.length - 1) {
    first = firstRowShowing(heights, first, last + 1, 60, ARROW)
    const next = lastRowFrom(heights, first, 60, ARROW)
    assert.ok(next > last)
    last = next
  }
  assert.equal(withoutGap(heights, first, 60, ARROW), first)
})

test('a screen that grows takes back the rows above', () => {
  assert.equal(withoutGap(rows(10), 6, 10 * 18, ARROW), 0)
  assert.equal(withoutGap(rows(10), 6, 7 * 18, ARROW), 3)
})

test('a screen with no room still shows one row, and an empty menu is fine', () => {
  assert.equal(lastRowFrom(rows(5), 2, 0, ARROW), 2)
  assert.equal(firstRowShowing(rows(5), 0, 3, 0, ARROW), 3)
  assert.equal(withoutGap([], 0, 100, ARROW), 0)
})
