// The rules of a game: who is ahead, who is out, when a round ends early and where the next one starts.
// Match runs the clock, takes the riders' reports and asks its goal. A goal sees riders and the road's plan
// (segments, stages and names), never who built the road or what it looks like.
import type { Goal } from '../../src/mp/modes.ts'
import type { Leader, StandingRow } from '../../src/mp/protocol.ts'
import type { RoadPlan, TrackRef } from '../../src/mp/road.ts'
import type { PlayerRecord } from '../Match.ts'
import { BattleRoyale } from './BattleRoyale.ts'
import { Furthest } from './Furthest.ts'
import { TimeAttack } from './TimeAttack.ts'

/** The round being ridden, and what a goal can do to it. */
export interface Round {
  readonly plan: RoadPlan
  riders(): PlayerRecord[]
  /** Sends a rider to the afterlife at `now` (null: they never rode, so it is no elimination), or brings them back. */
  setOut(p: PlayerRecord, out: boolean, now: number | null): void
  /** Says something about a rider in chat, under the name `author`. */
  announce(p: PlayerRecord, author: string, text: string, now: number): void
  /** Ends the round before its time. */
  end(now: number): void
}

export interface GoalRules {
  /** A new round begins. */
  start(): void
  /** Called every tick while racing. */
  update(round: Round, now: number): void
  /** A rider completed a segment of the road, while racing. */
  onSegment(round: Round, p: PlayerRecord, seg: number, timeCs: number, now: number): void
  /** Sort order of the standings; whoever comes first leads. */
  compare(a: StandingRow, b: StandingRow): number
  /** Where the next round starts, settled when this one's results go out. */
  nextStart(round: Round, leader: Leader | null): TrackRef
  /** Whether somebody who joins now starts in the afterlife. */
  newcomersOut(): boolean
}

export function createGoal(goal: Goal): GoalRules {
  switch (goal) {
    case 'time-attack':
      return new TimeAttack()
    case 'furthest':
      return new Furthest()
    case 'battle-royale':
      return new BattleRoyale()
  }
}
