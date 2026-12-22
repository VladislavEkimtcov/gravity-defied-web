// Track geometry queries for the heuristic bots, ported from scripts/verify_career.mjs.
// World units: level pointPositions / 8192 == physics xF16 / 16384.
import type { GameLevel } from '../../src/GameLevel.ts'
import { LevelLoader } from '../../src/LevelLoader.ts'
import { PERSPECTIVE_Y_OFFSET_F16 } from '../../src/mp/protocol.ts'

export type GroundInfo = { y: number; slope: number; idx: number }

export type AheadInfo = {
  frontGroundY: number
  rearGroundY: number
  frontSlope: number
  rearSlope: number
  chordAngle: number
  avgAheadAngle: number
  maxStepRise: number
  distToStep: number
  hasGap: boolean
  gapDrop: number
  distToGap: number
}

/**
 * How far above the level's line (world units) bikes really ride: the 3D view's road surface lies higher than
 * the line. Subtract it from wheel heights. Neural bots learned without it, so obs.ts must not use it.
 */
export function rideLineLift(): number {
  return LevelLoader.isEnabledPerspective ? PERSPECTIVE_Y_OFFSET_F16 / 16384 : 0
}

export function getGroundYAndSlope(level: GameLevel, worldX: number): GroundInfo {
  const pts = level.pointPositions
  const n = level.pointsCount
  const target = worldX * 8192
  if (n < 2) return { y: 0, slope: 0, idx: 0 }
  if (target <= pts[0][0]) {
    const dx = (pts[1][0] - pts[0][0]) / 8192
    const dy = (pts[1][1] - pts[0][1]) / 8192
    return { y: pts[0][1] / 8192, slope: dy / Math.max(1e-6, dx), idx: 0 }
  }
  // Binary search for the segment (the original scanned linearly; same result).
  let lo = 0
  let hi = n - 1
  if (target > pts[hi][0]) {
    const dx = Math.max(1e-6, (pts[n - 1][0] - pts[n - 2][0]) / 8192)
    const dy = (pts[n - 1][1] - pts[n - 2][1]) / 8192
    return { y: pts[n - 1][1] / 8192, slope: dy / dx, idx: n - 2 }
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (pts[mid][0] < target) lo = mid
    else hi = mid
  }
  const x0 = pts[lo][0] / 8192
  const y0 = pts[lo][1] / 8192
  const x1 = pts[hi][0] / 8192
  const y1 = pts[hi][1] / 8192
  const t = (worldX - x0) / Math.max(1e-6, x1 - x0)
  return { y: y0 + t * (y1 - y0), slope: (y1 - y0) / Math.max(1e-6, x1 - x0), idx: lo }
}

export function inspectAhead(level: GameLevel, frontX: number, rearX: number): AheadInfo {
  const pts = level.pointPositions
  const n = level.pointsCount
  const frontInfo = getGroundYAndSlope(level, frontX)
  const rearInfo = getGroundYAndSlope(level, rearX)

  let maxStepRise = 0
  let distToStep = 999
  let hasGap = false
  let gapDrop = 0
  let distToGap = 999
  let lookSlopeSum = 0
  let lookSamples = 0

  for (let d = 5; d <= 55; d += 5) {
    lookSlopeSum += Math.atan(getGroundYAndSlope(level, frontX + d).slope)
    lookSamples++
  }

  for (let i = Math.max(0, frontInfo.idx - 1); i < n - 1; i++) {
    const x0 = pts[i][0] / 8192
    const y0 = pts[i][1] / 8192
    const x1 = pts[i + 1][0] / 8192
    const y1 = pts[i + 1][1] / 8192
    if (x0 > frontX + 65) break
    const dx = Math.max(1, x1 - x0)
    const dy = y1 - y0
    const slope = dy / dx
    if (slope > 0.7 && dy > 10 && x1 > frontX - 2) {
      const dist = Math.max(0, x0 - frontX)
      if (dy > maxStepRise) {
        maxStepRise = dy
        distToStep = dist
      }
    }
    if (slope < -1.0 && dy < -20 && x1 > frontX - 5) {
      hasGap = true
      gapDrop = Math.min(gapDrop, dy)
      distToGap = Math.min(distToGap, Math.max(0, x0 - frontX))
    }
  }

  const chordSlope = (frontInfo.y - rearInfo.y) / Math.max(1, frontX - rearX)
  return {
    frontGroundY: frontInfo.y,
    rearGroundY: rearInfo.y,
    frontSlope: frontInfo.slope,
    rearSlope: rearInfo.slope,
    chordAngle: Math.atan(chordSlope),
    avgAheadAngle: lookSamples > 0 ? lookSlopeSum / lookSamples : 0,
    maxStepRise,
    distToStep,
    hasGap,
    gapDrop,
    distToGap,
  }
}
