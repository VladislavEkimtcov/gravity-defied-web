import { abs, divideF16, multiplyF16 } from './cpp.ts'
import type { GameCanvas } from './GameCanvas.ts'
import { GamePhysics } from './GamePhysics.ts'
import { LevelLoader } from './LevelLoader.ts'
import { themeManager } from './ThemeManager.ts'
import { FileStream } from './utils/FileStream.ts'
import { careerProgressF16, careerProgressToLevelX, careerRgb, type CareerRoad } from './mp/career.ts'
import { difficultyRgb, rainbowRgb } from './utils/rainbow.ts'

/** Rainbow Road fly-in: length of road (level units, 40 file units) that flies in as one piece. */
const RAINBOW_WARP_PIECE = 40 << 13
/** Road this far (file units) ahead of the leader has settled; over the next WARP_ZONE it is still flying in. */
export const WARP_SOLID_AHEAD = 95
export const WARP_ZONE = 210

export class GameLevel {
  private minX = 0
  private maxX = 0
  private shadowStartXF16 = 0
  private shadowEndXF16 = 0
  private shadowProjectionYF16 = 0
  private shadowBlendF16 = 0

  startPosX = 0
  startPosY = 0
  finishPosX = 13107200
  startFlagPoint = 0
  finishFlagPoint = 0
  finishPosY = 0
  pointsCount = 0
  unusedLevelFlag = 0
  /** First point index appended as Rainbow Road; segments starting at or after it shimmer rainbow. -1 when none. */
  rainbowStartIndex = -1
  /** True once anyone has finished and the Rainbow Road warp-in trail begins revealing ahead of the leader. */
  rainbowRevealActive = false
  /** Furthest level-space X reached by any rider blazing the Rainbow Road trail. */
  rainbowLeaderX = 0
  /**
   * Rainbow Road built by the server: difficulty (0..100) of each appended segment, by segment index from
   * rainbowStartIndex. Such segments are drawn green to red instead of shimmering.
   */
  rainbowDifficulty: number[] = []
  /** Career Runner: this level is the whole career as one road, with a flag at every checkpoint. */
  career: CareerRoad | null = null
  pointPositions: number[][] = []

  constructor() {
    this.init()
  }

  init(): void {
    this.startPosX = 0
    this.startPosY = 0
    this.finishPosX = 13107200
    this.pointsCount = 0
    this.unusedLevelFlag = 0
    this.rainbowStartIndex = -1
    this.rainbowRevealActive = false
    this.rainbowLeaderX = 0
    this.rainbowDifficulty = []
    this.career = null
  }

  /** The road goes on past the finish flag (Rainbow Road, Career Runner), so progress does not stop at 100%. */
  isOpenEnded(): boolean {
    return this.rainbowStartIndex !== -1 || this.career !== null
  }

  /** Puts the flags that aren't placed yet on their points: the start on the second point past startPosX, the finish on the first past finishPosX. */
  locateFlags(): void {
    for (let i = 0; i < this.pointsCount; ++i) {
      const x = this.pointPositions[i][0]
      if (this.startFlagPoint === 0 && x > this.startPosX) {
        this.startFlagPoint = i + 1
      }
      if (this.finishFlagPoint === 0 && x > this.finishPosX) {
        this.finishFlagPoint = i
      }
    }
  }

  /**
   * A fault that makes this track unplayable, or null: a flag where LevelLoader.prepareLevelGeometry
   * can't use it, or a start inside the ground. Fan-made packs often put the finish past the last point
   * (the flag never triggers and the rider rides off the end), or start the rider at or under the track
   * line (the rider crashes or falls through at once). That is kept as it was in the original game; the
   * pause menu offers to fix it (see repairedFlagPositions).
   */
  flagIssue(): 'start-past-end' | 'finish-past-end' | 'finish-behind-start' | 'start-in-ground' | null {
    if (this.pointsCount < 2) {
      return null
    }
    if (this.startPosX >= this.pointPositions[this.pointsCount - 1][0]) {
      return 'start-past-end'
    }
    if (this.finishFlagPoint === 0) {
      return 'finish-past-end'
    }
    if (this.finishFlagPoint <= this.startFlagPoint) {
      return 'finish-behind-start'
    }
    if (this.startPosY - this.surfaceYAtLevelX(this.startPosX) < GameLevel.MIN_START_HEIGHT) {
      return 'start-in-ground'
    }
    return null
  }

  /** Below this height over the ground (level units) the rider crashes at the start with either 3D setting. */
  static readonly MIN_START_HEIGHT = 6 * 8192
  /** Where a repaired start goes: this far over the highest ground under the wheels (level units). */
  static readonly FIX_START_CLEARANCE = 16 * 8192
  /** The wheels sit 14 units either side of the start, with a 7-unit radius (level units). */
  static readonly HALF_WHEELBASE = 21 * 8192

  /** The highest ground under the bike's wheels for a start at level x. */
  groundUnderWheels(x: number): number {
    let max = -Infinity
    for (let dx = -GameLevel.HALF_WHEELBASE; dx <= GameLevel.HALF_WHEELBASE; dx += 8192) {
      max = Math.max(max, this.surfaceYAtLevelX(x + dx))
    }
    return max
  }

  /**
   * Where a rider can be put down right before a flag (level units): the closest spot where the ground
   * under the bike is fairly level, or the most level one in reach.
   */
  spawnBefore(flagPoint: number): [number, number] {
    const unit = 8192
    const flagX = this.pointPositions[flagPoint][0]
    let bestX = flagX - 24 * unit
    let bestTilt = Infinity
    for (let back = 24; back <= 80; back += 4) {
      const x = flagX - back * unit
      const rear = this.surfaceYAtLevelX(x - 14 * unit)
      const front = this.surfaceYAtLevelX(x + 14 * unit)
      const bump = this.groundUnderWheels(x) - Math.max(rear, front)
      const tilt = (Math.abs(front - rear) + 2 * bump) / (28 * unit)
      if (tilt < bestTilt - 0.02) {
        bestTilt = tilt
        bestX = x
      }
      if (tilt <= 0.3) break
    }
    return [bestX, this.groundUnderWheels(bestX) + GameLevel.FIX_START_CLEARANCE]
  }

  /**
   * Start and finish positions that fix flagIssue(), the same way the track editor and
   * archive/scripts/repair_mrg_corpus.mjs do: a start past the end (or in the last segment) moves a
   * little into the track, a finish that can't trigger moves to the last point, and a start that moved
   * or sits in the ground goes 16 units over the ground under the wheels. Null if the track is too short
   * for separate flags.
   */
  repairedFlagPositions(): { startPosX: number; startPosY: number; finishPosX: number } | null {
    const n = this.pointsCount
    if (n < 2) {
      return null
    }
    const firstX = this.pointPositions[0][0]
    const lastX = this.pointPositions[n - 1][0]
    const safeX = firstX + 30 * 8192 < lastX ? firstX + 30 * 8192 : Math.floor((firstX + lastX) / 2)
    const startFlagFor = (x: number): number => {
      for (let i = 0; i < n; ++i) {
        if (this.pointPositions[i][0] > x) {
          return Math.min(i + 1, n - 1)
        }
      }
      return n - 1
    }
    let startPosX = this.startPosX
    let moved = false
    if (startPosX >= lastX) {
      startPosX = safeX
      moved = true
    }
    // Just below the last point puts the finish flag on the last point (the first point with x > finishPosX).
    const finishPosX = lastX - 1
    if (startFlagFor(startPosX) >= n - 1) {
      startPosX = safeX
      moved = true
    }
    if (startFlagFor(startPosX) >= n - 1) {
      startPosX = firstX - 1
    }
    if (startFlagFor(startPosX) >= n - 1) {
      return null
    }
    let startPosY = this.startPosY
    if (moved || startPosY - this.surfaceYAtLevelX(startPosX) < GameLevel.MIN_START_HEIGHT) {
      startPosY = this.groundUnderWheels(startPosX) + GameLevel.FIX_START_CLEARANCE
    }
    return { startPosX, startPosY, finishPosX }
  }

  setStartAndFinishPositions(var1: number, var2: number, var3: number, var4: number): void {
    this.startPosX = (var1 << 16) >> 3
    this.startPosY = (var2 << 16) >> 3
    this.finishPosX = (var3 << 16) >> 3
    this.finishPosY = (var4 << 16) >> 3
  }

  getStartPosX(): number {
    return this.startPosX >> 13
  }

  getStartPosY(): number {
    return this.startPosY >> 13
  }

  getFinishPosX(): number {
    return this.finishPosX >> 13
  }

  getFinishPosY(): number {
    return this.finishPosY >> 13
  }

  getPointX(pointNo: number): number {
    return this.pointPositions[pointNo][0] >> 13
  }

  getPointY(pointNo: number): number {
    return this.pointPositions[pointNo][1] >> 13
  }

  getProgressF16(var1: number): number {
    if (this.career !== null) {
      return careerProgressF16(this.career, var1)
    }
    const var2 = var1 - this.pointPositions[this.startFlagPoint][0]
    const var3 = this.pointPositions[this.finishFlagPoint][0] - this.pointPositions[this.startFlagPoint][0]

    if (abs(var3) < 3) {
      return 65536
    }
    if (this.rainbowStartIndex !== -1) {
      return divideF16(var2, var3)
    }
    return var2 <= var3 ? divideF16(var2, var3) : 65536
  }

  /** Level x (F16, level units) of a progress value between the start and finish flags. */
  progressToLevelX(progressF16: number): number {
    if (this.career !== null) {
      return careerProgressToLevelX(this.career, progressF16)
    }
    const x0 = this.pointPositions[this.startFlagPoint][0]
    const x1 = this.pointPositions[this.finishFlagPoint][0]
    return x0 + multiplyF16(progressF16, x1 - x0)
  }

  /** Track surface y (near line) at a level x, linearly interpolated and clamped to the ends. */
  surfaceYAtLevelX(x: number): number {
    const pts = this.pointPositions
    const n = this.pointsCount
    if (n === 0) {
      return 0
    }
    if (x <= pts[0][0]) {
      return pts[0][1]
    }
    if (x >= pts[n - 1][0]) {
      return pts[n - 1][1]
    }
    let lo = 0
    let hi = n - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (pts[mid][0] <= x) {
        lo = mid
      } else {
        hi = mid
      }
    }
    const dx = pts[hi][0] - pts[lo][0]
    if (dx <= 0) {
      return pts[lo][1]
    }
    return Math.round(pts[lo][1] + ((pts[hi][1] - pts[lo][1]) * (x - pts[lo][0])) / dx)
  }

  setMinMaxX(minX: number, maxX: number): void {
    this.minX = minX << 13
    this.maxX = maxX << 13
  }

  setShadowProjectionRange(var1: number, var2: number): void {
    this.shadowStartXF16 = var1 >> 1
    this.shadowEndXF16 = var2 >> 1
  }

  setShadowProjectionState(var1: number, var2: number, var3: number): void {
    this.shadowStartXF16 = var1
    this.shadowEndXF16 = var2
    this.shadowProjectionYF16 = var3
  }

  renderShadow(gameCanvas: GameCanvas, var2: number, var3: number): void {
    if (var3 <= this.pointsCount - 1) {
      let var4 =
        this.shadowProjectionYF16 - ((this.pointPositions[var2][1] + this.pointPositions[var3 + 1][1]) >> 1) < 0
          ? 0
          : this.shadowProjectionYF16 - ((this.pointPositions[var2][1] + this.pointPositions[var3 + 1][1]) >> 1)

      if (this.shadowProjectionYF16 <= this.pointPositions[var2][1] || this.shadowProjectionYF16 <= this.pointPositions[var3 + 1][1]) {
        var4 = var4 < 327680 ? var4 : 327680
      }

      this.shadowBlendF16 = multiplyF16(this.shadowBlendF16, 49152) + multiplyF16(var4, 16384)
      if (this.shadowBlendF16 <= 557056) {
        const var5 = (multiplyF16(1638400, this.shadowBlendF16) >> 16)
        if (themeManager.isDark()) {
          const t = Math.min(1, Math.max(0, var5 / 212))
          gameCanvas.setColor(
            Math.round(4 + (18 - 4) * t),
            Math.round(6 + (21 - 6) * t),
            Math.round(8 + (26 - 8) * t),
          )
        } else {
          gameCanvas.setColor(var5, var5, var5)
        }

        let var6 = this.pointPositions[var2][0] - this.pointPositions[var2 + 1][0]
        let var8 = divideF16(this.pointPositions[var2][1] - this.pointPositions[var2 + 1][1], var6)
        let var9 = this.pointPositions[var2][1] - multiplyF16(this.pointPositions[var2][0], var8)
        const var10 = multiplyF16(this.shadowStartXF16, var8) + var9

        var6 = this.pointPositions[var3][0] - this.pointPositions[var3 + 1][0]
        var8 = divideF16(this.pointPositions[var3][1] - this.pointPositions[var3 + 1][1], var6)
        var9 = this.pointPositions[var3][1] - multiplyF16(this.pointPositions[var3][0], var8)
        const var11 = multiplyF16(this.shadowEndXF16, var8) + var9

        if (var2 === var3) {
          gameCanvas.drawLine(this.shadowStartXF16 >> 13, (var10 + 65536) >> 13, this.shadowEndXF16 >> 13, (var11 + 65536) >> 13)
          return
        }

        gameCanvas.drawLine(
          this.shadowStartXF16 >> 13,
          (var10 + 65536) >> 13,
          this.pointPositions[var2 + 1][0] >> 13,
          (this.pointPositions[var2 + 1][1] + 65536) >> 13,
        )

        for (let i = var2 + 1; i < var3; ++i) {
          gameCanvas.drawLine(
            this.pointPositions[i][0] >> 13,
            (this.pointPositions[i][1] + 65536) >> 13,
            this.pointPositions[i + 1][0] >> 13,
            (this.pointPositions[i + 1][1] + 65536) >> 13,
          )
        }

        gameCanvas.drawLine(
          this.pointPositions[var3][0] >> 13,
          (this.pointPositions[var3][1] + 65536) >> 13,
          this.shadowEndXF16 >> 13,
          (var11 + 65536) >> 13,
        )
      }
    }
  }

  private setLevel3DColor(gameCanvas: GameCanvas): void {
    if (themeManager.isDark()) {
      gameCanvas.setColor(32, 165, 82)
    } else {
      gameCanvas.setColor(0, 170, 0)
    }
  }

  private setTrackNearestColor(gameCanvas: GameCanvas): void {
    if (themeManager.isDark()) {
      gameCanvas.setColor(68, 235, 118)
    } else {
      gameCanvas.setColor(0, 255, 0)
    }
  }

  /** Career Runner: each track in its own color, blending into the next one between tracks. */
  private setCareerSegmentColor(gameCanvas: GameCanvas, career: CareerRoad, pointNo: number, far: boolean): void {
    const [r, g, b] = careerRgb(career.hues[pointNo], themeManager.isDark(), far)
    gameCanvas.setColor(r, g, b)
  }

  private setRainbowSegmentColor(gameCanvas: GameCanvas, segmentIndex: number, nowMs: number): void {
    const d = this.rainbowDifficulty[segmentIndex]
    const [r, g, b] = d === undefined ? rainbowRgb(segmentIndex, themeManager.isDark(), nowMs) : difficultyRgb(d, themeManager.isDark())
    gameCanvas.setColor(r, g, b)
  }

  /**
   * Vertical warp-in offset (in level units) for a Rainbow Road segment ahead of the leader.
   * Returns null when the segment should be hidden (before anyone finishes, or far ahead of the trail frontier).
   */
  private rainbowWarpOffsetY(segStartX: number): number | null {
    if (!this.rainbowRevealActive) {
      return null
    }
    // Convert screen-pixel distances into level units (1 px ≈ 8192 = 65536 >> 3).
    const solidAhead = WARP_SOLID_AHEAD << 13
    const warpZone = WARP_ZONE << 13
    const dist = segStartX - this.rainbowLeaderX
    if (dist <= solidAhead) {
      return 0
    }
    if (dist >= solidAhead + warpZone) {
      return null
    }
    const t = (dist - solidAhead) / warpZone
    const fly = t * t
    // Pieces of road fly in from alternate sides. Alternate by stretch of road, not by segment, so
    // finely divided road (a server-built one) flies in in pieces instead of a comb of spikes.
    const dir = (Math.floor(segStartX / RAINBOW_WARP_PIECE) & 1) === 0 ? 1 : -1
    return Math.round(dir * fly * (185 << 13))
  }

  /** Whether this kind of flag stands on a point. */
  private hasFlag(kind: 'start' | 'finish', pointNo: number): boolean {
    if (this.career !== null) {
      return this.career.flagAt.get(pointNo) === kind
    }
    return pointNo === (kind === 'start' ? this.startFlagPoint : this.finishFlagPoint)
  }

  renderLevel3D(gameCanvas: GameCanvas, xF16: number, yF16: number): void {
    let var7 = 0
    let var8 = 0
    let lineNo = 0
    const nowMs = this.rainbowStartIndex !== -1 ? performance.now() : 0

    for (lineNo = 0; lineNo < this.pointsCount - 1 && this.pointPositions[lineNo][0] <= this.minX; ++lineNo) {
      /* advance */
    }

    if (lineNo > 0) {
      --lineNo
    }

    let var9 = xF16 - this.pointPositions[lineNo][0]
    let var10 = yF16 + 3276800 - this.pointPositions[lineNo][1]
    let var11 = GamePhysics.getSmthLikeMaxAbs(var9, var10)
    var9 = divideF16(var9, var11 >> 1 >> 1)
    var10 = divideF16(var10, var11 >> 1 >> 1)
    this.setLevel3DColor(gameCanvas)

    let lastVisibleLine = lineNo
    while (lineNo < this.pointsCount - 1) {
      const var4 = var9
      const var5 = var10
      var9 = xF16 - this.pointPositions[lineNo + 1][0]
      var10 = yF16 + 3276800 - this.pointPositions[lineNo + 1][1]
      var11 = GamePhysics.getSmthLikeMaxAbs(var9, var10)
      var9 = divideF16(var9, var11 >> 1 >> 1)
      var10 = divideF16(var10, var11 >> 1 >> 1)

      let warpY = 0
      if (this.rainbowStartIndex !== -1 && lineNo >= this.rainbowStartIndex) {
        const segIdx = lineNo - this.rainbowStartIndex
        const off = this.rainbowWarpOffsetY(this.pointPositions[lineNo][0])
        if (off === null) {
          break
        }
        warpY = off
        this.setRainbowSegmentColor(gameCanvas, segIdx, nowMs)
      } else if (this.career !== null) {
        this.setCareerSegmentColor(gameCanvas, this.career, lineNo, true)
      } else {
        this.setLevel3DColor(gameCanvas)
      }
      lastVisibleLine = lineNo + 1

      gameCanvas.drawLine(
        (this.pointPositions[lineNo][0] + var4) >> 13,
        (this.pointPositions[lineNo][1] + warpY + var5) >> 13,
        (this.pointPositions[lineNo + 1][0] + var9) >> 13,
        (this.pointPositions[lineNo + 1][1] + warpY + var10) >> 13,
      )

      gameCanvas.drawLine(
        this.pointPositions[lineNo][0] >> 13,
        (this.pointPositions[lineNo][1] + warpY) >> 13,
        (this.pointPositions[lineNo][0] + var4) >> 13,
        (this.pointPositions[lineNo][1] + warpY + var5) >> 13,
      )

      if (lineNo > 1) {
        if (this.pointPositions[lineNo][0] > this.shadowStartXF16 && var7 === 0) {
          var7 = lineNo - 1
        }

        if (this.pointPositions[lineNo][0] > this.shadowEndXF16 && var8 === 0) {
          var8 = lineNo - 1
        }
      }

      if (this.hasFlag('start', lineNo)) {
        gameCanvas.renderStartFlag(
          (this.pointPositions[lineNo][0] + var4) >> 13,
          (this.pointPositions[lineNo][1] + var5) >> 13,
        )
        this.setLevel3DColor(gameCanvas)
      }

      if (this.hasFlag('finish', lineNo)) {
        gameCanvas.renderFinishFlag(
          (this.pointPositions[lineNo][0] + var4) >> 13,
          (this.pointPositions[lineNo][1] + var5) >> 13,
        )
        this.setLevel3DColor(gameCanvas)
      }

      if (this.pointPositions[lineNo][0] > this.maxX) {
        break
      }

      ++lineNo
    }

    if (this.rainbowStartIndex === -1 || lastVisibleLine < this.rainbowStartIndex) {
      gameCanvas.drawLine(
        this.pointPositions[this.pointsCount - 1][0] >> 13,
        this.pointPositions[this.pointsCount - 1][1] >> 13,
        (this.pointPositions[this.pointsCount - 1][0] + var9) >> 13,
        (this.pointPositions[this.pointsCount - 1][1] + var10) >> 13,
      )
    }

    if (LevelLoader.isEnabledShadows) {
      this.renderShadow(gameCanvas, var7, var8)
    }
  }

  renderTrackNearestGreenLine(gameCanvas: GameCanvas): void {
    let pointNo = 0
    const nowMs = this.rainbowStartIndex !== -1 ? performance.now() : 0

    for (pointNo = 0; pointNo < this.pointsCount - 1 && this.pointPositions[pointNo][0] <= this.minX; ++pointNo) {
      /* advance */
    }

    if (pointNo > 0) {
      --pointNo
    }

    this.setTrackNearestColor(gameCanvas)

    while (pointNo < this.pointsCount - 1) {
      let warpY = 0
      if (this.rainbowStartIndex !== -1 && pointNo >= this.rainbowStartIndex) {
        const segIdx = pointNo - this.rainbowStartIndex
        const off = this.rainbowWarpOffsetY(this.pointPositions[pointNo][0])
        if (off === null) {
          break
        }
        warpY = off
        this.setRainbowSegmentColor(gameCanvas, segIdx, nowMs)
      } else if (this.career !== null) {
        this.setCareerSegmentColor(gameCanvas, this.career, pointNo, false)
      } else {
        this.setTrackNearestColor(gameCanvas)
      }

      gameCanvas.drawLine(
        this.pointPositions[pointNo][0] >> 13,
        (this.pointPositions[pointNo][1] + warpY) >> 13,
        this.pointPositions[pointNo + 1][0] >> 13,
        (this.pointPositions[pointNo + 1][1] + warpY) >> 13,
      )

      if (this.hasFlag('start', pointNo)) {
        gameCanvas.renderStartFlag(
          this.pointPositions[pointNo][0] >> 13,
          this.pointPositions[pointNo][1] >> 13,
        )
        this.setTrackNearestColor(gameCanvas)
      }

      if (this.hasFlag('finish', pointNo)) {
        gameCanvas.renderFinishFlag(
          this.pointPositions[pointNo][0] >> 13,
          this.pointPositions[pointNo][1] >> 13,
        )
        this.setTrackNearestColor(gameCanvas)
      }

      if (this.pointPositions[pointNo][0] > this.maxX) {
        break
      }

      ++pointNo
    }
  }

  addPointSimple(var1: number, var2: number): void {
    this.addPoint((var1 << 16) >> 3, (var2 << 16) >> 3)
  }

  addPoint(x: number, y: number): void {
    if (this.pointPositions.length === 0 || this.pointPositions.length <= this.pointsCount) {
      let var3 = 100
      if (this.pointPositions.length !== 0) {
        var3 = var3 < this.pointPositions.length + 30 ? this.pointPositions.length + 30 : var3
      }

      const resized = new Array<number[]>(var3)
      for (let i = 0; i < var3; ++i) {
        resized[i] = i < this.pointPositions.length ? this.pointPositions[i] : [0, 0]
      }
      this.pointPositions = resized
    }

    if (this.pointsCount === 0 || this.pointPositions[this.pointsCount - 1][0] < x) {
      this.pointPositions[this.pointsCount][0] = x
      this.pointPositions[this.pointsCount][1] = y
      ++this.pointsCount
    }
  }

  load(inStream: FileStream): void {
    this.init()
    const c = inStream.readInt8()
    if (c === 50) {
      inStream.readBytes(20)
    }

    this.finishFlagPoint = 0
    this.startFlagPoint = 0

    this.startPosX = inStream.readInt32(true)
    this.startPosY = inStream.readInt32(true)
    this.finishPosX = inStream.readInt32(true)
    this.finishPosY = inStream.readInt32(true)

    const pointsCount = inStream.readInt16(true)
    let pointX = inStream.readInt32(true)
    let pointY = inStream.readInt32(true)
    let offsetX = pointX
    let offsetY = pointY
    this.addPointSimple(pointX, pointY)

    for (let i = 1; i < pointsCount; ++i) {
      const modeOrDx = inStream.readInt8()
      if (modeOrDx === -1) {
        offsetY = 0
        offsetX = 0
        pointX = inStream.readInt32(true)
        pointY = inStream.readInt32(true)
      } else {
        pointX = modeOrDx
        pointY = inStream.readInt8()
      }

      offsetX += pointX
      offsetY += pointY
      this.addPointSimple(offsetX, offsetY)
    }
  }
}
