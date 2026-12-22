import type { Leader, StandingRow } from '../../src/mp/protocol.ts'
import { segmentAt, type TrackRef } from '../../src/mp/road.ts'
import type { GoalRules, Round } from './Goal.ts'
import { compareRows } from './ranking.ts'

/** Whoever gets furthest along the road wins, and the next round goes on from the stage they reached. */
export class Furthest implements GoalRules {
  start(): void {}

  update(round: Round, now: number): void {
    void round
    void now
  }

  compare(a: StandingRow, b: StandingRow): number {
    return compareRows(a, b)
  }

  nextStart(round: Round, leader: Leader | null): TrackRef {
    return round.plan.stageStart(leader?.kind === 'distance' ? round.plan.stageOf(segmentAt(leader.progressF16)) : 0)
  }

  newcomersOut(): boolean {
    return false
  }
}
