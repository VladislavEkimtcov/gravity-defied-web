/**
 * A small synthesizer for the mods' MIDI files (browsers play no MIDI themselves). It aims for a 2006 phone's
 * polyphonic ringtone chip: plain waves with an envelope per instrument family, and noise for drums.
 */
import { DRUMS, type MidiNote, type MidiSong } from './midi.ts'

interface Timbre {
  /** The waves of a voice: shape, frequency ratio, level. */
  waves: [OscillatorType, number, number][]
  attack: number
  /** Seconds for a struck or plucked sound to die away; 0: it holds while the key is down. */
  decay: number
  sustain: number
  release: number
  /** Low-pass cut-off as a multiple of the note's frequency; 0: none. */
  cut: number
  level: number
}

const T = (waves: Timbre['waves'], attack: number, decay: number, sustain: number, release: number, cut: number, level: number): Timbre => ({ waves, attack, decay, sustain, release, cut, level })
/** One timbre for each General MIDI family of eight programs. */
const FAMILIES: Timbre[] = [
  T([['triangle', 1, 0.8], ['sine', 2, 0.25], ['sawtooth', 1, 0.12]], 0.003, 1.4, 0, 0.18, 8, 0.9), // piano
  T([['sine', 1, 0.8], ['sine', 4, 0.22]], 0.002, 1.1, 0, 0.3, 0, 0.9), // chromatic percussion
  T([['sine', 1, 0.6], ['sine', 2, 0.35], ['sine', 3, 0.2]], 0.01, 0, 1, 0.06, 0, 0.7), // organ
  T([['sawtooth', 1, 0.45], ['triangle', 1, 0.5]], 0.003, 1.1, 0, 0.12, 6, 0.85), // guitar
  T([['triangle', 1, 0.9], ['sawtooth', 1, 0.25]], 0.005, 1.6, 0.15, 0.08, 5, 1.15), // bass
  T([['sawtooth', 1, 0.35], ['sawtooth', 1.004, 0.35]], 0.06, 0, 1, 0.18, 5, 0.6), // strings
  T([['sawtooth', 1, 0.3], ['sawtooth', 1.006, 0.3], ['triangle', 2, 0.15]], 0.07, 0, 1, 0.22, 5, 0.6), // ensemble
  T([['sawtooth', 1, 0.55], ['square', 1, 0.12]], 0.025, 0, 0.85, 0.08, 6, 0.65), // brass
  T([['square', 1, 0.35], ['triangle', 1, 0.4]], 0.02, 0, 0.9, 0.07, 7, 0.6), // reed
  T([['sine', 1, 0.8], ['triangle', 2, 0.12]], 0.03, 0, 0.95, 0.09, 0, 0.8), // pipe
  T([['square', 1, 0.42], ['sawtooth', 1.003, 0.2]], 0.004, 0, 0.9, 0.06, 9, 0.55), // synth lead
  T([['triangle', 1, 0.5], ['sawtooth', 1.005, 0.2]], 0.12, 0, 1, 0.4, 4, 0.65), // synth pad
  T([['triangle', 1, 0.5], ['sine', 3, 0.2]], 0.02, 2.2, 0.2, 0.3, 0, 0.6), // synth effects
  T([['sawtooth', 1, 0.35], ['triangle', 1, 0.45]], 0.003, 0.9, 0, 0.15, 8, 0.8), // ethnic
  T([['sine', 1, 0.8], ['triangle', 2.4, 0.25]], 0.002, 0.45, 0, 0.12, 0, 0.9), // percussive
  T([['sawtooth', 1, 0.3], ['square', 1.5, 0.15]], 0.02, 1.5, 0.1, 0.2, 5, 0.5), // sound effects
]

/** Seconds of notes handed to the audio clock at a time: more than a hidden tab's one-second timers need. */
const AHEAD = 1.6
const TICK_MS = 200

/** Some mods wrote a jingle at a whisper, others a full orchestra: how much to turn a song up or down. */
export function evenLevel(song: MidiSong): number {
  const steps = song.notes.flatMap((n): [number, number][] => [[n.start, n.gain], [n.end, -n.gain]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let sum = 0
  let most = 0
  for (const [, step] of steps) most = Math.max(most, (sum += step))
  return Math.min(2.5, Math.max(0.5, 2 / Math.max(most, 0.1)))
}

export interface Playback {
  /** Fades out and stops; `onEnd` is not called. */
  stop(): void
  readonly playing: boolean
}

export class MidiSynth {
  private ctx: AudioContext | null = null
  private out: AudioNode | null = null
  private noise: AudioBuffer | null = null

  /** The audio clock. Made on first use; it stays suspended until the page has had a click or a key press. */
  private context(): AudioContext {
    if (this.ctx === null) {
      this.ctx = new AudioContext()
      this.out = MidiSynth.output(this.ctx)
      this.noise = MidiSynth.noise(this.ctx)
    }
    return this.ctx
  }

  private static output(ctx: BaseAudioContext): AudioNode {
    const squash = ctx.createDynamicsCompressor()
    squash.threshold.value = -16
    squash.ratio.value = 6
    const gain = ctx.createGain()
    gain.gain.value = 0.55
    gain.connect(squash).connect(ctx.destination)
    return gain
  }

  private static noise(ctx: BaseAudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let seed = 1
    for (let i = 0; i < data.length; ++i) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0
      data[i] = seed / 0x80000000
    }
    return buffer
  }

  /** Whether sound can come out now: browsers wait for a click or key press on the page. */
  get running(): boolean {
    return this.ctx?.state === 'running'
  }

  /** Call from a click or key handler: lets the sound start. */
  unlock(): void {
    if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => undefined)
  }

  play(song: MidiSong, options: { loop?: boolean; onEnd?: () => void } = {}): Playback {
    const ctx = this.context()
    this.unlock()
    const bus = ctx.createGain()
    const level = evenLevel(song)
    bus.gain.value = level
    bus.connect(this.out!)
    const notes = [...song.notes].sort((a, b) => a.start - b.start)
    // A loop of nothing would never let go of the thread.
    const length = Math.max(song.duration, 0.25)
    const live = new Set<AudioScheduledSourceNode>()
    let origin = ctx.currentTime + 0.05
    let next = 0
    let playing = true
    const stop = () => {
      if (!playing) return
      playing = false
      clearInterval(timer)
      const now = ctx.currentTime
      bus.gain.setValueAtTime(level, now)
      bus.gain.linearRampToValueAtTime(0, now + 0.06)
      for (const node of live) node.stop(now + 0.08)
      setTimeout(() => bus.disconnect(), 200)
    }
    const schedule = () => {
      const until = ctx.currentTime + AHEAD
      for (;;) {
        while (next < notes.length && origin + notes[next].start < until) {
          const n = notes[next++]
          // Late notes (the page was busy or asleep) are skipped, not piled up.
          if (origin + n.start > ctx.currentTime - 0.05) this.note(ctx, bus, n, origin, live)
        }
        if (next < notes.length || origin + length > until) return
        if (!options.loop) {
          if (ctx.currentTime < origin + length) return
          stop()
          options.onEnd?.()
          return
        }
        origin = Math.max(origin + length, ctx.currentTime)
        next = 0
      }
    }
    const timer = setInterval(schedule, TICK_MS)
    schedule()
    return {
      stop,
      get playing() {
        return playing
      },
    }
  }

  private note(ctx: BaseAudioContext, bus: AudioNode, n: MidiNote, origin: number, live: Set<AudioScheduledSourceNode>): void {
    const at = Math.max(ctx.currentTime, origin + n.start)
    const pan = ctx.createStereoPanner()
    pan.pan.value = n.pan * 0.7
    pan.connect(bus)
    const run = (node: AudioScheduledSourceNode, from: number, to: number) => {
      live.add(node)
      node.onended = () => {
        live.delete(node)
        if (node === last) pan.disconnect()
      }
      node.start(from)
      node.stop(to)
      last = node
    }
    let last: AudioScheduledSourceNode | null = null
    if (n.channel === DRUMS) {
      this.drum(ctx, pan, n, at, run)
      return
    }
    const t = FAMILIES[n.program >> 3]
    const hz = (semis: number) => 440 * 2 ** ((n.key - 69 + semis) / 12)
    const peak = Math.max(0.0001, n.gain * t.level * 0.3)
    const end = Math.max(at + 0.03, origin + n.end)
    const env = ctx.createGain()
    const held = Math.max(0.0001, peak * t.sustain)
    env.gain.setValueAtTime(0.0001, at)
    env.gain.linearRampToValueAtTime(peak, at + t.attack)
    if (t.decay > 0) env.gain.setTargetAtTime(held, at + t.attack, t.decay / 3)
    else if (t.sustain < 1) env.gain.setTargetAtTime(held, at + t.attack, 0.08)
    env.gain.setTargetAtTime(0.0001, end, t.release / 3)
    let into: AudioNode = env
    if (t.cut > 0) {
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = Math.min(12000, hz(0) * t.cut)
      filter.connect(env)
      into = filter
    }
    env.connect(pan)
    for (const [shape, ratio, level] of t.waves) {
      const osc = ctx.createOscillator()
      osc.type = shape
      for (const [when, semis] of n.bends) osc.frequency.setValueAtTime(hz(semis) * ratio, Math.max(at, origin + when))
      const g = ctx.createGain()
      g.gain.value = level
      osc.connect(g).connect(into)
      run(osc, at, end + t.release * 1.5)
    }
  }

  private drum(ctx: BaseAudioContext, to: AudioNode, n: MidiNote, at: number, run: (node: AudioScheduledSourceNode, from: number, to: number) => void): void {
    const level = Math.max(0.0001, n.gain * 0.5)
    const hiss = (type: BiquadFilterType, hz: number, seconds: number, gain: number) => {
      const source = ctx.createBufferSource()
      source.buffer = this.noise ??= MidiSynth.noise(ctx)
      source.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = type
      filter.frequency.value = hz
      const env = ctx.createGain()
      env.gain.setValueAtTime(level * gain, at)
      env.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
      source.connect(filter).connect(env).connect(to)
      run(source, at, at + seconds)
    }
    const thump = (from: number, down: number, seconds: number, gain: number) => {
      const osc = ctx.createOscillator()
      osc.frequency.setValueAtTime(from, at)
      osc.frequency.exponentialRampToValueAtTime(down, at + seconds)
      const env = ctx.createGain()
      env.gain.setValueAtTime(level * gain, at)
      env.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
      osc.connect(env).connect(to)
      run(osc, at, at + seconds)
    }
    switch (n.key) {
      case 35:
      case 36:
        return thump(140, 42, 0.22, 1.5)
      case 37:
      case 38:
      case 39:
      case 40:
        thump(210, 140, 0.09, 0.6)
        return hiss('highpass', 1400, 0.16, 0.7)
      case 42:
      case 44:
        return hiss('highpass', 7500, 0.05, 0.45)
      case 46:
        return hiss('highpass', 7000, 0.3, 0.4)
      case 49:
      case 52:
      case 55:
      case 57:
        return hiss('highpass', 4500, 1.1, 0.5)
      case 51:
      case 53:
      case 59:
        return hiss('highpass', 6500, 0.45, 0.3)
      case 41:
      case 43:
      case 45:
      case 47:
      case 48:
      case 50: {
        const hz = 75 + (n.key - 41) * 13
        return thump(hz * 1.7, hz, 0.26, 1.1)
      }
      default:
        return hiss('bandpass', 2200 + (n.key % 12) * 260, 0.09, 0.5)
    }
  }
}

/** The one synth of the page: the game and the museum's jukebox share it. */
export const synth = new MidiSynth()
