// Rainbow Road built by the server: the pieces the server and the clients share.
// The host's track builder model (native/ane_track_builder_worker) or the Markov-style builder
// (server/bots/MarkovBuilder.ts) extends the road in chunks of
// (dx, dy) segments in track-file units; the server applies each chunk and broadcasts it, and every
// client appends it with LevelLoader.appendRainbowDeltas, so all riders see the same road.
import type { GameLevel } from '../GameLevel.ts'

/** Segment ranges the model can emit (native/gd_track_vocab.hpp). */
export const RAINBOW_AI_DX_MIN = 1
export const RAINBOW_AI_DX_MAX = 127
export const RAINBOW_AI_DY_MIN = -128
export const RAINBOW_AI_DY_MAX = 127
/** Most segments in one chunk message. */
export const RAINBOW_AI_CHUNK_MAX = 512
/** Context the model reads: at most this many segments of the existing road seed each chunk. */
export const RAINBOW_AI_SEED_MAX = 63
/**
 * The road stops growing past this x, in file units: the physics works in F16 (file units << 14)
 * held in int32, which overflows at 131072.
 */
export const RAINBOW_AI_MAX_FILE_X = 120000

export type RainbowDelta = [number, number]

export function isRainbowDelta(d: unknown): d is RainbowDelta {
  if (!Array.isArray(d) || d.length !== 2) return false
  const [dx, dy] = d as unknown[]
  return (
    Number.isInteger(dx) &&
    Number.isInteger(dy) &&
    (dx as number) >= RAINBOW_AI_DX_MIN &&
    (dx as number) <= RAINBOW_AI_DX_MAX &&
    (dy as number) >= RAINBOW_AI_DY_MIN &&
    (dy as number) <= RAINBOW_AI_DY_MAX
  )
}

/** Every segment of the loaded road the model could have produced (long jumps left out). */
export function rainbowLevelDeltas(level: GameLevel): RainbowDelta[] {
  const out: RainbowDelta[] = []
  for (let i = 1; i < level.pointsCount; i++) {
    const a = level.pointPositions[i - 1]
    const b = level.pointPositions[i]
    const d: RainbowDelta = [(b[0] - a[0]) / 8192, (b[1] - a[1]) / 8192]
    if (isRainbowDelta(d)) out.push(d)
  }
  return out
}

/**
 * The last segments of the loaded road (oldest first, at most `max`), in file units, as the model was
 * trained on them: it stops at a segment the model could not have produced (a long jump), since the
 * training corpus splits tracks there too.
 */
export function rainbowSeedDeltas(level: GameLevel, max = RAINBOW_AI_SEED_MAX): RainbowDelta[] {
  const out: RainbowDelta[] = []
  for (let i = level.pointsCount - 1; i > 0 && out.length < max; i--) {
    const a = level.pointPositions[i - 1]
    const b = level.pointPositions[i]
    const dx = (b[0] - a[0]) / 8192
    const dy = (b[1] - a[1]) / 8192
    const d: RainbowDelta = [dx, dy]
    if (!isRainbowDelta(d)) break
    out.push(d)
  }
  return out.reverse()
}
