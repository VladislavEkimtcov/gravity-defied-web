// Rainbow Road - AI builder: how hard a piece of road is, judged by bots of different skill riding it.
// Used by the server to pick chunks (never serve one nobody can get through) and to color the road,
// and by scripts/eval_track_builder.ts and scripts/label_track_difficulty.ts.
//
// A piece is judged on its own: a flat run-up, the piece, a flat run-out with the finish on it. Each
// panel rider gets `secs` of simulated time with respawns. The difficulty is how much of the panel
// fails: 0 = every rider finishes, 1 = none get anywhere.
import { LevelLoader } from '../../src/LevelLoader.ts'
import { ENGINE_SCALE, fixStart, newTrack, singleTrackPack, type Track } from '../../src/editor/mrg.ts'
import type { GamePhysics } from '../../src/GamePhysics.ts'
import { RUN_MS_PER_STEP, TICK_MS } from '../../src/mp/protocol.ts'
import type { RainbowDelta } from '../../src/mp/rainbowAi.ts'
import { StuntTracker } from '../../src/mp/StuntTracker.ts'
import { FileStream } from '../../src/utils/FileStream.ts'
import { RiderSim } from '../RiderSim.ts'
import { policyFor } from './skill.ts'

/**
 * Riders from the server's skill scale (skill.ts): demo AI, heuristic, light planner, full planner.
 * The last one is the referee for "possible at all".
 */
export const JUDGE_PANEL = [0.1, 0.45, 0.75, 1.0] as const

export type RideResult = {
  skill: number
  done: boolean
  /** Share of the piece covered at best, 0..1 (1 when finished). */
  reach: number
  attempts: number
  /** Got through the run-up and lead-in to the piece itself at least once. */
  entered: boolean
  /** Where each crash happened: file units past the start of the piece (negative = on the road before it). */
  falls: number[]
  /** How far the last attempt got if it was stuck there (no progress for STALL_MS) when time ran out, else null. */
  stall: number | null
  /** Simulated time when it finished (respawns included), else the whole budget. */
  ms: number
  /** What the last attempt was like on the piece itself. */
  feel: RideFeel
}

export type RideFeel = {
  /** Simulated time on the piece. */
  ms: number
  /** Of it, with both wheels off the ground. */
  airMs: number
  /** Whole turns in the air. */
  flips: number
  /** How much the speed varied: its standard deviation over its mean. */
  speedSwing: number
}

/**
 * How lively a ride was, 0..1: time in the air, changes of speed, flips. A guess at fun until players can
 * vote (docs/neural-track-builder.md §12); it only chooses between pieces that are otherwise fine.
 */
export function rideFun(f: RideFeel): number {
  if (f.ms === 0) return 0
  return 0.5 * Math.min(1, f.airMs / f.ms / 0.4) + 0.4 * Math.min(1, f.speedSwing / 0.6) + 0.1 * Math.min(1, f.flips)
}

/** The panel's fun: the mean over the riders that finished, 0 when none did. */
export function panelFun(rides: readonly RideResult[]): number {
  const done = rides.filter((r) => r.done)
  return done.length === 0 ? 0 : done.reduce((a, r) => a + rideFun(r.feel), 0) / done.length
}

/** Collects a RideFeel, one physics step at a time. */
class FeelMeter {
  private readonly stunts: StuntTracker
  private steps = 0
  private airSteps = 0
  private flips = 0
  private sum = 0
  private sumSq = 0
  private last: [number, number] | null = null
  private readonly physics: GamePhysics
  private readonly startX: number
  private readonly endX: number

  constructor(physics: GamePhysics, startX: number, endX: number) {
    this.physics = physics
    this.startX = startX
    this.endX = endX
    this.stunts = new StuntTracker(physics)
  }

  reset(): void {
    this.stunts.reset()
    this.steps = this.airSteps = this.flips = this.sum = this.sumSq = 0
    this.last = null
  }

  step(): void {
    const c = this.physics.getSimPart(0)
    const x = c.xF16 / 2 / ENGINE_SCALE
    const y = c.yF16 / 2 / ENGINE_SCALE
    this.stunts.step()
    const flips = this.stunts.takeReports().reduce((a, r) => a + (r.kind === 'flip' ? r.count : 0), 0)
    if (x >= this.startX && x <= this.endX) {
      this.steps++
      this.flips += flips
      if (this.stunts.isAirborne()) this.airSteps++
      const v = this.last === null ? 0 : Math.hypot(x - this.last[0], y - this.last[1])
      this.sum += v
      this.sumSq += v * v
    }
    this.last = [x, y]
  }

  read(): RideFeel {
    const n = Math.max(1, this.steps)
    const mean = this.sum / n
    const swing = mean > 0 ? Math.sqrt(Math.max(0, this.sumSq / n - mean * mean)) / mean : 0
    return { ms: this.steps * RUN_MS_PER_STEP, airMs: this.airSteps * RUN_MS_PER_STEP, flips: this.flips, speedSwing: swing }
  }
}
export type Judgement = {
  /** 0 (every rider finishes) .. 1 (no rider gets anywhere). */
  difficulty: number
  /** The strongest rider finished: nobody is asked to ride an impossible piece. */
  passable: boolean
  rides: RideResult[]
}

export type JudgeOptions = {
  /** Bike league (0..3). */
  league?: number
  /** Simulated seconds per rider, respawns included. */
  secs?: number
  panel?: readonly number[]
  /** Per-ride RNG seed (planner sampling); same seed, same verdict. */
  seed?: number
  /** Real road before the piece, ridden too but not scored (the model's seed). */
  lead?: readonly RainbowDelta[]
}

/** A rider that gets no further for this long is stuck. */
const STALL_MS = 4000

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Run-up, optional lead-in, the piece, then a flat run-out with the finish on it. File units. */
export function buildJudgeTrack(piece: readonly RainbowDelta[], lead: readonly RainbowDelta[] = []): { track: Track; startX: number; endX: number } {
  const t = newTrack('judge')
  const pts: [number, number][] = []
  let x = 0
  let y = 0
  pts.push([x, y])
  for (let i = 0; i < 8; i++) pts.push([(x += 25), y])
  for (const [dx, dy] of lead) pts.push([(x += dx), (y += dy)])
  const startX = x
  for (const [dx, dy] of piece) pts.push([(x += dx), (y += dy)])
  const endX = x
  for (let i = 0; i < 12; i++) pts.push([(x += 25), y])
  t.points = pts
  t.startX = 40 * ENGINE_SCALE
  t.finishX = (endX + 20) * ENGINE_SCALE
  return { track: fixStart(t), startX, endX }
}

/** One rider on a built track: did it finish, and how far into [startX, endX] did it get. */
export function rideTrack(track: Track, startX: number, endX: number, skill: number, opts: { league?: number; secs?: number; seed?: number } = {}): RideResult {
  const bytes = singleTrackPack(track)
  const loader = new LevelLoader(new FileStream(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer))
  loader.loadLevel(0, 0)
  // 2D collision: the bots read the ground as drawn (the 3D view lowers it 8 units).
  const persp = LevelLoader.isEnabledPerspective
  LevelLoader.isEnabledPerspective = false
  try {
    const sim = new RiderSim(loader)
    sim.physics.setMode(1)
    sim.physics.setMotoLeague(opts.league ?? 1)
    const policy = policyFor(skill, null, mulberry32((opts.seed ?? 1) ^ Math.round(skill * 1000)))
    const feel = new FeelMeter(sim.physics, startX, endX)
    const afterStep = policy.afterStep?.bind(policy)
    policy.afterStep = (p) => {
      afterStep?.(p)
      feel.step()
    }
    const limit = (opts.secs ?? 60) * 1000
    let now = 0
    let maxX = -Infinity
    let attempts = 1
    let done = false
    // This attempt: its best x, when it last got further, and whether its crash is noted (a crash can report twice).
    let runMaxX = -Infinity
    let advancedAt = 0
    let fell = false
    const falls: number[] = []
    const frontX = () => {
      const p = sim.physics.bikeParts
      return Math.max(p[1].motoComponents[5].xF16, p[2].motoComponents[5].xF16) / 2 / ENGINE_SCALE
    }
    sim.spawn(now, policy, [])
    while (now < limit && !done) {
      now += TICK_MS
      for (const ev of sim.tick(now, policy)) {
        if (ev.type === 'runStart') {
          attempts++
          feel.reset()
          runMaxX = -Infinity
          advancedAt = now
          fell = false
        }
        if (ev.type === 'finish') done = true
        if (ev.type === 'crash' && !fell) {
          fell = true
          falls.push(Math.round(frontX() - startX))
        }
      }
      const xf = frontX()
      if (xf > maxX) maxX = xf
      if (xf > runMaxX) {
        runMaxX = xf
        advancedAt = now
      }
    }
    const stall = !done && !fell && now - advancedAt >= STALL_MS ? Math.round(runMaxX - startX) : null
    const reach = done ? 1 : Math.max(0, Math.min(1, (maxX - startX) / Math.max(1, endX - startX)))
    return { skill, done, reach, attempts, entered: done || maxX >= startX, falls, stall, ms: now, feel: feel.read() }
  } finally {
    LevelLoader.isEnabledPerspective = persp
  }
}

/** Panel difficulty: each rider counts 1 for failing, less the more of the piece it covered. */
export function panelDifficulty(rides: readonly RideResult[]): number {
  if (rides.length === 0) return 0
  let fail = 0
  for (const r of rides) fail += r.done ? 0 : 1 - 0.5 * r.reach
  return fail / rides.length
}

export function judgePiece(piece: readonly RainbowDelta[], opts: JudgeOptions = {}): Judgement {
  const { track, startX, endX } = buildJudgeTrack(piece, opts.lead)
  const panel = opts.panel ?? JUDGE_PANEL
  const rides = panel.map((skill) => rideTrack(track, startX, endX, skill, opts))
  // Weaker riders that finish say nothing about the strongest; the strongest decides passability.
  const strongest = rides.reduce((a, b) => (b.skill > a.skill ? b : a))
  return { difficulty: panelDifficulty(rides), passable: strongest.done, rides }
}
