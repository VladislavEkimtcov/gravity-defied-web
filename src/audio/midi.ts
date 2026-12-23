/**
 * Standard MIDI files, as the mods shipped them for phones: read into notes with absolute times, so a
 * synth can schedule them. Formats 0 and 1, tempo changes, running status, sustain pedal, pitch bend.
 */
export interface MidiNote {
  /** Seconds from the start. */
  start: number
  end: number
  channel: number
  /** 0–127; 60 is middle C. */
  key: number
  /** 0–1: the note's velocity, times its channel's volume and expression when it starts. */
  gain: number
  /** General MIDI program, 0–127. On channel 9 the key picks a drum instead. */
  program: number
  /** −1 left … 1 right. */
  pan: number
  /** Pitch bend while the note sounds: [seconds, semitones], the first at its start. */
  bends: [number, number][]
}

export interface MidiSong {
  notes: MidiNote[]
  /** Seconds, to the last event of the file. */
  duration: number
}

interface RawEvent {
  tick: number
  order: number
  status: number
  a: number
  b: number
  /** Set for tempo events: microseconds per quarter note. */
  tempo?: number
}

/** A file with more events than this is not a ringtone. */
const MAX_EVENTS = 200_000
export const DRUMS = 9

export function parseMidi(bytes: Uint8Array): MidiSong {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (bytes.length < 14 || tag(0) !== 'MThd') throw new Error('not a MIDI file')
  const division = view.getUint16(12)
  const events: RawEvent[] = []
  let lastTick = 0
  let at = 8 + view.getUint32(4)
  while (at + 8 <= bytes.length) {
    const id = tag(at)
    const start = at + 8
    // Some phone exporters wrote a track length past the end of the file.
    const end = Math.min(bytes.length, start + view.getUint32(at + 4))
    if (id === 'MTrk') lastTick = Math.max(lastTick, readTrack(bytes, start, end, events))
    at = end
  }
  events.sort((x, y) => x.tick - y.tick || x.order - y.order)
  return play(events, lastTick, division)
}

function readTrack(bytes: Uint8Array, start: number, end: number, out: RawEvent[]): number {
  let at = start
  let tick = 0
  let running = 0
  const byte = () => {
    if (at >= end) throw new RangeError('end of track')
    return bytes[at++]
  }
  const varlen = () => {
    let v = 0
    for (let i = 0; i < 4; ++i) {
      const b = byte()
      v = v * 128 + (b & 0x7f)
      if (b < 0x80) break
    }
    return v
  }
  try {
    while (at < end) {
      tick += varlen()
      let status = bytes[at]
      if (status >= 0x80) ++at
      else status = running
      if (status === 0xff) {
        const type = byte()
        const length = varlen()
        if (type === 0x51 && length === 3) {
          out.push({ tick, order: out.length, status, a: 0, b: 0, tempo: (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2] })
        }
        at += length
        if (type === 0x2f) break
      } else if (status === 0xf0 || status === 0xf7) {
        const length = varlen()
        at += length
      } else if (status >= 0x80 && status < 0xf0) {
        running = status
        const kind = status & 0xf0
        const a = byte() & 0x7f
        const b = kind === 0xc0 || kind === 0xd0 ? 0 : byte() & 0x7f
        out.push({ tick, order: out.length, status, a, b })
        if (out.length > MAX_EVENTS) throw new Error('too many MIDI events')
      } else {
        break // a data byte with no status before it: the track is damaged from here
      }
    }
  } catch (error) {
    // A truncated track plays as far as it goes.
    if (!(error instanceof RangeError)) throw error
  }
  return tick
}

function play(events: RawEvent[], lastTick: number, division: number): MidiSong {
  // SMPTE division: frames per second and ticks per frame, whatever the tempo.
  const smpte = (division & 0x8000) !== 0
  const smpteTick = smpte ? 1 / ((256 - (division >> 8)) * Math.max(1, division & 0xff)) : 0
  const perQuarter = Math.max(1, division)
  let secondsPerTick = smpte ? smpteTick : 0.5 / perQuarter
  let now = 0
  let tick = 0
  const channels = Array.from({ length: 16 }, () => ({ program: 0, volume: 100, expression: 127, pan: 0, bend: 0, bendRange: 2, rpn: 0x3fff, pedal: false, on: [] as MidiNote[], held: [] as MidiNote[] }))
  const notes: MidiNote[] = []
  const release = (ch: (typeof channels)[number], note: MidiNote) => {
    if (ch.pedal) ch.held.push(note)
    else note.end = now
  }
  for (const e of events) {
    now += (e.tick - tick) * secondsPerTick
    tick = e.tick
    if (e.tempo !== undefined) {
      if (!smpte && e.tempo > 0) secondsPerTick = e.tempo / 1e6 / perQuarter
      continue
    }
    const channel = e.status & 0x0f
    const ch = channels[channel]
    // A note-on without velocity is a note-off.
    switch ((e.status & 0xf0) === 0x90 && e.b === 0 ? 0x80 : e.status & 0xf0) {
      case 0x90: {
        const again = ch.on.findIndex((n) => n.key === e.a)
        if (again >= 0) ch.on.splice(again, 1)[0].end = now
        const gain = (e.b / 127) * (ch.volume / 127) * (ch.expression / 127)
        const note: MidiNote = { start: now, end: -1, channel, key: e.a, gain, program: ch.program, pan: ch.pan, bends: [[now, ch.bend]] }
        ch.on.push(note)
        notes.push(note)
        break
      }
      case 0x80: {
        const i = ch.on.findIndex((n) => n.key === e.a)
        if (i >= 0) release(ch, ch.on.splice(i, 1)[0])
        break
      }
      case 0xb0:
        if (e.a === 7) ch.volume = e.b
        else if (e.a === 11) ch.expression = e.b
        else if (e.a === 10) ch.pan = Math.max(-1, Math.min(1, (e.b - 64) / 63))
        else if (e.a === 100) ch.rpn = (ch.rpn & 0x3f80) | e.b
        else if (e.a === 101) ch.rpn = (ch.rpn & 0x7f) | (e.b << 7)
        else if (e.a === 6 && ch.rpn === 0) ch.bendRange = Math.min(24, e.b)
        else if (e.a === 64) {
          ch.pedal = e.b >= 64
          if (!ch.pedal) for (const n of ch.held.splice(0)) n.end = now
        } else if (e.a === 120 || e.a === 123) {
          for (const n of [...ch.on.splice(0), ...ch.held.splice(0)]) n.end = now
        }
        break
      case 0xc0:
        ch.program = e.a
        break
      case 0xe0:
        ch.bend = ((((e.b << 7) | e.a) - 8192) / 8192) * ch.bendRange
        for (const n of [...ch.on, ...ch.held]) n.bends.push([now, ch.bend])
        break
    }
  }
  now += Math.max(0, lastTick - tick) * secondsPerTick
  for (const n of notes) if (n.end < 0) n.end = now
  return { notes, duration: now }
}
