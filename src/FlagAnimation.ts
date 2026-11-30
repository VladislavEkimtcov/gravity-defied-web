import { MathF16 } from './MathF16.ts'

/**
 * Shared flag-waving animation clock. Lives outside GameCanvas so the physics can
 * advance it headlessly (only the primary physics instance does, see GamePhysics roles).
 */
export const FlagAnimation = {
  time: 0,
  phase: 0,
  advance(): void {
    FlagAnimation.phase += 655
    const sinVal = MathF16.sinF16(FlagAnimation.phase)
    const var0 = 32768 + ((sinVal < 0 ? -sinVal : sinVal) >> 1)
    FlagAnimation.time += (6553 * var0) >> 16
  },
}
