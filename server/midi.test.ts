// The mods' MIDI files (archive/museum/files) and the reader that plays them.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { parseMidi } from '../src/audio/midi.ts'
import { repoRoot } from './testUtil.ts'

const chunk = (id: string, data: number[]) => [...Buffer.from(id), 0, 0, data.length >> 8, data.length & 255, ...data]
const file = (division: number, ...tracks: number[][]) =>
  Uint8Array.from([...chunk('MThd', [0, tracks.length > 1 ? 1 : 0, 0, tracks.length, division >> 8, division & 255]), ...tracks.flatMap((t) => chunk('MTrk', t))])

test('tempo changes, running status and note-ons without velocity', () => {
  // 96 ticks per quarter: one quarter at 0.5 s, then the tempo doubles.
  const song = parseMidi(file(96, [0, 0x90, 60, 127, 96, 60, 0, 0, 0xff, 0x51, 3, 0x03, 0xd0, 0x90, 0, 0x90, 64, 64, 96, 64, 0, 0, 0xff, 0x2f, 0]))
  assert.equal(song.notes.length, 2)
  assert.ok(Math.abs(song.notes[0].end - 0.5) < 1e-9)
  assert.ok(Math.abs(song.notes[1].start - 0.5) < 1e-9)
  assert.ok(Math.abs(song.notes[1].end - 0.75) < 1e-9)
  assert.ok(Math.abs(song.duration - 0.75) < 1e-9)
})

test('system exclusive messages are stepped over', () => {
  const song = parseMidi(file(96, [0, 0xf0, 5, 0x7e, 0x7f, 9, 1, 0xf7, 0, 0x90, 60, 100, 96, 0x80, 60, 0, 0, 0xff, 0x2f, 0]))
  assert.deepEqual(song.notes.map((n) => [n.start, n.end]), [[0, 0.5]])
})

test('programs, volume, bends and the pedal across two tracks', () => {
  const song = parseMidi(file(96, [0, 0xc1, 33, 0, 0xb1, 7, 127, 0, 0xff, 0x2f, 0], [0, 0xb1, 64, 127, 0, 0x91, 40, 127, 48, 0xe1, 0, 0x60, 48, 0x81, 40, 0, 96, 0xb1, 64, 0, 0, 0xff, 0x2f, 0]))
  const [note] = song.notes
  assert.equal(note.program, 33)
  assert.ok(Math.abs(note.gain - 1) < 1e-9)
  assert.ok(Math.abs(note.end - 1) < 1e-9, 'the pedal holds the note')
  assert.deepEqual(note.bends, [[0, 0], [0.25, 1]])
})

test('damaged files: a cut track plays as far as it goes, other files are refused', () => {
  const whole = file(96, [0, 0x90, 60, 127, 96, 0x80, 60, 0, 0, 0xff, 0x2f, 0])
  assert.equal(parseMidi(whole.slice(0, whole.length - 6)).notes.length, 1)
  assert.throws(() => parseMidi(new Uint8Array(40)))
})

test('every sound in the archive can be played', () => {
  const root = path.join(repoRoot, 'archive/museum/files')
  const files = fs.readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.mid'))
  assert.ok(files.length >= 30)
  for (const f of files) {
    const song = parseMidi(new Uint8Array(fs.readFileSync(path.join(root, f))))
    assert.ok(song.notes.length > 0, `${f}: no notes`)
    assert.ok(song.duration > 0.1 && song.duration < 900, `${f}: ${song.duration} s`)
    for (const n of song.notes) assert.ok(n.end >= n.start && Number.isFinite(n.gain) && n.end <= song.duration + 1e-6, f)
  }
})
