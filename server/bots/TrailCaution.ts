// Road past the finish is drawn flying into place just ahead of the front rider (GameLevel.rainbowWarpOffsetY), so
// whoever breaks new ground can't see far and slows down. Bots read the finished road from the level
// and would race on regardless. This gives them the same doubt: out in front they let go of the throttle
// above a careful speed, which lets the others catch up; on road someone has already ridden they ride as ever.
// The same throttle release keeps a bot under its top speed (skill.ts topSpeedFor), on any road.
// The weakest classic bots (the menu's demo AI, SimplePolicy) steer inside the physics step and aren't held back.
import type { GamePhysics } from '../../src/GamePhysics.ts'
import { WARP_SOLID_AHEAD, WARP_ZONE, type GameLevel } from '../../src/GameLevel.ts'
import { readPose } from './HeuristicPolicy.ts'
import { STEP_S, type Mimic } from './Mimic.ts'
import { inspectAhead, rideLineLift } from './terrain.ts'

/**
 * Speed (file units per second of game time, which runs at 4/3 of real time) a bot allows itself when it sees
 * no further than the settled road. In front all the way, neural bots average 46 instead of 69 (per second of
 * real time), the others 43 instead of 64.
 */
const CAREFUL_SPEED = 30
/** Rear wheel height above the ride line (file units) from which it no longer drives the bike. */
const AIRBORNE = 12
/** With no progress for this long (physics steps), caution is what's in the way: drop it. */
const PATIENCE_STEPS = 150
/** ... until the bot is this much further on. */
const RELIEF = 60

/**
 * Settled road ahead of a rider at `x`, in file units, when the furthest anyone has been on this map is `trail`.
 * Infinity up to the finish flag: only the road past it flies in.
 */
export function settledRoadAhead(level: GameLevel, x: number, trail: number): number {
  if (level.rainbowStartIndex === -1 || x * 8192 <= level.pointPositions[level.finishFlagPoint][0]) return Infinity
  const seam = level.pointPositions[level.rainbowStartIndex][0] / 8192
  return Math.max(seam, trail + WARP_SOLID_AHEAD) - x
}

export class TrailCaution {
  /** Settled road ahead of this bot, in file units; Infinity = nothing to be careful about. */
  settledAhead = Infinity
  /** The fastest this bot rides on the ground (file units per second), wherever it is. */
  topSpeed = Infinity
  /**
   * The more the bot has come to trust a human it copies, the higher its top speed, until there is none. It
   * learns that trust by failing where they got through, and a jump needs their speed from well before it.
   */
  mimic: Mimic | null = null
  private lastX = NaN
  private speed = 0
  private bestX = -Infinity
  private idle = 0
  private boldUntilX = -Infinity

  reset(): void {
    this.lastX = NaN
    this.speed = 0
    this.bestX = -Infinity
    this.idle = 0
    this.boldUntilX = -Infinity
  }

  /** Call after the bot has chosen its input for this step: may take the throttle away. */
  apply(p: GamePhysics): void {
    const { fx, rx, ry } = readPose(p)
    if (!Number.isNaN(this.lastX)) this.speed += ((fx - this.lastX) / STEP_S - this.speed) * 0.3
    this.lastX = fx
    if (fx > this.bestX + 1) {
      this.bestX = fx
      this.idle = 0
    } else if (++this.idle >= PATIENCE_STEPS) {
      this.boldUntilX = this.bestX + RELIEF
      this.idle = 0
    }
    const doubt = Math.min(1, (WARP_SOLID_AHEAD + WARP_ZONE - this.settledAhead) / WARP_ZONE)
    const tooFast = this.speed > this.topSpeed / Math.max(1e-6, 1 - (this.mimic?.peakWeight() ?? 0))
    const tooBold = doubt > 0 && this.speed > CAREFUL_SPEED / doubt
    if (fx < this.boldUntilX || !(tooFast || tooBold)) return
    const level = p.getLevelLoader().gameLevel
    if (level === null) return
    const ahead = inspectAhead(level, fx, rx)
    // Off the ground the throttle only turns the bike (a wheelie still drives it), and a gap needs the run-up.
    if (ry - ahead.rearGroundY - rideLineLift() > AIRBORNE || ahead.hasGap) return
    // Climbs and steps excuse a cautious bot too, but not a slow one: with them, top speeds hardly mattered.
    if (!tooFast && (ahead.avgAheadAngle > 0.2 || ahead.maxStepRise > 0)) return
    p.releaseThrottle()
  }
}
