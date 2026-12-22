import { INT_MAX, INT_MIN, abs, divideF16, multiplyF16 } from './cpp.ts'
import { CollisionCursor } from './CollisionCursor.ts'
import type { GameCanvas } from './GameCanvas.ts'
import { GameLevel } from './GameLevel.ts'
import { GamePhysics } from './GamePhysics.ts'
import { themeManager } from './ThemeManager.ts'
import { TimerOrMotoPartOrMenuElem } from './TimerOrMotoPartOrMenuElem.ts'
import {
  CAREER_LINK_MAX_DOWN,
  CAREER_LINK_MAX_UP,
  CAREER_MAX_FILE_X,
  CAREER_MAX_TRACKS,
  blendHue,
  careerHues,
  careerTrackAt,
  type CareerGate,
  type CareerRoad,
  type CareerTrack,
} from './mp/career.ts'
import { FileStream } from './utils/FileStream.ts'

export class LevelLoader {
  static readonly shapeIndex0 = 0
  static readonly shapeIndex1 = 1
  static readonly shapeIndex2 = 2
  static readonly collisionResult0 = 0
  static readonly collisionResult1 = 1
  static isEnabledPerspective = true
  static isEnabledShadows = true

  private edgeNormalsF16: number[][] = []
  private readonly outerCollisionRadiusSqByShape = [0, 0, 0]
  private readonly innerCollisionRadiusSqByShape = [0, 0, 0]
  private levelOffsetInFile: number[][] = [[], [], []]
  private edgeNormalsCapacity = 0
  private levelFileStream: FileStream
  private nextAppendLevel = -1
  private nextAppendTrack = -1

  /** Collision window used by the primary (player) physics; also drives shadow projection. */
  readonly defaultCursor = new CollisionCursor(true)

  gameLevel: GameLevel | null = null
  currentLeagueIndex = 0
  currentTrackIndex = -1
  levelNames: string[][] = [[], [], []]
  startPosXF16 = 0
  startPosYF16 = 0
  maxTrackPointX = 0
  collisionNormalXF16 = 0
  collisionNormalYF16 = 0

  static async create(levelsMrgUrl: string): Promise<LevelLoader> {
    const levelFileStream = await FileStream.fromUrl(levelsMrgUrl)
    return new LevelLoader(levelFileStream)
  }

  constructor(levelFileStream: FileStream) {
    for (let i = 0; i < 3; ++i) {
      const var1 = (GamePhysics.const175_1_half[i] + 19660) >> 1
      const var2 = (GamePhysics.const175_1_half[i] - 19660) >> 1
      this.outerCollisionRadiusSqByShape[i] = multiplyF16(var1, var1)
      this.innerCollisionRadiusSqByShape[i] = multiplyF16(var2, var2)
    }

    this.levelFileStream = levelFileStream
    this.loadLevels()
    this.loadNextLevel()
  }

  private loadLevels(): void {
    const { offsets, names } = this.parseTrackDirectory(this.levelFileStream)
    this.levelOffsetInFile = offsets
    this.levelNames = names
  }

  private parseTrackDirectory(stream: FileStream): { offsets: number[][]; names: string[][] } {
    stream.setPos(0)
    const offsets: number[][] = [[], [], []]
    const names: string[][] = [[], [], []]
    const decoder = new TextDecoder('ascii')

    for (let league = 0; league < 3; ++league) {
      const trackCount = stream.readInt32(true)
      if (!Number.isInteger(trackCount) || trackCount < 1 || trackCount > 10000) {
        throw new Error(`Invalid MRG file: level ${league + 1} has invalid track count (${trackCount})`)
      }

      offsets[league] = new Array<number>(trackCount)
      names[league] = new Array<string>(trackCount)

      for (let levelNo = 0; levelNo < trackCount; ++levelNo) {
        const offset = stream.readInt32(true)
        offsets[league][levelNo] = offset

        const raw = new Uint8Array(40)
        let zeroIndex = 40
        for (let var8 = 0; var8 < 40; ++var8) {
          raw[var8] = stream.readInt8()
          if (raw[var8] === 0) {
            zeroIndex = var8
            break
          }
        }

        names[league][levelNo] = decoder.decode(raw.slice(0, zeroIndex)).replaceAll('_', ' ')
      }
    }

    return { offsets, names }
  }

  /**
   * Validates and hot-swaps the active level pack from an in-memory .mrg buffer.
   */
  loadFromBuffer(buffer: ArrayBuffer): void {
    if (buffer.byteLength === 0) {
      throw new Error('Invalid MRG file: buffer is empty')
    }

    const tempStream = new FileStream(buffer)
    let offsets: number[][]
    let names: string[][]

    try {
      const parsed = this.parseTrackDirectory(tempStream)
      offsets = parsed.offsets
      names = parsed.names
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Invalid MRG header: ${message}`)
    }

    const tempLevel = new GameLevel()
    for (let league = 0; league < 3; ++league) {
      if (offsets[league].length < 1) {
        throw new Error(`Invalid MRG file: level ${league + 1} has no tracks`)
      }

      for (let trackNo = 0; trackNo < offsets[league].length; ++trackNo) {
        const offset = offsets[league][trackNo]
        if (offset < 0 || offset >= buffer.byteLength) {
          throw new Error(`Invalid MRG file: track (${league}, ${trackNo}) offset ${offset} is out of bounds`)
        }

        try {
          tempStream.setPos(offset)
          tempLevel.load(tempStream)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          throw new Error(`Invalid MRG file: failed to load track "${names[league][trackNo]}" (${league}, ${trackNo}): ${message}`)
        }

        if (tempLevel.pointsCount < 2) {
          throw new Error(`Invalid MRG file: track "${names[league][trackNo]}" (${league}, ${trackNo}) has fewer than 2 valid points`)
        }

        for (let i = 0; i < tempLevel.pointsCount; ++i) {
          const x = tempLevel.pointPositions[i][0]
          if (!Number.isFinite(x) || (i > 0 && x <= tempLevel.pointPositions[i - 1][0])) {
            throw new Error(`Invalid MRG file: track "${names[league][trackNo]}" (${league}, ${trackNo}) has invalid point X coordinates`)
          }
        }
      }
    }

    this.levelFileStream = tempStream
    this.levelOffsetInFile = offsets
    this.levelNames = names
    this.currentLeagueIndex = 0
    this.currentTrackIndex = -1
    this.loadNextLevel()
  }

  /** Raw bytes of the active level pack. */
  getPackBytes(): Uint8Array {
    return this.levelFileStream.getBytes()
  }

  /** FNV-1a 32-bit hex of a pack (same algorithm as MenuManager.hashString, over bytes). */
  static hashPack(bytes: Uint8Array): string {
    let hash = 0x811c9dc5
    for (let i = 0; i < bytes.length; ++i) {
      hash ^= bytes[i]
      hash = Math.imul(hash, 0x01000193)
    }
    return (hash >>> 0).toString(16)
  }

  getTrackCount(level: number): number {
    return level >= 0 && level < this.levelNames.length ? this.levelNames[level].length : 0
  }

  getName(league: number, level: number): string {
    return league >= 0 && league < 3 && level >= 0 && level < this.levelNames[league].length ? this.levelNames[league][level] : '---'
  }

  loadNextLevel(): void {
    this.loadLevel(this.currentLeagueIndex, this.currentTrackIndex + 1)
  }

  loadLevel(var1: number, var2: number): number {
    this.currentLeagueIndex = var1
    this.currentTrackIndex = var2
    if (this.currentTrackIndex >= this.levelNames[this.currentLeagueIndex].length) {
      this.currentTrackIndex = 0
    }
    this.nextAppendLevel = -1
    this.nextAppendTrack = -1

    this.readLevelFromArchive(this.currentLeagueIndex + 1, this.currentTrackIndex + 1)
    return this.currentTrackIndex
  }

  readLevelFromArchive(var1: number, var2: number): void {
    this.levelFileStream.setPos(this.levelOffsetInFile[var1 - 1][var2 - 1])
    if (this.gameLevel === null) {
      this.gameLevel = new GameLevel()
    }

    this.gameLevel.load(this.levelFileStream)
    this.prepareLevelGeometry(this.gameLevel)
  }

  /**
   * Appends another track's points right after the last point of the currently loaded track,
   * shifting them so the seam connects seamlessly and marking them as Rainbow Road.
   * Preserves the original start/finish flags so time & completion continue to apply.
   */
  appendTrack(level: number, track: number): boolean {
    const base = this.gameLevel
    if (base === null || base.pointsCount < 2) {
      return false
    }
    const offsets = this.levelOffsetInFile[level]
    if (offsets === undefined || track < 0 || track >= offsets.length) {
      return false
    }

    const next = new GameLevel()
    const savedPos = this.levelFileStream.getPos()
    this.levelFileStream.setPos(offsets[track])
    next.load(this.levelFileStream)
    this.levelFileStream.setPos(savedPos)

    if (next.pointsCount < 2) {
      return false
    }

    const lastBase = base.pointPositions[base.pointsCount - 1]
    const firstNext = next.pointPositions[0]
    const offsetX = lastBase[0] - firstNext[0]
    const offsetY = lastBase[1] - firstNext[1]

    if (base.rainbowStartIndex === -1) {
      base.rainbowStartIndex = base.pointsCount - 1
    }
    for (let i = 1; i < next.pointsCount; ++i) {
      const p = next.pointPositions[i]
      base.addPoint(p[0] + offsetX, p[1] + offsetY)
    }

    this.prepareLevelGeometry(base)
    return true
  }

  /**
   * Appends the next track in career order (wrapping from the last track of the last difficulty
   * back to the first track of Easy). Returns true if a track was appended.
   */
  appendNextTrack(): boolean {
    const counts = this.levelNames.map((n) => n.length)
    const fromLevel = this.nextAppendLevel === -1 ? this.currentLeagueIndex : this.nextAppendLevel
    const fromTrack = this.nextAppendTrack === -1 ? this.currentTrackIndex : this.nextAppendTrack
    const count = counts[fromLevel] ?? 0
    let nl = fromLevel
    let nt = fromTrack + 1
    if (nt >= count) {
      nl = (fromLevel + 1) % counts.length
      nt = 0
    }
    this.nextAppendLevel = nl
    this.nextAppendTrack = nt
    return this.appendTrack(nl, nt)
  }

  /** Ensures Rainbow Road geometry extends well ahead of the given level-space X coordinate. */
  ensureRainbowAhead(levelX: number): void {
    const margin = 1600 << 13
    for (let guard = 0; guard < 8; ++guard) {
      const lvl = this.gameLevel
      if (lvl === null || lvl.pointsCount < 2) return
      if (lvl.pointPositions[lvl.pointsCount - 1][0] - levelX >= margin) return
      if (!this.appendNextTrack()) return
    }
  }

  /**
   * Rainbow Road built by the server: appends its (dx, dy) segments, in track-file units, after the last
   * point of the loaded track and marks them as Rainbow Road. The server and every client apply the
   * same chunks in the same order, so they all end up with identical geometry.
   */
  appendRainbowDeltas(deltas: readonly (readonly [number, number])[], difficulty?: readonly number[]): boolean {
    const base = this.gameLevel
    if (base === null || base.pointsCount < 2 || deltas.length === 0) {
      return false
    }
    if (base.rainbowStartIndex === -1) {
      base.rainbowStartIndex = base.pointsCount - 1
    }
    if (difficulty !== undefined) {
      for (let i = 0; i < deltas.length; i++) base.rainbowDifficulty.push(difficulty[i] ?? 50)
    }
    const last = base.pointPositions[base.pointsCount - 1]
    let x = last[0]
    let y = last[1]
    for (const [dx, dy] of deltas) {
      x += dx << 13
      y += dy << 13
      base.addPoint(x, y)
    }
    this.prepareLevelGeometry(base)
    return true
  }

  /** A track of the pack with usable flags (faulty ones moved as the pause menu's "Fix track" does), for the career road. */
  private readCareerTrack(level: number, track: number): GameLevel {
    const t = new GameLevel()
    const savedPos = this.levelFileStream.getPos()
    this.levelFileStream.setPos(this.levelOffsetInFile[level][track])
    t.load(this.levelFileStream)
    this.levelFileStream.setPos(savedPos)
    if (t.pointsCount === 2) {
      // Both flags need a point of their own, past the first.
      const [a, b] = t.pointPositions
      const end = [b[0], b[1]]
      t.pointsCount = 1
      t.addPoint((a[0] + end[0]) >> 1, (a[1] + end[1]) >> 1)
      t.addPoint(end[0], end[1])
    }
    t.locateFlags()
    const issue = t.flagIssue()
    if (issue !== null && issue !== 'start-in-ground') {
      const fixed = t.repairedFlagPositions()
      if (fixed !== null) {
        t.startPosX = fixed.startPosX
        t.startPosY = fixed.startPosY
        t.finishPosX = fixed.finishPosX
        t.startFlagPoint = 0
        t.finishFlagPoint = 0
        t.locateFlags()
      } else {
        t.startPosX = t.pointPositions[0][0]
        t.startPosY = t.groundUnderWheels(t.startPosX) + GameLevel.FIX_START_CLEARANCE
        t.startFlagPoint = 1
        t.finishFlagPoint = t.pointsCount - 1
      }
    }
    if (t.flagIssue() === 'start-in-ground') {
      t.startPosY = t.groundUnderWheels(t.startPosX) + GameLevel.FIX_START_CLEARANCE
    }
    return t
  }

  /**
   * Career Runner: loads the career as one road, starting at a track and going on in career order (wrapping
   * from Pro back to Easy) for longer than anyone can ride in a round. Tracks are unchanged between their
   * flags; the ground between two tracks is flattened where it is too steep to ride over. Everyone
   * builds the same road from the same pack; the seed only picks the colors.
   */
  loadCareerRoad(level: number, track: number, seed = 0): CareerRoad {
    this.loadLevel(level, track)
    const counts = this.levelNames.map((n) => n.length)
    const road = new GameLevel()
    const tracks: CareerTrack[] = []
    const flagPoints: number[] = []
    const spawns: Array<[number, number]> = []
    let x = 0
    let y = 0
    while (tracks.length < CAREER_MAX_TRACKS) {
      const at = careerTrackAt(this.currentLeagueIndex, this.currentTrackIndex, tracks.length, counts)
      const t = this.readCareerTrack(at.level, at.track)
      const pts = t.pointPositions
      const first = tracks.length === 0
      if (first) {
        x = pts[0][0]
        y = pts[0][1]
        road.addPoint(x, y)
      } else if (x + pts[t.pointsCount - 1][0] - pts[0][0] > CAREER_MAX_FILE_X << 13) {
        break
      }
      const base = road.pointsCount - 1
      const offsetX = x - pts[0][0]
      for (let i = 1; i < t.pointsCount; ++i) {
        const dx = pts[i][0] - pts[i - 1][0]
        let dy = pts[i][1] - pts[i - 1][1]
        if ((i <= t.startFlagPoint && !first) || i > t.finishFlagPoint) {
          dy = Math.max(-Math.floor(dx * CAREER_LINK_MAX_DOWN), Math.min(Math.floor(dx * CAREER_LINK_MAX_UP), dy))
        }
        x += dx
        y += dy
        road.addPoint(x, y)
      }
      const startX = t.startPosX + offsetX
      const clearance = t.startPosY - t.groundUnderWheels(t.startPosX)
      spawns.push([startX, road.groundUnderWheels(startX) + clearance])
      flagPoints.push(base + t.startFlagPoint, base + t.finishFlagPoint)
      spawns.push(road.spawnBefore(flagPoints[flagPoints.length - 1]))
      tracks.push({ ...at, name: this.levelNames[at.level][at.track] })
    }

    const flagX = flagPoints.map((i) => road.pointPositions[i][0])
    const gates: CareerGate[] = []
    for (let k = 0; k + 1 < flagX.length; ++k) {
      gates.push({ startX: flagX[k] << 1, finishX: flagX[k + 1] << 1, spawnX: spawns[k][0] << 1, spawnY: spawns[k][1] << 1 })
    }
    const trackHues = careerHues(tracks.length, seed)
    const hues: number[] = []
    for (let i = 0, flag = -1; i < road.pointsCount; ++i) {
      while (flag + 1 < flagPoints.length && i >= flagPoints[flag + 1]) ++flag
      const from = Math.max(0, flag) >> 1
      if ((flag & 1) === 0 || flag === -1 || from + 1 >= tracks.length) {
        hues.push(trackHues[from])
      } else {
        const mid = i + 1 < road.pointsCount ? (road.pointPositions[i][0] + road.pointPositions[i + 1][0]) / 2 : road.pointPositions[i][0]
        hues.push(blendHue(trackHues[from], trackHues[from + 1], (mid - flagX[flag]) / (flagX[flag + 1] - flagX[flag])))
      }
    }

    road.startPosX = spawns[0][0]
    road.startPosY = spawns[0][1]
    road.startFlagPoint = flagPoints[0]
    road.finishFlagPoint = flagPoints[1]
    road.finishPosX = flagX[1] - 1
    road.career = { tracks, flagPoints, flagX, gates, flagAt: new Map(flagPoints.map((p, k) => [p, (k & 1) === 0 ? 'start' : 'finish'])), hues }
    this.prepareLevelGeometry(road)
    return road.career
  }

  /** True if the loaded track has a flag fault (see GameLevel.flagIssue) that fixCurrentTrack can repair. */
  canFixCurrentTrack(): boolean {
    return this.gameLevel !== null && this.gameLevel.flagIssue() !== null && this.gameLevel.repairedFlagPositions() !== null
  }

  /**
   * Moves the loaded track's flags so it can be finished. Only the copy in memory changes: the pack is
   * untouched, and the next load of the track brings the original flags back.
   */
  fixCurrentTrack(): boolean {
    const level = this.gameLevel
    const fixed = level?.flagIssue() ? level.repairedFlagPositions() : null
    if (level === null || fixed === null) {
      return false
    }
    level.startPosX = fixed.startPosX
    level.startPosY = fixed.startPosY
    level.finishPosX = fixed.finishPosX
    level.startFlagPoint = 0
    level.finishFlagPoint = 0
    this.prepareLevelGeometry(level)
    return level.flagIssue() === null
  }

  cacheStartPosition(var1: number): void {
    void var1
    if (this.gameLevel === null) {
      return
    }

    this.startPosXF16 = this.gameLevel.startPosX << 1
    this.startPosYF16 = this.gameLevel.startPosY << 1
  }

  getFinishX(): number {
    if (this.gameLevel === null) {
      return 0
    }

    return this.gameLevel.pointPositions[this.gameLevel.finishFlagPoint][0] << 1
  }

  getStartX(): number {
    if (this.gameLevel === null) {
      return 0
    }

    return this.gameLevel.pointPositions[this.gameLevel.startFlagPoint][0] << 1
  }

  getStartPosX(): number {
    return this.gameLevel === null ? 0 : this.gameLevel.startPosX << 1
  }

  getStartPosY(): number {
    return this.gameLevel === null ? 0 : this.gameLevel.startPosY << 1
  }

  getProgressF16(var1: number): number {
    return this.gameLevel === null ? 0 : this.gameLevel.getProgressF16(var1 >> 1)
  }

  prepareLevelGeometry(gameLevel: GameLevel): void {
    this.maxTrackPointX = INT_MIN
    this.gameLevel = gameLevel
    const var2 = gameLevel.pointsCount

    if (this.edgeNormalsF16.length === 0 || this.edgeNormalsCapacity < var2) {
      this.edgeNormalsCapacity = var2 < 100 ? 100 : var2
      this.edgeNormalsF16 = new Array<number[]>(this.edgeNormalsCapacity)
      for (let i = 0; i < this.edgeNormalsCapacity; ++i) {
        this.edgeNormalsF16[i] = [0, 0]
      }
    }

    const cursor = this.defaultCursor
    cursor.startIndex = 0
    cursor.endIndex = 0
    cursor.startX = gameLevel.pointPositions[cursor.startIndex][0]
    cursor.endX = gameLevel.pointPositions[cursor.endIndex][0]

    for (let var3 = 0; var3 < var2; ++var3) {
      const var4 = gameLevel.pointPositions[(var3 + 1) % var2][0] - gameLevel.pointPositions[var3][0]
      const var5 = gameLevel.pointPositions[(var3 + 1) % var2][1] - gameLevel.pointPositions[var3][1]

      if (var3 !== 0 && var3 !== var2 - 1) {
        this.maxTrackPointX = this.maxTrackPointX < gameLevel.pointPositions[var3][0] ? gameLevel.pointPositions[var3][0] : this.maxTrackPointX
      }

      const var6 = -var5
      const var8 = GamePhysics.getSmthLikeMaxAbs(var6, var4)
      this.edgeNormalsF16[var3][0] = divideF16(var6, var8)
      this.edgeNormalsF16[var3][1] = divideF16(var4, var8)
    }

    gameLevel.locateFlags()

    cursor.reset()
  }

  setMinMaxX(minX: number, maxX: number): void {
    this.gameLevel?.setMinMaxX(minX, maxX)
  }

  renderLevel3D(gameCanvas: GameCanvas, xF16: number, yF16: number): void {
    if (this.gameLevel === null) {
      return
    }

    if (themeManager.isDark()) {
      gameCanvas.setColor(40, 185, 95)
    } else {
      gameCanvas.setColor(0, 170, 0)
    }
    xF16 >>= 1
    yF16 >>= 1
    this.gameLevel.renderLevel3D(gameCanvas, xF16, yF16)
  }

  renderTrackNearestLine(canvas: GameCanvas): void {
    if (this.gameLevel === null) {
      return
    }

    if (themeManager.isDark()) {
      canvas.setColor(75, 240, 125)
    } else {
      canvas.setColor(0, 255, 0)
    }
    this.gameLevel.renderTrackNearestGreenLine(canvas)
  }

  updateVisiblePointRange(var1: number, var2: number, var3: number, cursor: CollisionCursor = this.defaultCursor): void {
    if (this.gameLevel === null) {
      return
    }

    if (cursor.updatesShadow) {
      this.gameLevel.setShadowProjectionState((var1 + 98304) >> 1, (var2 - 98304) >> 1, var3 >> 1)
    }
    var2 >>= 1
    var1 >>= 1

    const pts = this.gameLevel.pointPositions
    const count = this.gameLevel.pointsCount
    cursor.endIndex = cursor.endIndex < count - 1 ? cursor.endIndex : count - 1
    cursor.startIndex = cursor.startIndex < 0 ? 0 : cursor.startIndex

    if (var2 > cursor.endX) {
      while (cursor.endIndex < count - 1 && var2 > pts[++cursor.endIndex][0]) {
        /* advance visible end index */
      }
    } else if (var1 < cursor.startX) {
      while (cursor.startIndex > 0 && var1 < pts[--cursor.startIndex][0]) {
        /* rewind visible start index */
      }
    } else {
      while (cursor.startIndex < count && var1 > pts[++cursor.startIndex][0]) {
        /* advance visible start index */
      }

      if (cursor.startIndex > 0) {
        --cursor.startIndex
      }

      while (cursor.endIndex > 0 && var2 < pts[--cursor.endIndex][0]) {
        /* rewind visible end index */
      }

      cursor.endIndex = cursor.endIndex + 1 < count - 1 ? cursor.endIndex + 1 : count - 1
    }

    cursor.startX = pts[cursor.startIndex][0]
    cursor.endX = pts[cursor.endIndex][0]
  }

  detectCollision(var1: TimerOrMotoPartOrMenuElem, var2: number, cursor: CollisionCursor = this.defaultCursor): number {
    if (this.gameLevel === null) {
      return 2
    }

    let var16 = 0
    let var17 = 2
    const var18 = var1.xF16 >> 1
    let var19 = var1.yF16 >> 1

    if (LevelLoader.isEnabledPerspective) {
      var19 -= 65536
    }

    let var20 = 0
    let var21 = 0

    for (let var22 = cursor.startIndex; var22 < cursor.endIndex; ++var22) {
      const var4 = this.gameLevel.pointPositions[var22][0]
      const var5 = this.gameLevel.pointPositions[var22][1]
      const var6 = this.gameLevel.pointPositions[var22 + 1][0]
      const var7 = this.gameLevel.pointPositions[var22 + 1][1]

      if (var18 - this.outerCollisionRadiusSqByShape[var2] <= var6 && var18 + this.outerCollisionRadiusSqByShape[var2] >= var4) {
        let var8 = var4 - var6
        let var9 = var5 - var7
        const var10 = multiplyF16(var8, var8) + multiplyF16(var9, var9)
        const var11 = multiplyF16(var18 - var4, -var8) + multiplyF16(var19 - var5, -var9)
        let var12: number

        if (abs(var10) >= 3) {
          var12 = divideF16(var11, var10)
        } else {
          var12 = (var11 > 0 ? 1 : -1) * (var10 > 0 ? 1 : -1) * INT_MAX
        }

        if (var12 < 0) {
          var12 = 0
        }

        if (var12 > 65536) {
          var12 = 65536
        }

        const var13 = var4 + multiplyF16(var12, -var8)
        const var14 = var5 + multiplyF16(var12, -var9)
        var8 = var18 - var13
        var9 = var19 - var14

        let var3: number
        const var23 = BigInt(multiplyF16(var8, var8)) + BigInt(multiplyF16(var9, var9))
        if (var23 < BigInt(this.outerCollisionRadiusSqByShape[var2])) {
          if (var23 >= BigInt(this.innerCollisionRadiusSqByShape[var2])) {
            var3 = 1
          } else {
            var3 = 0
          }
        } else {
          var3 = 2
        }

        if (var3 === 0 && multiplyF16(this.edgeNormalsF16[var22][0], var1.velocityXF16) + multiplyF16(this.edgeNormalsF16[var22][1], var1.velocityYF16) < 0) {
          this.collisionNormalXF16 = this.edgeNormalsF16[var22][0]
          this.collisionNormalYF16 = this.edgeNormalsF16[var22][1]
          return 0
        }

        if (var3 === 1 && multiplyF16(this.edgeNormalsF16[var22][0], var1.velocityXF16) + multiplyF16(this.edgeNormalsF16[var22][1], var1.velocityYF16) < 0) {
          ++var16
          var17 = 1
          if (var16 === 1) {
            var20 = this.edgeNormalsF16[var22][0]
            var21 = this.edgeNormalsF16[var22][1]
          } else {
            var20 += this.edgeNormalsF16[var22][0]
            var21 += this.edgeNormalsF16[var22][1]
          }
        }
      }
    }

    if (var17 === 1) {
      if (multiplyF16(var20, var1.velocityXF16) + multiplyF16(var21, var1.velocityYF16) >= 0) {
        return 2
      }

      this.collisionNormalXF16 = var20
      this.collisionNormalYF16 = var21
    }

    return var17
  }
}
