// "The bot watches you": the server records every human run from the snapshots it already
// receives, keeps the best one on the current map as the teacher, and each bot blends the
// teacher's pitch and speed profile into its own plan. A bot leans on the teacher more each
// time it fails short of the teacher, most of all on the stretch where it keeps failing.
import type { GhostSnap } from '../../src/mp/protocol.ts'

/** Reference bins are this many world units wide. */
const BIN = 1
/** The last stretch before a crash is how the teacher crashed: never copy it. */
const CRASH_TRIM = 8
/** Speed is measured over ±this many bins. */
const SPEED_HALF_WINDOW = 3
/** Game time per physics step (RUN_MS_PER_STEP), in seconds. */
export const STEP_S = 0.02

/** Each failure short of the teacher: global trust up, and a bump just before the failure point. */
const FAIL_GLOBAL = 0.08
const FAIL_LOCAL = 0.35
const FAIL_LOCAL_BEFORE = 35
const FAIL_LOCAL_AFTER = 4
const GLOBAL_MAX = 0.85
/** Finishing slower than the teacher nudges trust up; beating it lets it fade. */
const SLOWER_FINISH_GLOBAL = 0.05
const BEAT_DECAY = 0.6
/**
 * Failing while copying hard, at a spot this bot once rode past on its own, means the copying
 * is the problem (pose tracking cannot always reproduce the teacher's inputs): back off there.
 */
const BACKOFF_ABOVE_W = 0.6
const BACKOFF_LOCAL = 0.5
const BACKOFF_GLOBAL = 0.85

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

type Sample = { x: number; pitch: number; tCs: number }

export function poseFromSnap(s: GhostSnap): { fx: number; pitch: number; crashed: boolean } {
  // p: chassis (0), front wheel (1), rear wheel (2), ... as x,y F16 pairs; world = F16 / 16384.
  const fx = s.p[2] / 16384
  const fy = s.p[3] / 16384
  const rx = s.p[4] / 16384
  const ry = s.p[5] / 16384
  return { fx, pitch: Math.atan2(fy - ry, fx - rx), crashed: s.c === 1 }
}

/** One recorded run, resampled on x: what pitch the teacher held and how fast it went. */
export class TeacherRun {
  readonly playerId: string
  readonly name: string
  readonly finished: boolean
  readonly timeCs: number | null
  readonly x0: number
  /** Furthest x the run reached. */
  readonly reachX: number
  /** Furthest x worth copying (trimmed before a crash). */
  readonly validX: number
  private readonly pitch: Float32Array
  /** World units per second of game time; NaN where the run timer was not running. */
  private readonly speed: Float32Array
  /** The run's per-step input bits (hex) and perspective setting, when the client sent them. */
  inputs: string | null = null
  persp: boolean | null = null

  private constructor(o: { playerId: string; name: string; finished: boolean; timeCs: number | null; x0: number; reachX: number; validX: number; pitch: Float32Array; speed: Float32Array }) {
    this.playerId = o.playerId
    this.name = o.name
    this.finished = o.finished
    this.timeCs = o.timeCs
    this.x0 = o.x0
    this.reachX = o.reachX
    this.validX = o.validX
    this.pitch = o.pitch
    this.speed = o.speed
  }

  /** Builds from frontier samples (strictly increasing x). Null when there is too little. */
  static build(playerId: string, name: string, samples: Sample[], end: { finished: boolean; timeCs: number | null }): TeacherRun | null {
    if (samples.length < 4) return null
    const x0 = Math.floor(samples[0].x)
    const reachX = samples[samples.length - 1].x
    const validX = end.finished ? reachX : reachX - CRASH_TRIM
    const n = Math.floor((reachX - x0) / BIN) + 1
    if (validX <= x0 + BIN || n < 2) return null
    const pitch = new Float32Array(n)
    const tCs = new Float64Array(n)
    // Unwrap pitch so interpolation across ±π stays on the short arc.
    const unwrapped: number[] = [samples[0].pitch]
    for (let i = 1; i < samples.length; i++) unwrapped.push(unwrapped[i - 1] + wrapAngle(samples[i].pitch - samples[i - 1].pitch))
    let j = 0
    for (let b = 0; b < n; b++) {
      const x = x0 + b * BIN
      while (j < samples.length - 2 && samples[j + 1].x < x) j++
      const a = samples[j]
      const c = samples[j + 1]
      const t = Math.max(0, Math.min(1, (x - a.x) / Math.max(1e-6, c.x - a.x)))
      pitch[b] = wrapAngle(unwrapped[j] + (unwrapped[j + 1] - unwrapped[j]) * t)
      // The run timer reads 0 until the start line: no timing there.
      tCs[b] = a.tCs > 0 && c.tCs > 0 ? a.tCs + (c.tCs - a.tCs) * t : NaN
    }
    const speed = new Float32Array(n).fill(NaN)
    for (let b = 0; b < n; b++) {
      const lo = Math.max(0, b - SPEED_HALF_WINDOW)
      const hi = Math.min(n - 1, b + SPEED_HALF_WINDOW)
      const dt = (tCs[hi] - tCs[lo]) / 100
      if (hi > lo && dt > 0) speed[b] = ((hi - lo) * BIN) / dt
    }
    return new TeacherRun({ playerId, name, finished: end.finished, timeCs: end.timeCs, x0, reachX, validX, pitch, speed })
  }

  covers(x: number): boolean {
    return x >= this.x0 && x <= this.validX
  }

  /** The teacher's pitch and speed at x, or null outside the copyable stretch. */
  at(x: number): { pitch: number; speed: number } | null {
    if (!this.covers(x)) return null
    const f = (x - this.x0) / BIN
    const i = Math.min(this.pitch.length - 2, Math.floor(f))
    const t = f - i
    const p = this.pitch[i] + wrapAngle(this.pitch[i + 1] - this.pitch[i]) * t
    const s0 = this.speed[i]
    const s1 = this.speed[i + 1]
    const speed = Number.isNaN(s0) ? s1 : Number.isNaN(s1) ? s0 : s0 + (s1 - s0) * t
    return { pitch: wrapAngle(p), speed }
  }

  /** True when this run should replace `o` as the teacher. */
  beats(o: TeacherRun | null): boolean {
    if (o === null) return true
    if (this.finished !== o.finished) return this.finished
    if (this.finished) return (this.timeCs ?? Infinity) < (o.timeCs ?? Infinity)
    return this.reachX > o.reachX + 1
  }
}

type LiveRun = { runId: number; name: string; samples: Sample[]; maxX: number; ended: boolean; persp: boolean | null; inputs: string[]; inputLen: number }

/** Inputs kept per run (steps): 10 minutes at 50 steps/s. */
const MAX_RUN_INPUTS = 30000

/** Watches every human's runs on the current map and keeps the best one. */
export class TeacherBoard {
  private readonly live = new Map<string, LiveRun>()
  teacher: TeacherRun | null = null
  /** Bumped whenever the teacher changes. */
  version = 0
  onNewTeacher: ((t: TeacherRun) => void) | null = null

  reset(): void {
    this.live.clear()
    this.teacher = null
    this.version++
  }

  runStart(playerId: string, name: string, runId: number, persp?: 0 | 1): void {
    const cur = this.live.get(playerId)
    if (cur !== undefined && runId <= cur.runId) {
      // A reconnect re-announces the run: inputs sent meanwhile are lost, so it cannot be replayed.
      if (runId === cur.runId) cur.persp = null
      return
    }
    this.live.set(playerId, { runId, name, samples: [], maxX: -Infinity, ended: false, persp: persp === undefined ? null : persp === 1, inputs: [], inputLen: 0 })
  }

  private addInputs(run: LiveRun, chunk: string | undefined): void {
    if (chunk === undefined || chunk.length === 0 || run.persp === null) return
    if (run.inputLen + chunk.length > MAX_RUN_INPUTS) {
      run.persp = null
      run.inputs = []
      return
    }
    run.inputs.push(chunk)
    run.inputLen += chunk.length
  }

  state(playerId: string, name: string, runId: number, runCs: number, s: GhostSnap, inputs?: string): void {
    let run = this.live.get(playerId)
    if (run === undefined || runId > run.runId) {
      this.runStart(playerId, name, runId)
      run = this.live.get(playerId) as LiveRun
    }
    if (runId !== run.runId || run.ended) return
    this.addInputs(run, inputs)
    const pose = poseFromSnap(s)
    if (pose.crashed) return
    // Only frontier samples: a roll back does not rewrite what the run already showed.
    if (pose.fx <= run.maxX) return
    run.maxX = pose.fx
    run.samples.push({ x: pose.fx, pitch: pose.pitch, tCs: runCs })
  }

  crash(playerId: string, runId: number, inputs?: string): void {
    this.end(playerId, runId, { finished: false, timeCs: null }, inputs)
  }

  finish(playerId: string, runId: number, timeCs: number, inputs?: string): void {
    this.end(playerId, runId, { finished: true, timeCs }, inputs)
  }

  private end(playerId: string, runId: number, end: { finished: boolean; timeCs: number | null }, inputs?: string): void {
    const run = this.live.get(playerId)
    if (run === undefined || run.runId !== runId || run.ended) return
    this.addInputs(run, inputs)
    run.ended = true
    const t = TeacherRun.build(playerId, run.name, run.samples, end)
    if (t !== null && run.persp !== null && run.inputLen > 0) {
      t.inputs = run.inputs.join('')
      t.persp = run.persp
    }
    run.samples = []
    run.inputs = []
    if (t !== null && t.beats(this.teacher)) {
      this.teacher = t
      this.version++
      this.onNewTeacher?.(t)
    }
  }
}

export type Guide = { w: number; pitch: number; speed: number }

/** One bot's trust in the teacher: a global level plus bumps where it keeps failing. */
export class Mimic {
  readonly board: TeacherBoard
  private globalW = 0
  /** Local trust per x bin, indexed from localX0. */
  private local = new Float32Array(0)
  private localX0 = 0
  failures = 0
  backoffs = 0
  /** Furthest this bot has got on its own runs this map (Infinity once it has finished). */
  ownBestX = -Infinity
  /** Forces the weight (tests and the mimic bench). */
  forcedW: number | null = null

  constructor(board: TeacherBoard) {
    this.board = board
  }

  reset(): void {
    this.globalW = 0
    this.local = new Float32Array(0)
    this.failures = 0
    this.backoffs = 0
    this.ownBestX = -Infinity
  }

  weightAt(x: number): number {
    if (this.forcedW !== null) return this.forcedW
    const i = Math.floor((x - this.localX0) / BIN)
    const l = i >= 0 && i < this.local.length ? this.local[i] : 0
    return Math.min(1, this.globalW + l)
  }

  /** Highest trust anywhere: how much this bot is copying at all. */
  peakWeight(): number {
    if (this.forcedW !== null) return this.forcedW
    let m = 0
    for (const v of this.local) m = Math.max(m, v)
    return Math.min(1, this.globalW + m)
  }

  /** What to steer toward at x, or null when there is nothing to copy there. */
  guide(x: number): Guide | null {
    const t = this.board.teacher
    if (t === null) return null
    const w = this.weightAt(x)
    if (w <= 0.001) return null
    const r = t.at(x)
    return r === null ? null : { w, pitch: r.pitch, speed: r.speed }
  }

  /** The bot's run ended at frontier x without finishing. */
  onFail(x: number): void {
    const t = this.board.teacher
    const beenPast = x + 5 < this.ownBestX
    this.ownBestX = Math.max(this.ownBestX, x)
    // Only a failure the teacher rode past counts: the teacher has something to show here.
    if (t === null || t.reachX < x + 5) return
    if (beenPast && this.weightAt(x) >= BACKOFF_ABOVE_W) {
      this.backoffs++
      this.globalW *= BACKOFF_GLOBAL
      this.scaleLocal(x - FAIL_LOCAL_BEFORE, x + FAIL_LOCAL_AFTER, BACKOFF_LOCAL)
      return
    }
    this.failures++
    this.globalW = Math.min(GLOBAL_MAX, this.globalW + FAIL_GLOBAL)
    this.ensureLocal(t)
    const from = x - FAIL_LOCAL_BEFORE
    const to = x + FAIL_LOCAL_AFTER
    for (let b = Math.floor((from - this.localX0) / BIN); b <= Math.ceil((to - this.localX0) / BIN); b++) {
      if (b < 0 || b >= this.local.length) continue
      const bx = this.localX0 + b * BIN
      // Strongest right before the failure, tapering back along the approach.
      const taper = bx > x ? 1 : 1 - ((x - bx) / FAIL_LOCAL_BEFORE) * 0.6
      this.local[b] = Math.min(1, this.local[b] + FAIL_LOCAL * taper)
    }
  }

  onFinish(timeCs: number): void {
    this.ownBestX = Infinity
    const t = this.board.teacher
    if (t === null) return
    if (t.finished && t.timeCs !== null && t.timeCs < timeCs) {
      this.globalW = Math.min(GLOBAL_MAX, this.globalW + SLOWER_FINISH_GLOBAL)
    } else {
      // Matched or beat the teacher: ride more of its own way again.
      this.globalW *= BEAT_DECAY
      for (let i = 0; i < this.local.length; i++) this.local[i] *= BEAT_DECAY
    }
  }

  private scaleLocal(from: number, to: number, k: number): void {
    for (let b = Math.floor((from - this.localX0) / BIN); b <= Math.ceil((to - this.localX0) / BIN); b++) {
      if (b >= 0 && b < this.local.length) this.local[b] *= k
    }
  }

  private ensureLocal(t: TeacherRun): void {
    const has = this.local.length > 0
    const x0 = has ? Math.min(this.localX0, t.x0 - FAIL_LOCAL_BEFORE) : t.x0 - FAIL_LOCAL_BEFORE
    const end = Math.max(has ? this.localX0 + this.local.length * BIN : -Infinity, t.reachX + FAIL_LOCAL_AFTER + 1)
    const n = Math.ceil((end - x0) / BIN) + 1
    if (has && x0 === this.localX0 && n <= this.local.length) return
    const next = new Float32Array(n)
    if (has) next.set(this.local, Math.round((this.localX0 - x0) / BIN))
    this.local = next
    this.localX0 = x0
  }
}
