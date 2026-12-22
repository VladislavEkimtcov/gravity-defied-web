// Observation extraction and 9-way action table for Gravity Defied neural bots.
import { GamePhysics } from '../../src/GamePhysics.ts'
import type { Action } from './HeuristicPolicy.ts'
import { STEP_S } from './Mimic.ts'
import { getGroundYAndSlope, inspectAhead } from './terrain.ts'

export const OBS_DIM = 64
export const V2_OBS_DIM = 448 // 32x12 spatial terrain curvature patches + 64 temporal bike/suspension stack
export const V3_OBS_DIM = 456 // V2 + league one-hot, distance to finish, progress, head height and head clearance
/** V4 vision wire: track slot, 0, V3 bike vector (72), camera x/y, 6 part positions at ticks t, t-4, t-8 (see native/gd_vision.hpp). */
export const V4_OBS_DIM = 112
/** V4 wire + flavor conditioning: personality weights (speed, safe, stunt, human) and an 8-way style one-hot. */
export const V4_FLAVOR_OBS_DIM = 124
const POSE_RING = 9
const POSE_LAGS = [0, 4, 8] as const
export const ACT_DIM = 9
export const OUT_STRIDE = 10

/** The 9 discrete actions: throttle {+1, 0, -1} × lean {-1, 0, +1}. */
export const NEURAL_ACTIONS: readonly Action[] = [
  [1, -1],
  [1, 0],
  [1, 1],
  [0, -1],
  [0, 0],
  [0, 1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
]

export function actionToIndex(throttle: number, lean: number): number {
  const ti = throttle > 0 ? 0 : throttle < 0 ? 2 : 1
  const li = lean < 0 ? 0 : lean > 0 ? 2 : 1
  return ti * 3 + li
}

const LOOKAHEAD_OFFSETS = [-8, -3, 0, 3, 6, 10, 15, 21, 28, 36, 45, 58, 75, 96] as const

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x)
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

export class ObsTracker {
  step = 0
  prevPitch = NaN
  prevFx = NaN
  speed = 0
  prevThrottle = 0
  prevLean = 0
  maxProgressX = -Infinity
  lastProgressCheckX = -Infinity
  stuckSteps = 0
  private readonly temporalHist = new Float32Array(64)
  private temporalPrimed = false
  private readonly segsScratch = new Float32Array(34 * 4)
  private readonly curScratch = new Float32Array(16)
  private readonly v3Scratch = new Float32Array(V3_OBS_DIM)
  private readonly poseRing = new Float64Array(POSE_RING * 12)
  private poseCount = 0

  reset(): void {
    this.step = 0
    this.prevPitch = NaN
    this.prevFx = NaN
    this.speed = 0
    this.prevThrottle = 0
    this.prevLean = 0
    this.maxProgressX = -Infinity
    this.lastProgressCheckX = -Infinity
    this.stuckSteps = 0
    this.temporalHist.fill(0)
    this.temporalPrimed = false
    this.poseCount = 0
  }

  recordAction(throttle: number, lean: number): void {
    this.prevThrottle = throttle
    this.prevLean = lean
  }

  /** Extracts 64 bounded features from the current simulation state and updates kinematic history. */
  extract(p: GamePhysics, out: Float32Array, offset = 0): void {
    const front = p.getSimPart(1)
    const rear = p.getSimPart(2)
    const chassis = p.getSimPart(0)
    const head = p.getSimPart(5)

    const fx = front.xF16 / 16384
    const fy = front.yF16 / 16384
    const rx = rear.xF16 / 16384
    const ry = rear.yF16 / 16384
    const cx = chassis.xF16 / 16384
    const cy = chassis.yF16 / 16384
    const hx = head.xF16 / 16384
    const hy = head.yF16 / 16384

    const pitch = Math.atan2(fy - ry, fx - rx)
    const pitchVel = Number.isNaN(this.prevPitch) ? 0 : angleDiff(pitch, this.prevPitch)
    this.prevPitch = pitch

    if (!Number.isNaN(this.prevFx)) {
      this.speed += ((fx - this.prevFx) / STEP_S - this.speed) * 0.3
    }
    this.prevFx = fx

    if (this.maxProgressX === -Infinity) {
      this.maxProgressX = fx
      this.lastProgressCheckX = fx
    }
    if (fx > this.maxProgressX) this.maxProgressX = fx
    if (this.step % 260 === 0 && this.step > 0) {
      if (this.maxProgressX - this.lastProgressCheckX < 4) this.stuckSteps++
      else {
        this.stuckSteps = 0
        this.lastProgressCheckX = this.maxProgressX
      }
    }
    this.step++

    const level = p.getLevelLoader().gameLevel
    const ahead = level !== null ? inspectAhead(level, fx, rx) : null

    const frontClear = ahead ? fy - ahead.frontGroundY - 7 : 0
    const rearClear = ahead ? ry - ahead.rearGroundY - 7 : 0
    const inAir = ahead && frontClear > 5.0 && rearClear > 5.0 ? 1 : 0
    const chord = ahead ? ahead.chordAngle : 0

    out[offset + 0] = Math.sin(pitch)
    out[offset + 1] = Math.cos(pitch)
    out[offset + 2] = pitch / Math.PI
    out[offset + 3] = clamp(pitchVel * 12, -4, 4)
    out[offset + 4] = clamp(angleDiff(pitch, chord) / Math.PI, -1, 1)
    out[offset + 5] = clamp(chassis.velocityXF16 / 65536 / 40, -3, 3)
    out[offset + 6] = clamp(chassis.velocityYF16 / 65536 / 40, -3, 3)
    out[offset + 7] = clamp(front.velocityXF16 / 65536 / 40, -3, 3)
    out[offset + 8] = clamp(front.velocityYF16 / 65536 / 40, -3, 3)
    out[offset + 9] = clamp(rear.velocityXF16 / 65536 / 40, -3, 3)
    out[offset + 10] = clamp(rear.velocityYF16 / 65536 / 40, -3, 3)
    out[offset + 11] = clamp(this.speed / 40, -3, 3)
    out[offset + 12] = clamp(front.angularVelocityF16 / 65536 / 12, -4, 4)
    out[offset + 13] = clamp(rear.angularVelocityF16 / 65536 / 12, -4, 4)
    out[offset + 14] = clamp((hx - cx) / 10, -3, 3)
    out[offset + 15] = clamp((hy - cy) / 10, -3, 3)
    out[offset + 16] = clamp((fy - cy) / 10, -3, 3)
    out[offset + 17] = clamp((ry - cy) / 10, -3, 3)
    out[offset + 18] = clamp(frontClear / 20, -2, 4)
    out[offset + 19] = clamp(rearClear / 20, -2, 4)
    out[offset + 20] = inAir
    out[offset + 21] = ahead ? Math.atan(ahead.frontSlope) / (Math.PI / 2) : 0
    out[offset + 22] = ahead ? Math.atan(ahead.rearSlope) / (Math.PI / 2) : 0
    out[offset + 23] = chord / (Math.PI / 2)
    out[offset + 24] = ahead ? ahead.avgAheadAngle / (Math.PI / 2) : 0
    out[offset + 25] = ahead ? clamp(ahead.maxStepRise / 30, 0, 3) : 0
    out[offset + 26] = ahead ? clamp(ahead.distToStep / 65, 0, 1.5) : 1.5
    out[offset + 27] = ahead && ahead.hasGap ? 1 : 0
    out[offset + 28] = ahead ? clamp(ahead.gapDrop / 30, -3, 0) : 0
    out[offset + 29] = ahead ? clamp(ahead.distToGap / 65, 0, 1.5) : 1.5
    out[offset + 30] = this.prevThrottle
    out[offset + 31] = this.prevLean
    const league = GamePhysics.curentMotoLeague
    out[offset + 32] = league === 0 ? 1 : 0
    out[offset + 33] = league === 1 ? 1 : 0
    out[offset + 34] = league === 2 ? 1 : 0
    out[offset + 35] = league === 3 ? 1 : 0

    for (let i = 0; i < LOOKAHEAD_OFFSETS.length; i++) {
      if (level !== null) {
        const g = getGroundYAndSlope(level, fx + LOOKAHEAD_OFFSETS[i])
        out[offset + 36 + i * 2] = clamp((g.y - fy) / 25, -4, 4)
        out[offset + 36 + i * 2 + 1] = Math.atan(g.slope) / (Math.PI / 2)
      } else {
        out[offset + 36 + i * 2] = 0
        out[offset + 36 + i * 2 + 1] = 0
      }
    }
  }

  /** Extracts 448 floats (32x12 K=3 terrain curvature patches + 4x16 temporal bike/suspension stack) matching ANE2 C++ layout. */
  extractConvTemporal(p: GamePhysics, out: Float32Array, offset = 0): void {
    const front = p.getSimPart(1)
    const rear = p.getSimPart(2)
    const chassis = p.getSimPart(0)
    const head = p.getSimPart(5)

    const fx = front.xF16 / 16384
    const fy = front.yF16 / 16384
    const rx = rear.xF16 / 16384
    const ry = rear.yF16 / 16384
    const cx = chassis.xF16 / 16384
    const cy = chassis.yF16 / 16384
    const hx = head.xF16 / 16384

    const pitch = Math.atan2(fy - ry, fx - rx)
    const pitchVel = Number.isNaN(this.prevPitch) ? 0 : angleDiff(pitch, this.prevPitch)
    this.prevPitch = pitch
    if (!Number.isNaN(this.prevFx)) {
      this.speed += ((fx - this.prevFx) / STEP_S - this.speed) * 0.3
    }
    this.prevFx = fx

    if (this.maxProgressX === -Infinity) {
      this.maxProgressX = fx
      this.lastProgressCheckX = fx
    }
    if (fx > this.maxProgressX) this.maxProgressX = fx
    if (this.step % 260 === 0 && this.step > 0) {
      if (this.maxProgressX - this.lastProgressCheckX < 4) this.stuckSteps++
      else {
        this.stuckSteps = 0
        this.lastProgressCheckX = this.maxProgressX
      }
    }
    this.step++

    const level = p.getLevelLoader().gameLevel
    const fg = level !== null ? getGroundYAndSlope(level, fx) : { y: fy - 7, slope: 0 }
    const rg = level !== null ? getGroundYAndSlope(level, rx) : { y: ry - 7, slope: 0 }
    const fc = fy - fg.y - 7
    const rc = ry - rg.y - 7
    const fSusp = Math.hypot(fx - cx, fy - cy)
    const rSusp = Math.hypot(rx - cx, ry - cy)

    const cur = this.curScratch
    cur[0] = Math.sin(pitch)
    cur[1] = Math.cos(pitch)
    cur[2] = clamp(pitchVel * 12, -4, 4)
    cur[3] = clamp(chassis.velocityXF16 / 65536 / 40, -3, 3)
    cur[4] = clamp(chassis.velocityYF16 / 65536 / 40, -3, 3)
    cur[5] = clamp(this.speed / 40, -3, 3)
    cur[6] = clamp(front.angularVelocityF16 / 65536 / 12, -4, 4)
    cur[7] = clamp(rear.angularVelocityF16 / 65536 / 12, -4, 4)
    cur[8] = clamp((fSusp - 14) / 8, -2, 2)
    cur[9] = clamp((rSusp - 14) / 8, -2, 2)
    cur[10] = clamp(fc / 20, -2, 4)
    cur[11] = clamp(rc / 20, -2, 4)
    cur[12] = fc > 5 && rc > 5 ? 1 : 0
    cur[13] = clamp((hx - cx) / 10, -3, 3)
    cur[14] = this.prevThrottle
    cur[15] = this.prevLean

    if (!this.temporalPrimed) {
      for (let f = 0; f < 4; f++) this.temporalHist.set(cur, f * 16)
      this.temporalPrimed = true
    } else {
      this.temporalHist.copyWithin(0, 16)
      this.temporalHist.set(cur, 48)
    }

    const segs = this.segsScratch
    let prevAng = Math.atan(fg.slope)
    const stepDx = 128 / 32
    for (let s = 0; s < 34; s++) {
      const dx = -6 + s * stepDx
      const g = level !== null ? getGroundYAndSlope(level, fx + dx) : { y: fy, slope: 0 }
      const ang = Math.atan(g.slope)
      const curv = Math.atan2(Math.sin(ang - prevAng), Math.cos(ang - prevAng))
      prevAng = ang
      segs[s * 4 + 0] = clamp(dx / 60, -1, 2.5)
      segs[s * 4 + 1] = clamp((g.y - fy) / 25, -4, 4)
      segs[s * 4 + 2] = clamp(ang / (Math.PI * 0.5), -1, 1)
      segs[s * 4 + 3] = clamp(curv * 2.5, -2, 2)
    }
    for (let w = 0; w < 32; w++) {
      const dstOff = offset + w * 12
      for (let k = 0; k < 3; k++) {
        for (let c = 0; c < 4; c++) {
          out[dstOff + k * 4 + c] = segs[(w + k) * 4 + c]
        }
      }
    }
    out.set(this.temporalHist, offset + 384)
  }

  /** Extracts the 456-float V3 observation: V2 layout plus 8 context features, matching BikeSim::extract_v3_f16. */
  extractV3(p: GamePhysics, out: Float32Array, offset = 0): void {
    this.extractConvTemporal(p, out, offset)
    const front = p.getSimPart(1)
    const rear = p.getSimPart(2)
    const chassis = p.getSimPart(0)
    const head = p.getSimPart(5)
    const fx = front.xF16 / 16384
    const rx = rear.xF16 / 16384
    const cy = chassis.yF16 / 16384
    const hx = head.xF16 / 16384
    const hy = head.yF16 / 16384
    const o = offset + 448
    const league = GamePhysics.curentMotoLeague
    for (let l = 0; l < 4; l++) out[o + l] = league === l ? 1 : 0
    const level = p.getLevelLoader().gameLevel
    if (level === null) {
      out.fill(0, o + 4, o + 8)
      return
    }
    const gate = p.getGate()
    const x0 = gate !== null ? gate.startX / 16384 : level.pointPositions[level.startFlagPoint][0] / 8192
    const x1 = gate !== null ? gate.finishX / 16384 : level.pointPositions[level.finishFlagPoint][0] / 8192
    const lead = fx > rx ? fx : rx
    out[o + 4] = clamp((x1 - fx) / 128, 0, 1.5)
    out[o + 5] = clamp((lead - x0) / Math.max(1, x1 - x0), 0, 1)
    out[o + 6] = clamp((hy - cy) / 10, -3, 3)
    out[o + 7] = clamp((hy - getGroundYAndSlope(level, hx).y) / 20, -2, 4)
  }

  /**
   * Extracts the 112-float V4 vision wire, matching BikeSim::extract_wire: the ANE worker draws the
   * bot's image from it. out[offset] (the track slot) is left 0 for the caller to fill.
   */
  extractV4(p: GamePhysics, out: Float32Array, offset = 0): void {
    const v3 = this.v3Scratch
    this.extractV3(p, v3, 0)
    out[offset] = 0
    out[offset + 1] = 0
    for (let i = 0; i < 72; i++) out[offset + 2 + i] = v3[384 + i]
    const ring = this.poseRing
    const cur = (this.poseCount % POSE_RING) * 12
    for (let i = 0; i < 6; i++) {
      const part = p.getSimPart(i)
      ring[cur + i * 2] = part.xF16 / 16384
      ring[cur + i * 2 + 1] = part.yF16 / 16384
    }
    const camX = ring[cur]
    const camY = ring[cur + 1]
    out[offset + 74] = camX
    out[offset + 75] = camY
    for (let f = 0; f < POSE_LAGS.length; f++) {
      const idx = this.poseCount - POSE_LAGS[f]
      const src = ((idx < 0 ? 0 : idx) % POSE_RING) * 12
      for (let i = 0; i < 12; i += 2) {
        out[offset + 76 + f * 12 + i] = ring[src + i] - camX
        out[offset + 76 + f * 12 + i + 1] = ring[src + i + 1] - camY
      }
    }
    this.poseCount++
  }
}
