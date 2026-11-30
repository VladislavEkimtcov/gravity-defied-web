/**
 * Incremental window of track points that collision detection scans. Formerly static
 * fields on LevelLoader; one cursor per physics instance lets several simulations
 * (bots, planner rollouts) share one level without corrupting each other.
 */
export class CollisionCursor {
  startIndex = 0
  endIndex = 0
  startX = 0
  endX = 0
  readonly updatesShadow: boolean

  constructor(updatesShadow: boolean) {
    this.updatesShadow = updatesShadow
  }

  reset(): void {
    this.startIndex = 0
    this.endIndex = 0
    this.startX = 0
    this.endX = 0
  }

  copyFrom(o: CollisionCursor): void {
    this.startIndex = o.startIndex
    this.endIndex = o.endIndex
    this.startX = o.startX
    this.endX = o.endX
  }
}
