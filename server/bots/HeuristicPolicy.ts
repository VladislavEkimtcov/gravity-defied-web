// Terrain-aware controller ported from scripts/verify_career.mjs runBotAttempt (multi.md §10.3).
import type { GamePhysics } from '../../src/GamePhysics.ts'
import type { BotPolicy } from '../RiderSim.ts'
import { STEP_S, type Mimic } from './Mimic.ts'
import { inspectAhead } from './terrain.ts'

export type BotProfile = {
  baseRelPitch: number
  airBias: number
  wheelieBoost: number
  maxPitch: number
  minPitch: number
  speedCap: number
  airThrottle: number
}

export const PROFILES = {
  steady: { baseRelPitch: -0.08, airBias: 0.0, wheelieBoost: 0.24, maxPitch: 1.05, minPitch: -0.85, speedCap: 28, airThrottle: 0 },
  flow: { baseRelPitch: 0.02, airBias: 0.05, wheelieBoost: 0.34, maxPitch: 1.18, minPitch: -0.95, speedCap: 48, airThrottle: 0 },
  attack: { baseRelPitch: -0.04, airBias: 0.08, wheelieBoost: 0.42, maxPitch: 1.25, minPitch: -1.05, speedCap: 75, airThrottle: 1 },
} as const satisfies Record<string, BotProfile>

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function blend(a: BotProfile, b: BotProfile, t: number): BotProfile {
  return {
    baseRelPitch: lerp(a.baseRelPitch, b.baseRelPitch, t),
    airBias: lerp(a.airBias, b.airBias, t),
    wheelieBoost: lerp(a.wheelieBoost, b.wheelieBoost, t),
    maxPitch: lerp(a.maxPitch, b.maxPitch, t),
    minPitch: lerp(a.minPitch, b.minPitch, t),
    speedCap: lerp(a.speedCap, b.speedCap, t),
    airThrottle: lerp(a.airThrottle, b.airThrottle, t) >= 0.5 ? 1 : 0,
  }
}

/** steady (t=0) → flow (t=0.5) → attack (t=1). */
export function lerpProfile(t: number): BotProfile {
  const c = Math.max(0, Math.min(1, t))
  return c < 0.5 ? blend(PROFILES.steady, PROFILES.flow, c * 2) : blend(PROFILES.flow, PROFILES.attack, (c - 0.5) * 2)
}

export type Action = [throttle: number, lean: number]

/** Bike pose in world units, read from the simulation state. */
export function readPose(p: GamePhysics): { fx: number; fy: number; rx: number; ry: number; vx: number; pitch: number } {
  const front = p.getSimPart(1)
  const rear = p.getSimPart(2)
  const chassis = p.getSimPart(0)
  const fx = front.xF16 / 16384
  const fy = front.yF16 / 16384
  const rx = rear.xF16 / 16384
  const ry = rear.yF16 / 16384
  return { fx, fy, rx, ry, vx: chassis.velocityXF16 / 65536, pitch: Math.atan2(fy - ry, fx - rx) }
}

/** The closed-loop control law with its small amount of memory; cloneable for planner rollouts. */
export class HeuristicController {
  readonly profile: BotProfile
  /** Pitch prediction horizon in steps (7.5 in verify_career; longer when inputs are delayed). */
  readonly leadSteps: number
  step = 0
  prevPitch = 0
  maxProgressX = -Infinity
  lastProgressCheckX = -Infinity
  stuckTicks = 0
  /** Front-wheel x on the previous step, for the speed estimate. */
  prevFx = NaN
  /** Smoothed speed, world units per second of game time (comparable with the teacher's). */
  speed = 0
  /** Sigma-delta residue that turns a blended throttle back into -1 / 0 / +1. */
  throttleAcc = 0
  readonly mimic: Mimic | null

  constructor(profile: BotProfile, leadSteps = 7.5, mimic: Mimic | null = null) {
    this.profile = profile
    this.leadSteps = leadSteps
    this.mimic = mimic
  }

  reset(): void {
    this.step = 0
    this.prevPitch = 0
    this.maxProgressX = -Infinity
    this.lastProgressCheckX = -Infinity
    this.stuckTicks = 0
    this.prevFx = NaN
    this.speed = 0
    this.throttleAcc = 0
  }

  copyFrom(o: HeuristicController): void {
    this.step = o.step
    this.prevPitch = o.prevPitch
    this.maxProgressX = o.maxProgressX
    this.lastProgressCheckX = o.lastProgressCheckX
    this.stuckTicks = o.stuckTicks
    this.prevFx = o.prevFx
    this.speed = o.speed
    this.throttleAcc = o.throttleAcc
  }

  /** Decides the input for the current step and advances the controller's memory. */
  decide(p: GamePhysics): Action {
    const level = p.getLevelLoader().gameLevel
    const step = this.step++
    const { fx, fy, rx, ry, vx, pitch } = readPose(p)
    const pitchVel = pitch - this.prevPitch
    this.prevPitch = pitch
    if (!Number.isNaN(this.prevFx)) this.speed += ((fx - this.prevFx) / STEP_S - this.speed) * 0.3
    this.prevFx = fx
    if (this.maxProgressX === -Infinity) {
      this.maxProgressX = fx
      this.lastProgressCheckX = fx
    }
    if (fx > this.maxProgressX) this.maxProgressX = fx
    if (step % 260 === 0 && step > 0) {
      if (this.maxProgressX - this.lastProgressCheckX < 4) {
        this.stuckTicks++
      } else {
        this.stuckTicks = 0
        this.lastProgressCheckX = this.maxProgressX
      }
    }
    if (step < 30 || level === null) return [0, 0]

    const profile = this.profile
    const ahead = inspectAhead(level, fx, rx)
    // Knowingly wrong with the 3D view on (as the server runs): the ride line is rideLineLift() higher, so this is
    // always "in the air" and the on-ground rules below never act. Correcting it alone made mid-level bots crash
    // about 40% more, with no more finishes: those rules need work first (docs/neural-track-builder.md §12.3).
    const frontClear = fy - ahead.frontGroundY - 7
    const rearClear = ry - ahead.rearGroundY - 7
    const inAir = frontClear > 5.0 && rearClear > 5.0
    const groundAngle = ahead.chordAngle
    let targetPitch = groundAngle + profile.baseRelPitch
    if (inAir) {
      targetPitch = ahead.avgAheadAngle * 0.75 + profile.airBias
    } else if (ahead.maxStepRise > 11 && ahead.distToStep < 22 && ahead.distToStep > 2) {
      targetPitch = groundAngle + profile.wheelieBoost
    } else if (ahead.hasGap && ahead.distToGap < 18) {
      targetPitch = Math.max(groundAngle + 0.1, 0.12)
    }
    targetPitch = Math.max(profile.minPitch, Math.min(profile.maxPitch, targetPitch))
    // Steer toward the teacher: the more this bot has failed here, the more of its pitch it takes.
    const g = this.mimic?.guide(fx + Math.max(0, this.speed) * STEP_S * 2) ?? null
    if (g !== null) targetPitch += angleDiff(g.pitch, targetPitch) * g.w

    const pitchErr = targetPitch - (pitch + pitchVel * this.leadSteps)
    let lean = 0
    if (pitchErr > 0.04) lean = -1
    else if (pitchErr < -0.04) lean = 1

    let throttle = 1
    // Where the teacher held this pose, its pose is evidence enough: skip the safety rails.
    const followTeacher = g !== null && g.w > 0.5 && Math.abs(angleDiff(pitch, g.pitch)) < 0.25
    if (inAir) {
      throttle = profile.airThrottle
    } else if (!followTeacher) {
      if (pitch > 1.22 && pitchVel > 0) {
        throttle = 0
        lean = 1
      }
      if (pitch - groundAngle > 0.68 && pitchVel > 0.005) {
        throttle = 0
        lean = 1
      }
      if (pitch > 1.38) {
        throttle = -1
        lean = 1
      }
      if (!ahead.hasGap && vx > profile.speedCap) throttle = 0
      if (ahead.hasGap && ahead.distToGap < 12 && ahead.frontSlope < -0.2 && vx > 18) throttle = -1
    }
    if (g !== null && !inAir && !Number.isNaN(g.speed)) {
      const err = g.speed - this.speed
      const copy = err > -1 ? 1 : err > -6 ? 0 : -1
      const want = throttle * (1 - g.w) + copy * g.w + this.throttleAcc
      throttle = Math.max(-1, Math.min(1, Math.round(want)))
      this.throttleAcc = want - throttle
    }
    if (this.stuckTicks >= 1 && step % 90 < 35) {
      throttle = 1
      lean = step % 90 < 18 ? -1 : 1
    }
    return [throttle, lean]
  }
}

function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}

export type HumanizeOptions = { delayMs: number; mistakeP: number; rand?: () => number }

/** Reaction delay (input FIFO of round(delay/15 ms) entries) and occasional mistakes. */
export class Humanizer {
  private readonly fifo: Action[] = []
  private readonly delaySteps: number
  private readonly mistakeP: number
  private readonly rand: () => number
  private stepCount = 0
  private mistake: Action | null = null
  private mistakeLeft = 0

  constructor(o: HumanizeOptions) {
    this.delaySteps = Math.max(0, Math.round(o.delayMs / 15))
    this.mistakeP = o.mistakeP
    this.rand = o.rand ?? Math.random
  }

  reset(): void {
    this.fifo.length = 0
    this.stepCount = 0
    this.mistake = null
    this.mistakeLeft = 0
  }

  apply(desired: Action): Action {
    this.fifo.push(desired)
    let out: Action = [0, 0]
    if (this.fifo.length > this.delaySteps) out = this.fifo.shift() as Action
    // One mistake roll every ~200 ms (13 steps of 15 ms).
    if (++this.stepCount % 13 === 0 && this.mistakeLeft <= 0 && this.rand() < this.mistakeP) {
      const which = this.rand() < 0.5 ? 0 : 1
      const delta = this.rand() < 0.5 ? -1 : 1
      const m: Action = [out[0], out[1]]
      m[which] = Math.max(-1, Math.min(1, m[which] + delta))
      if (m[which] === out[which]) m[which] = Math.max(-1, Math.min(1, out[which] - delta))
      this.mistake = m
      this.mistakeLeft = 3 + Math.floor(this.rand() * 6)
    }
    if (this.mistakeLeft > 0 && this.mistake !== null) {
      this.mistakeLeft--
      return this.mistake
    }
    return out
  }
}

export class HeuristicPolicy implements BotPolicy {
  private readonly controller: HeuristicController
  private readonly humanizer: Humanizer

  constructor(profile: BotProfile, humanize: HumanizeOptions = { delayMs: 0, mistakeP: 0 }, mimic: Mimic | null = null) {
    // Look further ahead by the reaction delay so the pitch loop stays stable.
    this.controller = new HeuristicController(profile, 7.5 + Math.round(humanize.delayMs / 15), mimic)
    this.humanizer = new Humanizer(humanize)
  }

  reset(): void {
    this.controller.reset()
    this.humanizer.reset()
  }

  onSpawn(): void {
    this.reset()
  }

  apply(p: GamePhysics): void {
    const [t, l] = this.humanizer.apply(this.controller.decide(p))
    p.setInputDirection(t, l)
  }
}
