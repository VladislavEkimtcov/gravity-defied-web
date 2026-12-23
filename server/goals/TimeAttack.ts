import type { StandingRow } from '../../src/mp/protocol.ts'
import type { TrackRef } from '../../src/mp/road.ts'
import type { GoalRules, Round } from './Goal.ts'
import { compareRows } from './ranking.ts'

/** Fastest to the first finish flag; if nobody finishes, whoever got furthest. Rounds go through the career track by track. */
export class TimeAttack implements GoalRules {
  start(): void {}

  update(): void {}

  onSegment(): void {}

  compare(a: StandingRow, b: StandingRow): number {
    return compareRows(a, b)
  }

  nextStart(round: Round): TrackRef {
    return round.plan.stageStart(1)
  }

  newcomersOut(): boolean {
    return false
  }
}
