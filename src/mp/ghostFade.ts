// How visible other riders are: bots give way to the bike you are riding.

/** Opacity of other riders. */
export const GHOST_ALPHA = 0.5
/** Opacity of a bot right next to your bike: barely a trace. */
export const NEAR_BOT_ALPHA = 0.05
/** Distances between bike centres in logical px (a bike is about 36 long): fully faded up to the first, not at all from the second. */
const FADE_NEAR_PX = 60
const FADE_FAR_PX = 140
/** Milliseconds for bots to give way when you start riding, and to come back when you crash. */
const FADE_MS = 250

/** Opacity of a bot `distPx` away from your bike; `strength` runs from 0 (you aren't riding) to 1 (you are). */
export function botAlpha(distPx: number, strength: number): number {
  const t = Math.min(1, Math.max(0, (distPx - FADE_NEAR_PX) / (FADE_FAR_PX - FADE_NEAR_PX)))
  const near = 1 - t * t * (3 - 2 * t)
  return GHOST_ALPHA - (GHOST_ALPHA - NEAR_BOT_ALPHA) * near * strength
}

/** Moves the fade's strength towards 1 while you are riding and towards 0 while you aren't. */
export function stepFade(strength: number, riding: boolean, dtMs: number): number {
  const step = Math.max(0, dtMs) / FADE_MS
  return riding ? Math.min(1, strength + step) : Math.max(0, strength - step)
}
