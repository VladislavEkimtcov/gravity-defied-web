// Battle Royale (called Career Runner in the code): the whole career as one road, with every flag a checkpoint,
// where each new track the leader starts knocks out whoever is last (Match.updateBattle). Pure pieces shared by the
// server, its bots and the browser (LevelLoader.loadCareerRoad builds the road itself).
//
// Flags are numbered along the road: 2i is track i's start, 2i + 1 its finish. Segment k runs from flag k
// to flag k + 1, so even segments are tracks and odd ones the stretches between two tracks.
import { hslToRgb } from '../utils/rainbow.ts'

export type CareerTrack = { level: number; track: number; name: string }

/** What one rider races on right now, in physics units (F16): the segment's flags and where a respawn goes. */
export type CareerGate = { startX: number; finishX: number; spawnX: number; spawnY: number }

/** The fastest rider of one segment. */
export type SegmentBest = { seg: number; id: string; name: string; timeCs: number }

export type CareerRoad = {
  tracks: CareerTrack[]
  /** Point index of each flag. */
  flagPoints: number[]
  /** Level x of each flag. */
  flagX: number[]
  /** One gate per segment. */
  gates: CareerGate[]
  /** Which flag, if any, stands on a point. */
  flagAt: Map<number, 'start' | 'finish'>
  /** Hue of the road segment starting at each point. */
  hues: number[]
}

/** Longest road: the physics overflows at 131072 file units, and no round gets anywhere near this. */
export const CAREER_MAX_FILE_X = 100000
export const CAREER_MAX_TRACKS = 400
export const CAREER_MAX_SEGMENTS = CAREER_MAX_TRACKS * 2
/**
 * Slope limits between tracks. Some tracks have walls behind the finish or the start that were never meant
 * to be ridden over; here they would stop everyone for good, so the ground there is flattened to these.
 */
export const CAREER_LINK_MAX_UP = 0.5
export const CAREER_LINK_MAX_DOWN = 1
/** Rolling this far behind the respawn point (physics units; 60 file units) puts the rider back on it. */
export const CAREER_BACK_LIMIT_F16 = 60 << 14

export function isLinkSegment(seg: number): boolean {
  return (seg & 1) === 1
}

/** Rolled back past the last checkpoint, where nobody may go. */
export function isBehindGate(gate: CareerGate, xF16: number): boolean {
  return xF16 < gate.spawnX - CAREER_BACK_LIMIT_F16
}

/** The road's track i when it starts at (level, track): career order, wrapping from Pro back to Easy. */
export function careerTrackAt(level: number, track: number, i: number, counts: readonly number[]): { level: number; track: number } {
  let index = track + i
  for (let l = 0; l < level; l++) index += counts[l]
  index %= counts.reduce((a, b) => a + b, 0)
  let l = 0
  while (index >= counts[l]) index -= counts[l++]
  return { level: l, track: index }
}

/** "Intro" on a track, "Intro -> Shorty" between two. */
export function careerSegmentName(seg: number, nameOf: (i: number) => string): string {
  const i = seg >> 1
  return isLinkSegment(seg) ? `${nameOf(i)} -> ${nameOf(i + 1)}` : nameOf(i)
}

/** Progress along the road: 65536 per segment, so the high part is the segment and the low part how far into it. */
export function careerProgressF16(road: CareerRoad, levelX: number): number {
  const xs = road.flagX
  if (levelX <= xs[0]) return 0
  const last = xs.length - 1
  if (levelX >= xs[last]) return last * 65536
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= levelX) lo = mid
    else hi = mid
  }
  return lo * 65536 + Math.floor(((levelX - xs[lo]) * 65536) / (xs[hi] - xs[lo]))
}

/** Level x of a progress value (inverse of careerProgressF16). */
export function careerProgressToLevelX(road: CareerRoad, progressF16: number): number {
  const xs = road.flagX
  const seg = Math.min(xs.length - 1, Math.max(0, Math.floor(progressF16 / 65536)))
  if (seg === xs.length - 1) return xs[seg]
  return Math.round(xs[seg] + ((xs[seg + 1] - xs[seg]) * (progressF16 - seg * 65536)) / 65536)
}

/** Where a rider got to: "Intro 63%", "Intro -> Shorty 20%". */
export function careerPlace(progressF16: number, nameOf: (i: number) => string): string {
  const seg = Math.floor(Math.max(0, progressF16) / 65536)
  return `${careerSegmentName(seg, nameOf)} ${Math.floor(((Math.max(0, progressF16) % 65536) * 100) / 65536)}%`
}

// --- colors ------------------------------------------------------------------

/** A random hue per track, the same for everyone with the same seed; neighbours always differ clearly. */
export function careerHues(count: number, seed: number): number[] {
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
export function careerRgb(hue: number, dark: boolean, far: boolean): [number, number, number] {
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
