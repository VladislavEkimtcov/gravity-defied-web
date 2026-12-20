import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ENGINE_SCALE, emptyPack, encodeTrack, engineFlags, fixFlags, newTrack, parsePack, serializePack, trackIssues } from '../src/editor/mrg.ts'

const builtIn = ['src/assets/levels.mrg', 'src/assets/alt-career.mrg']

test('built-in packs survive a parse and write unchanged', () => {
  for (const file of builtIn) {
    const bytes = new Uint8Array(readFileSync(file))
    const { pack, warnings } = parsePack(bytes)
    assert.deepEqual(warnings, [], file)
    const again = parsePack(serializePack(pack))
    assert.deepEqual(again.pack, pack, file)
  }
})

test('the original pack writes back byte for byte', () => {
  const bytes = new Uint8Array(readFileSync('src/assets/levels.mrg'))
  assert.deepEqual(serializePack(parsePack(bytes).pack), bytes)
})

test('long segments and dx of -1 use the absolute escape', () => {
  const t = newTrack('Escapes')
  t.points = [[0, 0], [500, 0], [499, 3], [600, -400], [601, -400]]
  const back = parsePack(serializePack({ levels: [[t], [t], [t]] })).pack.levels[0][0]
  assert.deepEqual(back.points, t.points)
  assert.ok(encodeTrack(t).length > 27 + 2 * 4)
})

test('names: spaces become underscores, at most 40 bytes', () => {
  const t = newTrack('A very long track name that goes on and on and on')
  const back = parsePack(serializePack({ levels: [[t], [t], [t]] })).pack.levels[0][0]
  assert.equal(back.name, t.name.slice(0, 40))
  assert.ok(trackIssues(t).some((i) => i.kind === 'name'))
})

test('a starter track has no issues and engine flags inside the track', () => {
  const t = newTrack('Starter')
  assert.deepEqual(trackIssues(t), [])
  const f = engineFlags(t)
  assert.ok(f.startFlag > 0 && f.finishFlag > f.startFlag && f.finishFlag < t.points.length)
  assert.doesNotThrow(() => serializePack(emptyPack()))
})

test('fixFlags makes a finish-past-end track finishable', () => {
  const t = newTrack('Broken')
  t.finishX = 10000 * ENGINE_SCALE
  assert.ok(trackIssues(t).some((i) => i.kind === 'finish-past-end'))
  assert.deepEqual(trackIssues(fixFlags(t)), [])
})
