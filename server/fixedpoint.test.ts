import assert from 'node:assert/strict'
import { test } from 'node:test'
import { multiplyF16, multiplyF16Ref } from '../src/cpp.ts'

test('fast multiplyF16 is bit-identical to the BigInt reference', () => {
  let seed = 987654321
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) | 0)
  const edges = [-(2 ** 31), 2 ** 31 - 1, 0, 1, -1, 0xffff, -0xffff, 0x10000, -0x10000, 0x7fff, 196615, -196615]
  for (const a of edges) for (const b of edges) assert.equal(multiplyF16(a, b), multiplyF16Ref(a, b), `${a}*${b}`)
  for (let i = 0; i < 2_000_000; i++) {
    const a = rnd()
    const b = i % 3 === 0 ? rnd() >> (i % 17) : rnd()
    if (multiplyF16(a, b) !== multiplyF16Ref(a, b)) assert.fail(`${a}*${b}`)
  }
  // Values outside int32 (un-wrapped sums) fall back to the reference path.
  for (const [a, b] of [[2 ** 31, 3], [-(2 ** 32) + 5, 70000], [2 ** 40, -2], [3.7e9, 65536]]) {
    assert.equal(multiplyF16(a, b), multiplyF16Ref(a, b))
  }
})
