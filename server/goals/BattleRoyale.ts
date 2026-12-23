import type { StandingRow } from '../../src/mp/protocol.ts'
import { segmentAt } from '../../src/mp/road.ts'
import type { PlayerRecord } from '../Match.ts'
import { Furthest } from './Furthest.ts'
import type { Round } from './Goal.ts'

/** How long a rider whose connection dropped still counts as standing (a page reload fits). */
export const BATTLE_DROP_MS = 5000
/** Chat author of the announcements. */
export const BATTLE_AUTHOR = 'Battle Royale'

/**
 * Furthest, with knockouts: when the lead reaches a new stage of the road, the last rider standing is out;
 * whoever passes the leader, or beats the leader's time on a segment, comes back from the afterlife; and when
 * one rider is left, the round is over.
 */
export class BattleRoyale extends Furthest {
  /** The furthest stage a leader has reached; each new one knocks somebody out. */
  private stage = 0
  /** Somebody has been knocked out this round, so it ends when one rider is left. */
  private on = false

  override start(): void {
    this.stage = 0
    this.on = false
  }

  override update(round: Round, now: number): void {
    const present = round.riders().filter((p) => isPresent(p, now))
    const standing = present.filter((p) => !p.out).sort(compareProgress)
    const back = present.filter((p) => p.out).sort(compareProgress)[0]
    if (back !== undefined && standing.length > 0 && back.bestProgressF16 > standing[0].bestProgressF16) {
      round.announce(back, BATTLE_AUTHOR, `${back.name} passed ${standing[0].name} and is back from the afterlife!`, now)
      round.setOut(back, false, now)
      standing.unshift(back)
    }
    const stage = standing.length > 0 ? round.plan.stageOf(segmentAt(standing[0].bestProgressF16)) : 0
    if (stage > this.stage) {
      this.stage = stage
      if (standing.length > 1) {
        const last = standing.pop()!
        this.on = true
        round.setOut(last, true, now)
        round.announce(last, BATTLE_AUTHOR, `${last.name} is out!${standing.length > 1 ? ` ${standing.length} left standing` : ''}`, now)
      }
    }
    if (!this.on) return
    // Leaving or watching is no way to sit out the knockouts.
    for (const p of round.riders()) if (!p.out && !isPresent(p, now)) round.setOut(p, true, p.bestProgressF16 > 0 ? now : null)
    if (standing.length > 1) return
    if (standing.length === 1) round.announce(standing[0], BATTLE_AUTHOR, `${standing[0].name} is the last one standing!`, now)
    round.end(now)
  }

  override onSegment(round: Round, p: PlayerRecord, seg: number, timeCs: number, now: number): void {
    if (!p.out) return
    const leader = round.riders().filter((r) => !r.out && isPresent(r, now)).sort(compareProgress)[0]
    const toBeat = leader?.segmentTimes.get(seg)
    if (toBeat === undefined || timeCs >= toBeat) return
    round.announce(p, BATTLE_AUTHOR, `${p.name} beat ${leader.name}'s time on ${round.plan.segmentName(seg)} and is back from the afterlife!`, now)
    round.setOut(p, false, now)
  }

  /** Nobody in the afterlife leads or wins. */
  override compare(a: StandingRow, b: StandingRow): number {
    return Number(a.out ?? false) - Number(b.out ?? false) || super.compare(a, b)
  }

  /** Joining a battle under way starts in the afterlife, or latecomers would be knocked out in place of others. */
  override newcomersOut(): boolean {
    return this.on
  }
}

/** Here and riding (or gone only a moment ago). */
function isPresent(p: PlayerRecord, now: number): boolean {
  return !p.spectating && (p.connected || now - p.disconnectedAt < BATTLE_DROP_MS)
}

/** Furthest first; of two at the same place, the one who got there first. */
function compareProgress(a: PlayerRecord, b: PlayerRecord): number {
  return b.bestProgressF16 - a.bestProgressF16 || a.bestProgressAt - b.bestProgressAt
}
