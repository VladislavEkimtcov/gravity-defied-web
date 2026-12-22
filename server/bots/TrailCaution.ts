// Rainbow Road is drawn flying into place just ahead of the front rider (GameLevel.rainbowWarpOffsetY), so
// whoever breaks new ground can't see far and slows down. Bots read the finished road from the level
// and would race on regardless. This gives them the same doubt: out in front they let go of the throttle
// above a careful speed, which lets the others catch up; on road someone has already ridden they ride as ever.
// The weakest classic bots (the menu's demo AI, SimplePolicy) steer inside the physics step and aren't held back.
import type { GamePhysics } from '../../src/GamePhysics.ts'
import { PERSPECTIVE_Y_OFFSET_F16 } from '../../src/mp/protocol.ts'
import { WARP_SOLID_AHEAD, WARP_ZONE, type GameLevel } from '../../src/GameLevel.ts'
import { LevelLoader } from '../../src/LevelLoader.ts'
import { readPose } from './HeuristicPolicy.ts'
import { STEP_S } from './Mimic.ts'
import { inspectAhead } from './terrain.ts'

/**
 * Speed (file units per second) a bot allows itself when it sees no further than the settled road; the usual
 * is 40 to 110. In front all the way, neural bots average 46 instead of 69, the others 43 instead of 64.
 */
const CAREFUL_SPEED = 30
/** Rear wheel height above the line (file units) from which it no longer drives the bike; the 3D view's ride line lies higher. */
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
    if (doubt <= 0 || fx < this.boldUntilX || this.speed <= CAREFUL_SPEED / doubt) return
    const level = p.getLevelLoader().gameLevel
    if (level === null) return
    const ahead = inspectAhead(level, fx, rx)
    // Off the ground the throttle only turns the bike (a wheelie still drives it); climbs, steps and gaps need the run-up.
    const airborne = AIRBORNE + (LevelLoader.isEnabledPerspective ? PERSPECTIVE_Y_OFFSET_F16 / 16384 : 0)
    if (ry - ahead.rearGroundY > airborne) return
    if (ahead.avgAheadAngle > 0.2 || ahead.maxStepRise > 0 || ahead.hasGap) return
    p.releaseThrottle()
  }
}
