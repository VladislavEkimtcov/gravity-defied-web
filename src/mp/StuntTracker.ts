// Client-side stunt detection: watches the local rider's wheel contacts and body rotation
// while riding, and turns wheelies, stoppies, big air and flips into stunt reports.
import type { GameLevel } from '../GameLevel.ts'
import type { GamePhysics } from '../GamePhysics.ts'
import { LevelLoader } from '../LevelLoader.ts'
import { MathF16 } from '../MathF16.ts'
import { PERSPECTIVE_Y_OFFSET_F16, STUNT_MIN, type StuntReport } from './protocol.ts'

/** One full turn in MathF16.atan2F16's units (radians in 16.16 fixed point: 2 * pi * 65536). */
const TURN_F16 = 2 * 205887
/** ms per physics step (mirrors RUN_MS_PER_STEP). */
const STEP_MS = 20
/**
 * A wheel counts as touching while its centre is within this distance (F15 level units) of the
 * surface line: the wheel radius (57344) plus suspension sag measured at rest (~11000).
 */
const CONTACT_F15 = 70000

type Phase = 'ground' | 'wheelie' | 'stoppy' | 'air'

/** Distance from (x, y) to the nearest track segment, all in F15 level units (world x 8192). */
export function trackDistanceF15(level: GameLevel, x: number, y: number): number {
  const pts = level.pointPositions
  const n = level.pointsCount
  if (n < 2) return Infinity
  const reach = 40 * 8192
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (pts[mid][0] < x - reach) lo = mid
    else hi = mid
  }
  let best = Infinity
  for (let i = Math.max(0, lo - 1); i + 1 < n; i++) {
    const x0 = pts[i][0]
    const y0 = pts[i][1]
    const x1 = pts[i + 1][0]
    const y1 = pts[i + 1][1]
    if (x0 > x + reach) break
    const dx = x1 - x0
    const dy = y1 - y0
    const l2 = dx * dx + dy * dy
    let t = l2 > 0 ? ((x - x0) * dx + (y - y0) * dy) / l2 : 0
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const d = Math.hypot(x - (x0 + t * dx), y - (y0 + t * dy))
    if (d < best) best = d
  }
  return best
}

/**
 * Tracks one run at a time. Call step() once per physics step, after the step ran; it collects
 * one report per completed stunt, ready for takeReports().
 */
export class StuntTracker {
  private readonly physics: GamePhysics
  private phase: Phase = 'ground'
  /** Steps spent in the current phase. */
  private phaseSteps = 0
  /** Unwrapped chassis pitch (angleF16), accumulated over the whole run. */
  private spinF16 = 0
  /** spinF16 when the current stunt sequence (ground → air) began. */
  private spinStartF16 = 0
  private lastAngleF16 = 0
  private hasLastAngle = false
  private flipCounted = 0
  private airSteps = 0
  private reports: StuntReport[] = []

  constructor(physics: GamePhysics) {
    this.physics = physics
  }

  reset(): void {
    this.phase = 'ground'
    this.phaseSteps = 0
    this.spinF16 = 0
    this.spinStartF16 = 0
    this.lastAngleF16 = 0
    this.hasLastAngle = false
    this.flipCounted = 0
    this.airSteps = 0
    this.reports = []
  }

  /**
   * Wheel centre clearance over the surface, perspective-free (F15 level units): the distance from
   * each wheel centre to the nearest track segment, like the physics collision test.
   * native/gd_physics.hpp (StuntDetector, used to train the stunt bots) mirrors this.
   */
  private clearance(): { front: number; rear: number } {
    const level = this.physics.getLevelLoader().gameLevel
    if (level === null) return { front: 0, rear: 0 }
    const off = LevelLoader.isEnabledPerspective ? PERSPECTIVE_Y_OFFSET_F16 : 0
    const f = this.physics.getSimPart(1)
    const r = this.physics.getSimPart(2)
    return { front: trackDistanceF15(level, f.xF16 / 2, (f.yF16 - off) / 2), rear: trackDistanceF15(level, r.xF16 / 2, (r.yF16 - off) / 2) }
  }

  /** Chassis angle (front vs rear wheel axis) in the game's angle units. */
  private bodyAngleF16(): number {
    const f = this.physics.getSimPart(1)
    const r = this.physics.getSimPart(2)
    return MathF16.atan2F16(f.xF16 - r.xF16, f.yF16 - r.yF16)
  }

  /** Accumulates the angle change since the last call, handling wraparound. */
  private accumulateSpin(angleF16: number): void {
    if (!this.hasLastAngle) {
      this.lastAngleF16 = angleF16
      this.hasLastAngle = true
      return
    }
    let d = angleF16 - this.lastAngleF16
    if (d > TURN_F16 / 2) d -= TURN_F16
    else if (d < -TURN_F16 / 2) d += TURN_F16
    this.spinF16 += d
    this.lastAngleF16 = angleF16
  }

  /** Whole turns rotated since the current sequence began (always positive). */
  private turnsDone(): number {
    return Math.trunc(Math.abs(this.spinF16 - this.spinStartF16) / TURN_F16)
  }

  /** One physics step finished: transitions between ground/wheelie/stoppy/air and emits reports. */
  step(): void {
    const angle = this.bodyAngleF16()
    this.accumulateSpin(angle)

    if (this.physics.isBikeCrashed()) {
      // A crash voids any stunt still in progress; completed flips already counted stand.
      this.resetPhase()
      return
    }
    const { front, rear } = this.clearance()
    const frontDown = front < CONTACT_F15
    const rearDown = rear < CONTACT_F15

    if (!frontDown && !rearDown) {
      this.enterPhase('air')
      this.airSteps++
      this.phaseSteps++
      const turns = this.turnsDone()
      if (turns > this.flipCounted) this.flipCounted = turns
      return
    }
    // Landing after air: close the air and emit its stunts.
    if (this.phase === 'air') {
      this.finishAir()
    }
    if (!frontDown && rearDown) {
      this.enterPhase('wheelie')
    } else if (frontDown && !rearDown) {
      this.enterPhase('stoppy')
    } else {
      this.enterPhase('ground')
    }
  }

  /** Closes the current phase (emitting its report) and moves to the next. */
  private enterPhase(to: Phase): void {
    if (this.phase !== to) {
      this.closePhase()
      this.phase = to
      this.phaseSteps = 0
      if (to === 'ground') {
        // A new stunt sequence begins with the current rotation as its baseline.
        this.spinStartF16 = this.spinF16
        this.flipCounted = 0
        this.airSteps = 0
      }
    }
    this.phaseSteps++
  }

  /** Emits the report for the phase that just ended. */
  private closePhase(): void {
    const ms = this.phaseSteps * STEP_MS
    if (this.phase === 'wheelie' && ms >= STUNT_MIN.wheelie) {
      this.reports.push({ kind: 'wheelie', count: ms, airMs: 0 })
    } else if (this.phase === 'stoppy' && ms >= STUNT_MIN.stoppy) {
      this.reports.push({ kind: 'stoppy', count: ms, airMs: 0 })
    } else if (this.phase === 'air') {
      this.finishAir()
    }
  }

  /** Ends an airborne phase: emits flip (whole turns) and long-air reports. */
  private finishAir(): void {
    if (this.phase !== 'air') return
    const airMs = this.airSteps * STEP_MS
    if (this.flipCounted >= STUNT_MIN.flip) {
      this.reports.push({ kind: 'flip', count: this.flipCounted, airMs })
    }
    if (airMs >= STUNT_MIN.air) {
      this.reports.push({ kind: 'air', count: airMs, airMs })
    }
    this.flipCounted = 0
    this.airSteps = 0
  }

  private resetPhase(): void {
    this.phase = 'ground'
    this.phaseSteps = 0
    this.spinStartF16 = this.spinF16
    this.flipCounted = 0
    this.airSteps = 0
  }

  /** Both wheels were off the ground at the last step. */
  isAirborne(): boolean {
    return this.phase === 'air'
  }

  /** Reports completed since the last call (each stunt is reported exactly once). */
  takeReports(): StuntReport[] {
    if (this.reports.length === 0) return []
    const out = this.reports
    this.reports = []
    return out
  }
}
