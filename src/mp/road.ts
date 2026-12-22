// The road of a round: its checkpoints, and the segments between them. Shared by the server, its bots and the browser.
//
// This is all a goal (server/goals) gets to know about what is ridden, and it says nothing about who is winning.
// Checkpoints are numbered along the road, and segment k runs from checkpoint k to checkpoint k + 1. A rider's
// progress counts 65536 per segment. On a road of joined tracks (LevelLoader.loadJoinedTracks) every flag is a
// checkpoint: 2i is track i's start and 2i + 1 its finish, so even segments are tracks and odd ones the
// stretches between two tracks.
import { hslToRgb } from '../utils/rainbow.ts'

/** A track of the pack. */
export type TrackRef = { level: number; track: number }
export type RoadTrack = TrackRef & { name: string }

export type Checkpoint = {
  /** The level point it stands on, and that point's level x. */
  point: number
  x: number
  flag: 'start' | 'finish'
  /** Where riders are put down right before it (level units). */
  spawnX: number
  spawnY: number
}

/** What one rider races on right now, in physics units (F16): the segment's flags and where a respawn goes. */
export type RoadGate = { startX: number; finishX: number; spawnX: number; spawnY: number }

/** The fastest rider of one segment. */
export type SegmentBest = { seg: number; id: string; name: string; timeCs: number }

/** A road as laid out in the loaded level. */
export type Road = {
  tracks: RoadTrack[]
  checkpoints: Checkpoint[]
  /** One gate per segment. */
  gates: RoadGate[]
  /** Which flag, if any, stands on a point. */
  flagAt: Map<number, 'start' | 'finish'>
  /** Hue of the road segment starting at each point. */
  hues: number[]
}

/** A road by its segments, without the ground: enough to rank riders, name places and pick the next round's start. */
export interface RoadPlan {
  /** Segments come in stages: the first segment of a new stage is where the lead has reached something new. */
  stageOf(seg: number): number
  /** "Intro" on a track, "Intro -> Shorty" between two. */
  segmentName(seg: number): string
  /** The track ridden from flag to flag on this segment, or null on a stretch between two. */
  trackOf(seg: number): RoadTrack | null
  /** The track a round starts on to begin at this stage. */
  stageStart(stage: number): RoadTrack
}

/** The pack's tracks from `from` on, each one a stage together with the stretch that leads on from it. */
export function joinedTracksPlan(from: TrackRef, trackNames: readonly (readonly string[])[]): RoadPlan {
  const counts = trackNames.map((names) => names.length)
  const trackAt = (i: number): RoadTrack => {
    const at = roadTrackAt(from.level, from.track, i, counts)
    return { ...at, name: trackNames[at.level][at.track] }
  }
  return {
    stageOf: (seg) => seg >> 1,
    segmentName: (seg) => (isLinkSegment(seg) ? `${trackAt(seg >> 1).name} -> ${trackAt((seg >> 1) + 1).name}` : trackAt(seg >> 1).name),
    trackOf: (seg) => (isLinkSegment(seg) ? null : trackAt(seg >> 1)),
    stageStart: trackAt,
  }
}

/** The gates between checkpoints. */
export function gatesOf(checkpoints: readonly Checkpoint[]): RoadGate[] {
  return checkpoints.slice(1).map((next, k) => {
    const c = checkpoints[k]
    return { startX: c.x << 1, finishX: next.x << 1, spawnX: c.spawnX << 1, spawnY: c.spawnY << 1 }
  })
}

/** The segment a progress value is on. */
export function segmentAt(progressF16: number): number {
  return Math.floor(Math.max(0, progressF16) / 65536)
}

/** Longest road: the physics overflows at 131072 file units, and no round gets anywhere near this. */
export const JOINED_MAX_FILE_X = 100000
export const JOINED_MAX_TRACKS = 400
export const MAX_SEGMENTS = JOINED_MAX_TRACKS * 2
/**
 * Slope limits between tracks. Some tracks have walls behind the finish or the start that were never meant
 * to be ridden over; here they would stop everyone for good, so the ground there is flattened to these.
 */
export const LINK_MAX_UP = 0.5
export const LINK_MAX_DOWN = 1
/** Rolling this far behind the respawn point (physics units; 60 file units) puts the rider back on it. */
export const BACK_LIMIT_F16 = 60 << 14

/** Between two joined tracks. */
export function isLinkSegment(seg: number): boolean {
  return (seg & 1) === 1
}

/** Rolled back past the last checkpoint, where nobody may go. */
export function isBehindGate(gate: RoadGate, xF16: number): boolean {
  return xF16 < gate.spawnX - BACK_LIMIT_F16
}

/** The road's track i when it starts at (level, track): career order, wrapping from Pro back to Easy. */
export function roadTrackAt(level: number, track: number, i: number, counts: readonly number[]): TrackRef {
  let index = track + i
  for (let l = 0; l < level; l++) index += counts[l]
  index %= counts.reduce((a, b) => a + b, 0)
  let l = 0
  while (index >= counts[l]) index -= counts[l++]
  return { level: l, track: index }
}

/** Progress along the road: 65536 per segment, so the high part is the segment and the low part how far into it. */
export function roadProgressF16(road: Road, levelX: number): number {
  const cs = road.checkpoints
  if (levelX <= cs[0].x) return 0
  const last = cs.length - 1
  if (levelX >= cs[last].x) return last * 65536
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cs[mid].x <= levelX) lo = mid
    else hi = mid
  }
  return lo * 65536 + Math.floor(((levelX - cs[lo].x) * 65536) / (cs[hi].x - cs[lo].x))
}

/** Level x of a progress value (inverse of roadProgressF16). */
export function roadProgressToLevelX(road: Road, progressF16: number): number {
  const cs = road.checkpoints
  const seg = Math.min(cs.length - 1, Math.max(0, Math.floor(progressF16 / 65536)))
  if (seg === cs.length - 1) return cs[seg].x
  return Math.round(cs[seg].x + ((cs[seg + 1].x - cs[seg].x) * (progressF16 - seg * 65536)) / 65536)
}

/** Where a rider got to: "Intro 63%", "Intro -> Shorty 20%". */
export function roadPlace(plan: RoadPlan, progressF16: number): string {
  return `${plan.segmentName(segmentAt(progressF16))} ${Math.floor(((Math.max(0, progressF16) % 65536) * 100) / 65536)}%`
}

// --- colors ------------------------------------------------------------------

/** A random hue per track, the same for everyone with the same seed; neighbours always differ clearly. */
export function trackHues(count: number, seed: number): number[] {
  let a = Math.trunc(seed) >>> 0
  const rand = (): number => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const hues: number[] = []
  let hue = rand() * 360
  for (let i = 0; i < count; i++) {
    hues.push(hue)
    hue = (hue + 60 + rand() * 240) % 360
  }
  return hues
}

/** From hue a to hue b the short way round. */
export function blendHue(a: number, b: number, t: number): number {
  const d = ((b - a + 540) % 360) - 180
  return (a + d * Math.max(0, Math.min(1, t)) + 360) % 360
}

/** Relative luminance (WCAG) of an sRGB color. */
export function luminance([r, g, b]: readonly [number, number, number]): number {
  const lin = (v: number): number => (v <= 10.31475 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

const colorCache = new Map<number, [number, number, number]>()

/**
 * The road's color for a hue. Hues differ a lot in brightness (yellow disappears on white, blue on black),
 * so each one is darkened or lightened until it stands out from the background; the far edge of the road
 * a little less than the near one.
 */
export function trackRgb(hue: number, dark: boolean, far: boolean): [number, number, number] {
  const h = Math.round(hue) % 360
  const key = h * 4 + (dark ? 2 : 0) + (far ? 1 : 0)
  let rgb = colorCache.get(key)
  if (rgb === undefined) {
    // Contrast of at least 3:1 (near) against white, or 6:1 / 4:1 against the dark theme's near-black.
    const ok = (c: [number, number, number]): boolean => (dark ? (luminance(c) + 0.05) / 0.058 >= (far ? 4 : 6) : 1.05 / (luminance(c) + 0.05) >= (far ? 2.5 : 3))
    let light = dark ? 0.45 : 0.55
    rgb = hslToRgb(h, 0.9, light)
    while (!ok(rgb) && light > 0.1 && light < 0.95) {
      light += dark ? 0.02 : -0.02
      rgb = hslToRgb(h, 0.9, light)
    }
    colorCache.set(key, rgb)
  }
  return rgb
}
