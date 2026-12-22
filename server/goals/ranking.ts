import type { StandingRow } from '../../src/mp/protocol.ts'

/** §1.5: finishers by time then earlier; others by progress desc then earlier; ties by name. */
export function compareRows(a: StandingRow, b: StandingRow): number {
  if (a.bestTimeCs !== null || b.bestTimeCs !== null) {
    if (a.bestTimeCs === null) return 1
    if (b.bestTimeCs === null) return -1
    if (a.bestTimeCs !== b.bestTimeCs) return a.bestTimeCs - b.bestTimeCs
    return a.achievedAt - b.achievedAt
  }
  if (a.bestProgressF16 !== b.bestProgressF16) return b.bestProgressF16 - a.bestProgressF16
  if (a.bestProgressF16 > 0 && a.achievedAt !== b.achievedAt) return a.achievedAt - b.achievedAt
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}
