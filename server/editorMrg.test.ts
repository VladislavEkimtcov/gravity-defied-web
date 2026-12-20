import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { checkedIssues, spawnTest, validatePack } from '../src/editor/engine.ts'
import {
  ENGINE_SCALE,
  decodeBytes,
  emptyPack,
  encodeName,
  encodeTrack,
  engineFlags,
  finishOnPoint,
  fixFlags,
  fixStart,
  newTrack,
  parsePack,
  serializePack,
  singleTrackPack,
  trackIssues,
  trackName,
  withName,
  withNameBytes,
} from '../src/editor/mrg.ts'

const S = ENGINE_SCALE
const kinds = (t: Parameters<typeof trackIssues>[0]) => trackIssues(t).map((i) => i.kind)

test('built-in packs survive a parse and write unchanged', () => {
  for (const file of ['src/assets/levels.mrg', 'src/assets/alt-career.mrg']) {
    const bytes = new Uint8Array(readFileSync(file))
    const { pack, warnings } = parsePack(bytes)
    assert.deepEqual(warnings, [], file)
    assert.deepEqual(parsePack(serializePack(pack)).pack, pack, file)
  }
})

test('the original pack writes back byte for byte', () => {
  const bytes = new Uint8Array(readFileSync('src/assets/levels.mrg'))
  assert.deepEqual(serializePack(parsePack(bytes).pack), bytes)
})

test('every built-in track rides away cleanly', () => {
  for (const file of ['src/assets/levels.mrg', 'src/assets/alt-career.mrg']) {
    for (const level of parsePack(new Uint8Array(readFileSync(file))).pack.levels) {
      for (const t of level) assert.deepEqual(checkedIssues(t), [], `${file} ${trackName(t)}`)
    }
  }
})

test('long segments and dx of -1 use the absolute escape', () => {
  const t = newTrack('Escapes')
  t.points = [[0, 0], [500, 0], [499, 3], [600, -400], [601, -400]]
  const back = parsePack(singleTrackPack(t)).pack.levels[0][0]
  assert.deepEqual(back.points, t.points)
  assert.ok(encodeTrack(t).length > 27 + 2 * 4)
})

test('name bytes are kept exactly, including 0x80-0x9F', () => {
  const t = withNameBytes(newTrack('x'), Uint8Array.from([0x86, 0x41, 0x98, 0xc0, 0xff]))
  const back = parsePack(singleTrackPack(t)).pack.levels[0][0]
  assert.deepEqual(back.nameBytes, t.nameBytes)
  assert.equal(trackName(back), '†A˜Àÿ')
  assert.equal(trackName(back, 'cp1251'), '†A\u0098Ая')
})

test('the byte tables match the WHATWG windows-1252 and windows-1251 decoders', () => {
  const all = Uint8Array.from({ length: 255 }, (_, i) => i + 1)
  assert.equal(decodeBytes(all, 'cp1251'), new TextDecoder('windows-1251').decode(all))
  const w1252 = new TextDecoder('windows-1252').decode(all)
  // Node's ICU decodes windows-1252 as ISO-8859-1 for 0x80-0x9F; the WHATWG table is what browsers use.
  assert.equal(decodeBytes(all, 'cp1252').slice(0xa0 - 1), w1252.slice(0xa0 - 1))
  assert.equal(decodeBytes(Uint8Array.from([0x80, 0x86, 0x9f]), 'cp1252'), '€†Ÿ')
  for (const enc of ['cp1252', 'cp1251'] as const) {
    const text = decodeBytes(all, enc)
    assert.deepEqual(encodeName(text.slice(0, 40), enc).bytes, all.slice(0, 40).map((b) => (b === 0x20 ? 0x5f : b)))
  }
})

test('names: spaces become underscores, at most 40 bytes, unknown characters flagged', () => {
  const long = 'A very long track name that goes on and on and on'
  const t = withName(newTrack(''), long)
  assert.equal(trackName(parsePack(singleTrackPack(t)).pack.levels[0][0]), long.slice(0, 40))
  assert.equal(encodeName(long).exact, false)
  assert.equal(encodeName('Трасса', 'cp1251').exact, true)
  assert.equal(encodeName('Трасса', 'cp1252').exact, false)
})

test('a starter track has no issues, engine flags inside the track, and survives the spawn', () => {
  const t = newTrack('Starter')
  assert.deepEqual(trackIssues(t), [])
  assert.deepEqual(spawnTest(t), { perspective: 'ok', flat: 'ok' })
  const f = engineFlags(t)
  assert.ok(f.startFlag > 0 && f.finishFlag > f.startFlag && f.finishFlag < t.points.length)
  assert.equal(validatePack(serializePack(emptyPack())), null)
})

test('a start in the ground is caught, by geometry and by the physics, and Fix start repairs it', () => {
  const t = newTrack('Grounded')
  t.startY = 0
  assert.ok(kinds(t).includes('start-in-ground'))
  assert.notDeepEqual(spawnTest(t), { perspective: 'ok', flat: 'ok' })
  assert.ok(checkedIssues(t).some((i) => i.kind === 'spawn-crash'))
  const fixed = fixStart(t)
  assert.deepEqual(trackIssues(fixed), [])
  assert.deepEqual(spawnTest(fixed), { perspective: 'ok', flat: 'ok' })
})

test('fixFlags makes finish-past-end and start-past-end tracks finishable and rideable', () => {
  const a = newTrack('Finish past end')
  a.finishX = 10000 * S
  assert.ok(kinds(a).includes('finish-past-end'))
  assert.deepEqual(checkedIssues(fixFlags(a)), [])

  const b = newTrack('Start past end')
  b.startX = 5000 * S
  b.startY = 0
  assert.ok(kinds(b).includes('start-past-end'))
  assert.deepEqual(checkedIssues(fixFlags(b)), [])

  const c = newTrack('Start in last segment')
  c.points = [[0, 0], [100, 0], [200, 0]]
  c.startX = 150 * S
  c.finishX = 199 * S
  assert.ok(kinds(c).includes('finish-behind-start'))
  assert.deepEqual(trackIssues(fixFlags(c)), [])
})

test('engine-dropped points, wrapped coordinates and pack-breaking tracks are reported', () => {
  const t = newTrack('Order')
  t.points = [[0, 0], [100, 0], [50, 0], [60, 0], [200, 0], [300, 0]]
  t.finishX = 250 * S
  const dropped = trackIssues(t).find((i) => i.kind === 'dropped-points')
  assert.deepEqual(dropped?.points, [2, 3])

  const far = newTrack('Far')
  far.points.push([40000, 0])
  assert.ok(kinds(far).includes('out-of-range'))

  const flat = newTrack('Same X')
  flat.points = [[0, 0], [0, 10], [0, 20]]
  const issue = trackIssues(flat).find((i) => i.kind === 'too-few-points')
  assert.equal(issue?.breaksPack, true)
  assert.notEqual(validatePack(singleTrackPack(flat)), null)
})

test('a finish placed with finishOnPoint lands its flag on that point', () => {
  const t = newTrack('Flag')
  t.finishX = finishOnPoint(t.points[11][0])
  assert.equal(engineFlags(t).finishFlag, 11)
  t.finishX = finishOnPoint(t.points[6][0])
  assert.equal(engineFlags(t).finishFlag, 6)
})

test('a wrapped point count is recovered from the data', () => {
  const t = newTrack('Wrapped')
  t.points = Array.from({ length: 300 }, (_, i) => [i * 10, 0] as [number, number])
  t.finishX = 2900 * S
  const bytes = singleTrackPack(t)
  // Write a count that wrapped past 255 (300 - 256 = 44) into all three copies.
  const view = new DataView(bytes.buffer)
  for (let level = 0, p = 0; level < 3; ++level) {
    p += 4
    const off = view.getInt32(p)
    view.setInt16(off + 17, 44)
    p += 4 + 8
  }
  const { pack, warnings } = parsePack(bytes)
  assert.equal(pack.levels[0][0].points.length, 300)
  assert.equal(warnings.length, 3)
})

test('the extended (marker 50) header survives a round trip', () => {
  const t = newTrack('Ext')
  t.extHeader = Uint8Array.from({ length: 20 }, (_, i) => i + 1)
  assert.deepEqual(parsePack(singleTrackPack(t)).pack.levels[0][0].extHeader, t.extHeader)
})

test("the game's own Fix track lifts a start out of the ground", async () => {
  const { LevelLoader } = await import('../src/LevelLoader.ts')
  const { FileStream } = await import('../src/utils/FileStream.ts')
  const t = newTrack('Grounded')
  t.startY = -4 * S
  const loader = new LevelLoader(new FileStream(singleTrackPack(t).slice().buffer))
  assert.equal(loader.gameLevel?.flagIssue(), 'start-in-ground')
  assert.ok(loader.canFixCurrentTrack())
  assert.ok(loader.fixCurrentTrack())
  const level = loader.gameLevel!
  const fixed = { ...t, startX: level.startPosX, startY: level.startPosY, finishX: level.finishPosX }
  assert.deepEqual(spawnTest(fixed), { perspective: 'ok', flat: 'ok' })

  // The built-in tracks are not offered a fix.
  const builtIn = new LevelLoader(new FileStream(new Uint8Array(readFileSync('src/assets/levels.mrg')).buffer))
  for (let level = 0; level < 3; ++level) {
    for (let i = 0; i < builtIn.getTrackCount(level); ++i) {
      builtIn.loadLevel(level, i)
      assert.equal(builtIn.canFixCurrentTrack(), false, builtIn.getName(level, i))
    }
  }
})
