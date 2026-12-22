// Road built by the server: the pieces the server and the clients share.
// The host's track builder model (native/ane_track_builder_worker) or the Markov-style builder
// (server/bots/MarkovBuilder.ts) extends the road in chunks of
// (dx, dy) segments in track-file units; the server applies each chunk and broadcasts it, and every
// client appends it with LevelLoader.appendRoad, so all riders see the same road.
import type { GameLevel } from '../GameLevel.ts'

/** Segment ranges the model can emit (native/gd_track_vocab.hpp). */
export const ROAD_DX_MIN = 1
export const ROAD_DX_MAX = 127
export const ROAD_DY_MIN = -128
export const ROAD_DY_MAX = 127
/** Most segments in one chunk message. */
export const ROAD_CHUNK_MAX = 512
/** Context the model reads: at most this many segments of the existing road seed each chunk. */
export const ROAD_SEED_MAX = 63
/**
 * The road stops growing past this x, in file units: the physics works in F16 (file units << 14)
 * held in int32, which overflows at 131072.
 */
export const ROAD_MAX_FILE_X = 120000

export type RoadDelta = [number, number]

export function isRoadDelta(d: unknown): d is RoadDelta {
  if (!Array.isArray(d) || d.length !== 2) return false
  const [dx, dy] = d as unknown[]
  return (
    Number.isInteger(dx) &&
    Number.isInteger(dy) &&
    (dx as number) >= ROAD_DX_MIN &&
    (dx as number) <= ROAD_DX_MAX &&
    (dy as number) >= ROAD_DY_MIN &&
    (dy as number) <= ROAD_DY_MAX
  )
}

/** Every segment of the loaded road the model could have produced (long jumps left out). */
export function levelDeltas(level: GameLevel): RoadDelta[] {
  const out: RoadDelta[] = []
  for (let i = 1; i < level.pointsCount; i++) {
    const a = level.pointPositions[i - 1]
    const b = level.pointPositions[i]
    const d: RoadDelta = [(b[0] - a[0]) / 8192, (b[1] - a[1]) / 8192]
    if (isRoadDelta(d)) out.push(d)
  }
  return out
}

/**
 * The last segments of the loaded road (oldest first, at most `max`), in file units, as the model was
 * trained on them: it stops at a segment the model could not have produced (a long jump), since the
 * training corpus splits tracks there too.
 */
export function seedDeltasOf(level: GameLevel, max = ROAD_SEED_MAX): RoadDelta[] {
  const out: RoadDelta[] = []
  for (let i = level.pointsCount - 1; i > 0 && out.length < max; i--) {
    const a = level.pointPositions[i - 1]
    const b = level.pointPositions[i]
    const dx = (b[0] - a[0]) / 8192
    const dy = (b[1] - a[1]) / 8192
    const d: RoadDelta = [dx, dy]
    if (!isRoadDelta(d)) break
    out.push(d)
  }
  return out.reverse()
}
