import { FlagAnimation } from './FlagAnimation.ts'
import { MathF16 } from './MathF16.ts'
import type { MenuManager } from './MenuManager.ts'
import { Micro } from './Micro.ts'
import { themeManager } from './ThemeManager.ts'
import { Timer } from './Timer.ts'
import { toInt } from './cpp.ts'
import { rainbowRgb } from './utils/rainbow.ts'
import type { GamePhysics, RenderHooks } from './GamePhysics.ts'
import { getHudIcon, type IconName } from './mp/HudIcons.ts'
import { Font } from './lcdui/Font.ts'
import { FontStorage } from './lcdui/FontStorage.ts'
import { Graphics } from './lcdui/Graphics.ts'
import { Image } from './lcdui/Image.ts'
import SPLASH_URL from './assets/splash.png?url'
import LOGO_URL from './assets/logo.png?url'
import HELMET_URL from './assets/helmet.png?url'
import SPRITES_URL from './assets/sprites.png?url'
import BLUEARM_URL from './assets/bluearm.png?url'
import BLUELEG_URL from './assets/blueleg.png?url'
import BLUEBODY_URL from './assets/bluebody.png?url'
import ENGINE_URL from './assets/engine.png?url'
import FENDER_URL from './assets/fender.png?url'

export type Rect = { x: number; y: number; w: number; h: number }

/** Multiplayer drawing hooks (implemented by mp/MpRenderer). */
export type MpRenderHooks = {
  drawGhosts(): void
  /** Draws the local bike its own way (Battle Royale's afterlife); false: draw it as usual. */
  drawLocalBike(): boolean
  drawWorldOverlays(): void
  drawHud(): void
  drawScreenOverlays(): void
  isSpectating(): boolean
  getCameraPhysics(): GamePhysics | null
  /** Progress bar value for a spectated rider. */
  getBarProgressF16(rider: GamePhysics): number
}

/** URLs of sprite sheets to use in place of the game's own. */
export type SpriteArt = Partial<Record<'helmet' | 'sprites' | 'arm' | 'leg' | 'body' | 'engine' | 'fender', string>>

type GameCanvasAssetCaches = {
  splashImage: Image
  logoImage: Image
  helmetImage: Image
  spritesImage: Image
  bluearmImage: Image
  bluelegImage: Image
  bluebodyImage: Image
  engineImage: Image
  fenderImage: Image
}

export class GameCanvas {
  static readonly spriteOffsetX = [0, 0, 15, 15, 15, 0, 6, 12, 18, 18, 25, 25, 25, 37, 37, 37, 15, 32]
  static readonly spriteOffsetY = [10, 25, 16, 20, 10, 0, 0, 0, 8, 0, 0, 6, 12, 0, 6, 12, 29, 18]
  static readonly spriteSizeX = [15, 15, 8, 8, 3, 6, 6, 6, 7, 7, 12, 12, 12, 12, 12, 12, 16, 17]
  static readonly spriteSizeY = [15, 15, 4, 4, 3, 10, 10, 10, 8, 8, 6, 6, 6, 6, 6, 6, 11, 22]

  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private graphics: Graphics
  private layerCanvas: HTMLCanvasElement | null = null
  private layerGraphics: Graphics | null = null
  private savedGraphics: Graphics | null = null
  private ghostBBox: Rect = { x: 0, y: 0, w: 0, h: 0 }
  private mpRenderer: MpRenderHooks | null = null
  private mpRenderHooks: RenderHooks | null = null
  private hudTextMetrics: { ascent: number; descent: number } | null = null
  private readonly micro: Micro
  private readonly assetCaches: GameCanvasAssetCaches
  private menuManager: MenuManager | null = null
  private dx = 0
  private dy = 0
  private engineSpriteWidth = 0
  private engineSpriteHeight = 0
  private fenderSpriteWidth = 0
  private fenderSpriteHeight = 0
  private gamePhysics: GamePhysics | null = null
  private cameraOffsetX = 0
  private cameraOffsetY = 0
  private loadingScreenMode = 1
  private readonly bodyPartsSpriteWidth = [0, 0, 0]
  private readonly bodyPartsSpriteHeight = [0, 0, 0]
  private static defaultFontWidth00 = 25
  private timerTriggered = false
  private screenFont = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM)
  private isUiOverlayEnabled = true
  private timerMessage = ''
  private timerRainbow = false
  private timerId = 0
  private readonly timers: Timer[] = []
  private isMenuButtonVisible = false
  private isBackButtonVisible = false
  private repaintHandler: (() => void) | null = null
  private zoom = 1
  private coveredHeight = 0
  private static stringWithTime = ''
  private readonly time10MsToStringCache = new Array<string>(100).fill('')
  private timeInSeconds = -1
  private readonly startFlagAnimationTimeToSpriteNo = [12, 10, 11, 10]
  private readonly finishFlagAnumationTimeToSpriteNo = [14, 13, 15, 13]
  private readonly actionInputDelta = [[0, 0], [1, 0], [0, -1], [0, 0], [0, 0], [0, 1], [-1, 0]]
  private readonly keyInputDeltaByMode = [
    [[0, 0], [1, -1], [1, 0], [1, 1], [0, -1], [-1, 0], [0, 1], [-1, -1], [-1, 0], [-1, 1]],
    [[0, 0], [1, 0], [0, 0], [0, 0], [-1, 0], [0, -1], [0, 1], [0, 0], [0, 0], [0, 0]],
    [[0, 0], [0, 0], [0, 0], [1, 0], [0, -1], [0, 1], [-1, 0], [0, 0], [0, 0], [0, 0]],
  ]
  private inputMode = 2
  private readonly activeActions = new Array<boolean>(7).fill(false)
  private readonly activeKeys = new Array<boolean>(10).fill(false)

  width: number
  height2: number
  height: number
  helmetImage: Image
  helmetSpriteWidth: number
  helmetSpriteHeight: number
  isDrawingTime = true
  splashImage: Image | null
  logoImage: Image | null
  bodyPartsImages: Array<Image | null> = [null, null, null]
  engineImage: Image | null = null
  fenderImage: Image | null = null
  spritesImage: Image
  /** Screen anchor of the finish flag drawn this frame (multiplayer finish label), or null. */
  finishFlagScreen: { x: number; topY: number } | null = null

  /** `art` replaces sprite sheets by URL (a mod's bike, in the museum); one that does not load falls back to the game's own. */
  static async create(canvas: HTMLCanvasElement, micro: Micro, art: SpriteArt = {}): Promise<GameCanvas> {
    const load = (own: string, custom?: string): Promise<Image> => (custom === undefined ? Image.load(own) : Image.load(custom).catch(() => Image.load(own)))
    const [
      splashImage,
      logoImage,
      helmetImage,
      spritesImage,
      bluearmImage,
      bluelegImage,
      bluebodyImage,
      engineImage,
      fenderImage,
    ] = await Promise.all([
      load(SPLASH_URL),
      load(LOGO_URL),
      load(HELMET_URL, art.helmet),
      load(SPRITES_URL, art.sprites),
      load(BLUEARM_URL, art.arm),
      load(BLUELEG_URL, art.leg),
      load(BLUEBODY_URL, art.body),
      load(ENGINE_URL, art.engine),
      load(FENDER_URL, art.fender),
    ])

    return new GameCanvas(canvas, micro, {
      splashImage,
      logoImage,
      helmetImage,
      spritesImage,
      bluearmImage,
      bluelegImage,
      bluebodyImage,
      engineImage,
      fenderImage,
    })
  }

  private constructor(canvas: HTMLCanvasElement, micro: Micro, assetCaches: GameCanvasAssetCaches) {
    const ctx = canvas.getContext('2d')
    if (ctx === null) {
      throw new Error('Canvas 2D context is not available')
    }

    this.canvas = canvas
    this.ctx = ctx
    this.graphics = new Graphics(ctx)
    this.micro = micro
    this.assetCaches = assetCaches
    this.splashImage = assetCaches.splashImage
    this.logoImage = assetCaches.logoImage
    this.helmetImage = assetCaches.helmetImage
    this.spritesImage = assetCaches.spritesImage
    this.helmetSpriteWidth = this.helmetImage.getWidth() / 6
    this.helmetSpriteHeight = this.helmetImage.getHeight() / 6
    this.width = canvas.width
    this.height = canvas.height
    this.height2 = canvas.height
    this.dy = this.height2
    GameCanvas.defaultFontWidth00 = 25
  }

  resize(width: number, height: number, zoom: number): void {
    this.canvas.width = width
    this.canvas.height = height
    this.zoom = zoom
    this.width = Math.ceil(width / zoom)
    this.height = Math.ceil(height / zoom)
    this.height2 = this.height
    if (this.layerCanvas !== null) {
      this.layerCanvas.width = width
      this.layerCanvas.height = height
      const layerCtx = this.layerCanvas.getContext('2d')
      if (layerCtx !== null) {
        this.layerGraphics = new Graphics(layerCtx)
      }
    }
  }

  /** Height a menu can use: the touch buttons cover the rest. */
  getMenuHeight(): number {
    return this.height2 - this.coveredHeight
  }

  setCoveredHeight(pixels: number): void {
    this.coveredHeight = Math.ceil(pixels / this.zoom)
  }

  getZoom(): number {
    return this.zoom
  }

  getWidth(): number {
    return this.width
  }

  getHeight(): number {
    return this.height2
  }

  getMicro(): Micro {
    return this.micro
  }

  getGraphics(): Graphics {
    return this.graphics
  }

  beginFrame(): void {
    void this.micro
    void this.cameraOffsetX
    void this.cameraOffsetY
    void this.loadingScreenMode
    this.ctx.setTransform(1, 0, 0, 1, 0, 0)
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.ctx.setTransform(this.zoom, 0, 0, this.zoom, 0, 0)
    this.ctx.imageSmoothingEnabled = false
    this.finishFlagScreen = null
    this.processTimers()
  }

  drawSprite(g: Graphics, spriteNo: number, x: number, y: number): void {
    g.setClip(x, y, GameCanvas.spriteSizeX[spriteNo], GameCanvas.spriteSizeY[spriteNo])
    g.drawImage(
      this.spritesImage,
      x - GameCanvas.spriteOffsetX[spriteNo],
      y - GameCanvas.spriteOffsetY[spriteNo],
      Graphics.LEFT | Graphics.TOP,
    )
    g.setClip(0, 0, this.getWidth(), this.getHeight())
  }

  requestRepaint(var1: number): void {
    this.loadingScreenMode = var1
    if (var1 === 0) {
      this.splashImage = null
      this.logoImage = null
    } else {
      this.repaint()
      this.serviceRepaints()
    }
  }

  setUiOverlayEnabled(var1: boolean): void {
    this.isUiOverlayEnabled = var1
    void this.isUiOverlayEnabled
    this.repaint()
  }

  init(gamePhysics: GamePhysics): void {
    this.gamePhysics = gamePhysics
    gamePhysics.setMinimalScreenWH(this.width < this.height2 ? this.width : this.height2)
  }

  async loadSprites(flags: number): Promise<number> {
    if ((flags & 1) !== 0) {
      this.fenderImage = this.assetCaches.fenderImage
      this.engineImage = this.assetCaches.engineImage
      this.fenderSpriteWidth = this.fenderImage.getWidth() / 6
      this.fenderSpriteHeight = this.fenderImage.getHeight() / 6
      this.engineSpriteWidth = this.engineImage.getWidth() / 6
      this.engineSpriteHeight = this.engineImage.getHeight() / 6
    } else {
      this.fenderImage = null
      this.engineImage = null
    }

    if ((flags & 2) !== 0) {
      this.bodyPartsImages[1] = this.assetCaches.bluelegImage
      this.bodyPartsSpriteWidth[1] = this.bodyPartsImages[1].getWidth() / 6
      this.bodyPartsSpriteHeight[1] = this.bodyPartsImages[1].getHeight() / 3

      this.bodyPartsImages[0] = this.assetCaches.bluearmImage
      this.bodyPartsSpriteWidth[0] = this.bodyPartsImages[0].getWidth() / 6
      this.bodyPartsSpriteHeight[0] = this.bodyPartsImages[0].getHeight() / 3

      this.bodyPartsImages[2] = this.assetCaches.bluebodyImage
      this.bodyPartsSpriteWidth[2] = this.bodyPartsImages[2].getWidth() / 6
      this.bodyPartsSpriteHeight[2] = this.bodyPartsImages[2].getHeight() / 3
    } else {
      this.bodyPartsImages[0] = null
      this.bodyPartsImages[1] = null
      this.bodyPartsImages[2] = null
    }

    return flags
  }

  resetInputState(): void {
    this.clearActiveInputs()
  }

  setViewPosition(dx: number, dy: number): void {
    this.dx = dx
    this.dy = dy
    this.gamePhysics?.setRenderMinMaxX(-dx, -dx + this.width)
  }

  getDx(): number {
    return this.dx
  }

  addDx(x: number): number {
    return x + this.dx
  }

  addDy(y: number): number {
    return -y + this.dy
  }

  drawLine(x: number, y: number, x2: number, y2: number): void {
    this.graphics.drawLine(this.addDx(x), this.addDy(y), this.addDx(x2), this.addDy(y2))
  }

  drawLineF16(x: number, y: number, x2: number, y2: number): void {
    this.graphics.drawLine(this.addDx(x >> 14), this.addDy(y >> 14), this.addDx(x2 >> 14), this.addDy(y2 >> 14))
  }

  renderBodyPart(x1F16: number, y1F16: number, x2F16: number, y2F16: number, bodyPartNo: number, tF16 = 32768): void {
    // Not int32 math: these positions are past its range from x = 32768 on.
    const x = this.addDx(Math.floor((Number((BigInt(x2F16) * BigInt(tF16)) >> 16n) + Number((BigInt(x1F16) * BigInt(65536 - tF16)) >> 16n)) / 65536))
    const y = this.addDy(Math.floor((Number((BigInt(y2F16) * BigInt(tF16)) >> 16n) + Number((BigInt(y1F16) * BigInt(65536 - tF16)) >> 16n)) / 65536))
    const angleFP16 = MathF16.atan2F16(x2F16 - x1F16, y2F16 - y1F16)
    const spriteNo = this.calcSpriteNo(angleFP16, 0, 205887, 16, false)

    if (this.bodyPartsImages[bodyPartNo] !== null) {
      const drawX = x - Math.trunc(this.bodyPartsSpriteWidth[bodyPartNo] / 2)
      const drawY = y - Math.trunc(this.bodyPartsSpriteHeight[bodyPartNo] / 2)
      this.graphics.setClip(drawX, drawY, this.bodyPartsSpriteWidth[bodyPartNo], this.bodyPartsSpriteHeight[bodyPartNo])
      this.graphics.drawImage(
        this.bodyPartsImages[bodyPartNo] as Image,
        drawX - this.bodyPartsSpriteWidth[bodyPartNo] * (spriteNo % 6),
        drawY - this.bodyPartsSpriteHeight[bodyPartNo] * Math.trunc(spriteNo / 6),
        Graphics.LEFT | Graphics.TOP,
      )
      this.graphics.setClip(0, 0, this.width, this.getHeight())
    }
  }

  drawWheelArc(var1: number, var2: number, var3: number, var4: number): void {
    ++var3
    const var5 = this.addDx(var1 - var3)
    const var6 = this.addDy(var2 + var3)
    const var7 = var3 << 1
    let angle = -toInt(((BigInt(toInt((BigInt(var4) * 11796480n) >> 16n)) << 32n) / 205887n) >> 16n)
    if (angle < 0) {
      angle += 360
    }

    this.graphics.drawArc(var5, var6, var7, var7, (angle >> 16) + 170, 90)
  }

  drawCircle(x: number, y: number, size: number): void {
    const radius = Math.trunc(size / 2)
    const localX = this.addDx(x - radius)
    const localY = this.addDy(y + radius)
    this.graphics.drawArc(localX, localY, size, size, 0, 360)
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    this.graphics.fillRect(this.addDx(x), this.addDy(y), w, h)
  }

  drawForthSpriteByCenter(centerX: number, centerY: number): void {
    const halfSizeX = Math.trunc(GameCanvas.spriteSizeX[4] / 2)
    const halfSizeY = Math.trunc(GameCanvas.spriteSizeY[4] / 2)
    this.drawSprite(this.graphics, 4, this.addDx(centerX - halfSizeX), this.addDy(centerY + halfSizeY))
  }

  drawHelmet(x: number, y: number, angleF16: number): void {
    const var4 = this.calcSpriteNo(angleF16, -102943, 411774, 32, true)
    const var5 = this.addDx(x) - Math.trunc(this.helmetSpriteWidth / 2)
    const var6 = this.addDy(y) - Math.trunc(this.helmetSpriteHeight / 2)
    this.graphics.setClip(var5, var6, this.helmetSpriteWidth, this.helmetSpriteHeight)
    this.graphics.drawImage(
      this.helmetImage,
      var5 - this.helmetSpriteWidth * (var4 % 6),
      var6 - this.helmetSpriteHeight * Math.trunc(var4 / 6),
      Graphics.LEFT | Graphics.TOP,
    )
    this.graphics.setClip(0, 0, this.width, this.getHeight())
  }

  drawTime(time10Ms: number): void {
    const seconds = Math.trunc(time10Ms / 100)
    const time10MsPart = Math.trunc(time10Ms % 100)

    if (this.timeInSeconds !== seconds || GameCanvas.stringWithTime.length === 0) {
      const zeroPadding = seconds % 60 >= 10 ? '' : '0'
      GameCanvas.stringWithTime = `${Math.trunc(seconds / 60)}:${zeroPadding}${seconds % 60}.`
      this.timeInSeconds = seconds
    }

    if (this.time10MsToStringCache[time10MsPart].length === 0) {
      const zeroPadding = time10MsPart >= 10 ? '' : '0'
      this.time10MsToStringCache[time10MsPart] = `${zeroPadding}${time10Ms % 100}`
    }

    this.setForegroundColor()
    this.graphics.setFont(FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM))

    if (time10Ms > 3600000) {
      this.graphics.drawString('0:00.', this.width - GameCanvas.defaultFontWidth00, this.height2 - 6, Graphics.RIGHT | Graphics.BOTTOM)
      this.graphics.drawString('00', this.width - GameCanvas.defaultFontWidth00, this.height2 - 6, Graphics.LEFT | Graphics.BOTTOM)
    } else {
      this.graphics.drawString(GameCanvas.stringWithTime, this.width - GameCanvas.defaultFontWidth00, this.height2 - 6, Graphics.RIGHT | Graphics.BOTTOM)
      this.graphics.drawString(this.time10MsToStringCache[time10MsPart], this.width - GameCanvas.defaultFontWidth00, this.height2 - 6, Graphics.LEFT | Graphics.BOTTOM)
    }
  }

  handleTimerFired(var1: number): void {
    if (this.timerId === var1) {
      this.timerTriggered = true
    }
  }

  static advanceFlagAnimation(): void {
    FlagAnimation.advance()
  }

  renderStartFlag(x: number, y: number): void {
    if (FlagAnimation.time > 229376) {
      FlagAnimation.time = 0
    }

    this.setForegroundColor()
    this.drawLine(x, y, x, y + 32)
    this.drawSprite(this.graphics, this.startFlagAnimationTimeToSpriteNo[FlagAnimation.time >> 16], this.addDx(x), this.addDy(y) - 32)
  }

  renderFinishFlag(x: number, y: number): void {
    if (FlagAnimation.time > 229376) {
      FlagAnimation.time = 0
    }

    this.setForegroundColor()
    this.drawLine(x, y, x, y + 32)
    this.drawSprite(this.graphics, this.finishFlagAnumationTimeToSpriteNo[FlagAnimation.time >> 16], this.addDx(x), this.addDy(y) - 32)
    const sx = this.addDx(x)
    const topY = this.addDy(y) - 32
    this.finishFlagScreen = { x: sx, topY: this.finishFlagScreen === null ? topY : Math.min(this.finishFlagScreen.topY, topY) }
  }

  // ---------------------------------------------------------------------------
  // Multiplayer drawing support (multi.md §4.6)
  // ---------------------------------------------------------------------------

  /** Redirects drawing into an offscreen layer until endGhostLayer(); `bbox` is in logical px. */
  beginGhostLayer(bbox: Rect): void {
    if (this.layerCanvas === null) {
      this.layerCanvas = document.createElement('canvas')
      this.layerCanvas.width = this.canvas.width
      this.layerCanvas.height = this.canvas.height
      const layerCtx = this.layerCanvas.getContext('2d')
      if (layerCtx === null) {
        throw new Error('Canvas 2D context is not available')
      }
      this.layerGraphics = new Graphics(layerCtx)
    }
    if (this.layerGraphics === null) {
      return
    }
    const ctx = this.layerGraphics.getContext()
    ctx.setTransform(this.zoom, 0, 0, this.zoom, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(bbox.x, bbox.y, bbox.w, bbox.h)
    this.ghostBBox = bbox
    this.savedGraphics = this.graphics
    this.graphics = this.layerGraphics
  }

  /** Tints the layer content and composites it onto the main canvas at uniform `alpha`. */
  endGhostLayer(tint: string, alpha: number): void {
    if (this.savedGraphics === null || this.layerCanvas === null || this.layerGraphics === null) {
      return
    }
    const bbox = this.ghostBBox
    const layerCtx = this.layerGraphics.getContext()
    layerCtx.save()
    layerCtx.globalCompositeOperation = 'source-atop'
    layerCtx.globalAlpha = 0.6
    layerCtx.fillStyle = tint
    layerCtx.fillRect(bbox.x, bbox.y, bbox.w, bbox.h)
    layerCtx.restore()

    const z = this.zoom
    const sx = Math.max(0, Math.floor(bbox.x * z))
    const sy = Math.max(0, Math.floor(bbox.y * z))
    const ex = Math.min(this.layerCanvas.width, Math.ceil((bbox.x + bbox.w) * z))
    const ey = Math.min(this.layerCanvas.height, Math.ceil((bbox.y + bbox.h) * z))
    this.graphics = this.savedGraphics
    this.savedGraphics = null
    if (ex <= sx || ey <= sy) {
      return
    }
    this.ctx.save()
    this.ctx.setTransform(1, 0, 0, 1, 0, 0)
    this.ctx.globalAlpha = alpha
    this.ctx.drawImage(this.layerCanvas, sx, sy, ex - sx, ey - sy, sx, sy, ex - sx, ey - sy)
    this.ctx.restore()
  }

  drawHudIcon(name: IconName, x: number, y: number): void {
    this.graphics.drawCanvas(getHudIcon(name, themeManager.isDark()), x, y)
  }

  /** Ascent/descent of a '0' in the bold medium HUD font (cached). */
  getHudTextMetrics(): { ascent: number; descent: number } {
    if (this.hudTextMetrics === null) {
      this.ctx.save()
      this.ctx.font = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM).getCssFont()
      const m = this.ctx.measureText('0')
      this.ctx.restore()
      this.hudTextMetrics = {
        ascent: Math.ceil(m.actualBoundingBoxAscent || 12),
        descent: Math.ceil(m.actualBoundingBoxDescent || 0),
      }
    }
    return this.hudTextMetrics
  }

  setMultiplayerRenderer(r: MpRenderHooks | null): void {
    this.mpRenderer = r
    this.mpRenderHooks =
      r === null
        ? null
        : {
            beforeLocalBike: () => r.drawGhosts(),
            drawLocalBike: () => r.drawLocalBike(),
            afterForeground: () => r.drawWorldOverlays(),
          }
  }

  drawWheelTires(x: number, y: number, wheelIsThin: number): void {
    const spriteNo = wheelIsThin === 1 ? 0 : 1
    const spriteHalfX = Math.trunc(GameCanvas.spriteSizeX[spriteNo] / 2)
    const spriteHalfY = Math.trunc(GameCanvas.spriteSizeY[spriteNo] / 2)
    this.drawSprite(this.graphics, spriteNo, this.addDx(x - spriteHalfX), this.addDy(y + spriteHalfY))
  }

  calcSpriteNo(angleF16: number, var2: number, var3: number, var4: number, var5: boolean): number {
    for (angleF16 += var2; angleF16 < 0; angleF16 += var3) {
      /* normalize */
    }

    while (angleF16 >= var3) {
      angleF16 -= var3
    }

    if (var5) {
      angleF16 = var3 - angleF16
    }

    const var6 = toInt((BigInt(toInt((BigInt(angleF16) << 32n) / BigInt(var3) >> 16n)) * BigInt(var4 << 16)) >> 16n)
    return (var6 >> 16) < var4 - 1 ? var6 >> 16 : var4 - 1
  }

  renderEngine(x: number, y: number, angleF16: number): void {
    if (this.engineImage === null) {
      return
    }

    const spriteNo = this.calcSpriteNo(angleF16, -247063, 411774, 32, true)
    const centerX = this.addDx(x) - Math.trunc(this.engineSpriteWidth / 2)
    const centerY = this.addDy(y) - Math.trunc(this.engineSpriteHeight / 2)
    this.graphics.setClip(centerX, centerY, this.engineSpriteWidth, this.engineSpriteHeight)
    this.graphics.drawImage(
      this.engineImage,
      centerX - this.engineSpriteWidth * (spriteNo % 6),
      centerY - this.engineSpriteHeight * Math.trunc(spriteNo / 6),
      Graphics.LEFT | Graphics.TOP,
    )
    this.graphics.setClip(0, 0, this.width, this.getHeight())
  }

  renderFender(x: number, y: number, angleF16: number): void {
    if (this.fenderImage === null) {
      return
    }

    const spriteNo = this.calcSpriteNo(angleF16, -185297, 411774, 32, true)
    const centerX = this.addDx(x) - Math.trunc(this.fenderSpriteWidth / 2)
    const centerY = this.addDy(y) - Math.trunc(this.fenderSpriteHeight / 2)
    this.graphics.setClip(centerX, centerY, this.fenderSpriteWidth, this.fenderSpriteHeight)
    this.graphics.drawImage(
      this.fenderImage,
      centerX - this.fenderSpriteWidth * (spriteNo % 6),
      centerY - this.fenderSpriteHeight * Math.trunc(spriteNo / 6),
      Graphics.LEFT | Graphics.TOP,
    )
    this.graphics.setClip(0, 0, this.width, this.getHeight())
  }

  getForegroundRgb(): [number, number, number] {
    return themeManager.isDark() ? [235, 240, 246] : [0, 0, 0]
  }

  getBackgroundRgb(): [number, number, number] {
    return themeManager.isDark() ? [18, 21, 26] : [255, 255, 255]
  }

  setForegroundColor(): void {
    if (themeManager.isDark()) {
      this.setColor(235, 240, 246)
    } else {
      this.setColor(0, 0, 0)
    }
  }

  setBackgroundColor(g: Graphics = this.graphics): void {
    if (themeManager.isDark()) {
      g.setColor(18, 21, 26)
    } else {
      g.setColor(255, 255, 255)
    }
  }

  clearScreenWithWhite(): void {
    this.setBackgroundColor(this.graphics)
    this.graphics.fillRect(0, 0, this.width, this.height2)
  }

  setColor(red: number, green: number, blue: number): void {
    if (Micro.isInGameMenu) {
      if (themeManager.isDark()) {
        red = Math.max(0, Math.min(255, Math.round(18 + (red - 18) * 0.35)))
        green = Math.max(0, Math.min(255, Math.round(21 + (green - 21) * 0.35)))
        blue = Math.max(0, Math.min(255, Math.round(26 + (blue - 26) * 0.35)))
      } else {
        red = Math.min(240, red + 128)
        green = Math.min(240, green + 128)
        blue = Math.min(240, blue + 128)
      }
    }

    this.graphics.setColor(red, green, blue)
  }

  drawProgressBar(var1: number, mode: boolean): void {
    const h = mode ? this.height : this.height2
    if (themeManager.isDark()) {
      this.setColor(205, 215, 225)
    } else {
      this.setColor(0, 0, 0)
    }
    this.graphics.fillRect(1, h - 4, this.width - 2, 3)
    if (themeManager.isDark()) {
      this.setColor(18, 21, 26)
    } else {
      this.setColor(255, 255, 255)
    }
    const clamped = Math.max(0, Math.min(65536, var1))
    this.graphics.fillRect(2, h - 3, toInt((BigInt((this.width - 4) << 16) * BigInt(clamped)) >> 16n) >> 16, 1)
  }

  drawTimerMessage(): void {
    if (this.timerMessage.length === 0) {
      return
    }

    this.graphics.setFont(this.screenFont)
    const centerX = Math.trunc(this.width / 2)
    const isTop = this.height2 <= 128
    const drawY = isTop ? 1 : Math.trunc(this.height2 / 4)
    const vAnchor = isTop ? Graphics.TOP : Graphics.VCENTER

    if (this.timerRainbow) {
      const dark = themeManager.isDark()
      const nowMs = performance.now()
      const totalW = this.screenFont.stringWidth(this.timerMessage)
      let charX = centerX - Math.trunc(totalW / 2)
      for (let i = 0; i < this.timerMessage.length; ++i) {
        const ch = this.timerMessage[i]
        const [r, g, b] = rainbowRgb(i, dark, nowMs, 24, 0.3)
        this.setColor(r, g, b)
        this.graphics.drawString(ch, charX, drawY, Graphics.LEFT | vAnchor)
        charX += this.screenFont.stringWidth(ch)
      }
    } else {
      this.setForegroundColor()
      this.graphics.drawString(this.timerMessage, centerX, drawY, Graphics.HCENTER | vAnchor)
    }

    if (this.timerTriggered) {
      this.timerTriggered = false
      this.timerMessage = ''
      this.timerRainbow = false
    }
  }

  setInputMode(var1: number): void {
    this.inputMode = var1
  }

  drawGame(g: Graphics): void {
    if (!Micro.isGameVisible || this.micro.isLoadingBlocked || this.gamePhysics === null) {
      return
    }

    if (this.loadingScreenMode !== 0) {
      this.setBackgroundColor(g)
      g.fillRect(0, 0, this.getWidth(), this.getHeight())
      if (this.loadingScreenMode === 1) {
        if (this.logoImage !== null) {
          g.drawImage(this.logoImage, this.getWidth() >> 1, this.getHeight() >> 1, Graphics.HCENTER | Graphics.VCENTER)
          this.drawSprite(g, 16, this.getWidth() - GameCanvas.spriteSizeX[16] - 5, this.getHeight() - GameCanvas.spriteSizeY[16] - 7)
          this.drawSprite(
            g,
            17,
            this.getWidth() - GameCanvas.spriteSizeX[17] - 4,
            this.getHeight() - GameCanvas.spriteSizeY[17] - GameCanvas.spriteSizeY[16] - 9,
          )
        }
      } else if (this.splashImage !== null) {
        g.drawImage(this.splashImage, this.getWidth() >> 1, this.getHeight() >> 1, Graphics.HCENTER | Graphics.VCENTER)
      }

      const var3 = toInt(((BigInt(Micro.gameLoadingStateStage << 16) << 32n) / 655360n) >> 16n)
      this.drawProgressBar(var3, true)
      return
    }

    const r = this.mpRenderer
    if (r === null) {
      this.gamePhysics.setMotoComponents()
      this.setViewPosition(-this.gamePhysics.getCamPosX() + this.cameraOffsetX + (this.width >> 1), this.gamePhysics.getCamPosY() + this.cameraOffsetY + (this.height2 >> 1))
      this.gamePhysics.renderGame(this)
      if (this.isDrawingTime) {
        this.drawTime(this.micro.gameTimeMs / 10)
      }
      this.drawTimerMessage()
      this.drawProgressBar(this.gamePhysics.getProgressF16(), false)
      return
    }

    const spectating = r.isSpectating()
    const spectateCam = spectating ? r.getCameraPhysics() : null
    const camPhysics = spectateCam ?? this.gamePhysics
    camPhysics.setMotoComponents()
    this.setViewPosition(-camPhysics.getCamPosX() + this.cameraOffsetX + (this.width >> 1), camPhysics.getCamPosY() + this.cameraOffsetY + (this.height2 >> 1))
    const hooks = this.mpRenderHooks
    if (spectating && spectateCam === null) {
      this.gamePhysics.renderGame(this, hooks === null ? undefined : { ...hooks, skipLocalBike: true })
    } else {
      camPhysics.renderGame(this, hooks ?? undefined)
    }
    if (this.isDrawingTime) {
      if (!spectating) {
        this.drawTime(this.micro.gameTimeMs / 10)
      }
      r.drawHud()
    }
    this.drawTimerMessage()
    this.drawProgressBar(spectateCam !== null ? r.getBarProgressF16(spectateCam) : spectating ? 0 : this.gamePhysics.getProgressF16(), false)
    if (!Micro.isInGameMenu) {
      r.drawScreenOverlays()
    }
  }

  paint(g: Graphics): void {
    this.beginFrame()
    if (Micro.isInGameMenu && this.menuManager !== null) {
      this.menuManager.renderCurrentMenu(g)
      return
    }

    this.drawGame(g)
  }

  clearActiveInputs(): void {
    for (let var1 = 0; var1 < 10; ++var1) {
      this.activeKeys[var1] = false
    }

    for (let var1 = 0; var1 < 7; ++var1) {
      this.activeActions[var1] = false
    }
  }

  handleUpdatedInput(): void {
    let var1 = 0
    let var2 = 0
    const var3 = this.inputMode

    for (let var4 = 0; var4 < 10; ++var4) {
      if (this.activeKeys[var4]) {
        var1 += this.keyInputDeltaByMode[var3][var4][0]
        var2 += this.keyInputDeltaByMode[var3][var4][1]
      }
    }

    for (let var4 = 0; var4 < 7; ++var4) {
      if (this.activeActions[var4]) {
        var1 += this.actionInputDelta[var4][0]
        var2 += this.actionInputDelta[var4][1]
      }
    }

    this.gamePhysics?.setInputDirection(var1, var2)
  }

  processTimers(): void {
    for (let i = 0; i < this.timers.length; ) {
      if (this.timers[i].ready()) {
        this.handleTimerFired(this.timers[i].getId())
        this.timers.splice(i, 1)
      } else {
        ++i
      }
    }
  }

  processKeyPressed(keyCode: number): void {
    const action = this.getGameAction(keyCode)
    const numKey = keyCode - 48
    if (numKey >= 0 && numKey < 10) {
      this.activeKeys[numKey] = true
    } else if (action >= 0 && action < 7) {
      this.activeActions[action] = true
    }

    this.handleUpdatedInput()
  }

  processKeyReleased(keyCode: number): void {
    const action = this.getGameAction(keyCode)
    const numKey = keyCode - 48
    if (numKey >= 0 && numKey < 10) {
      this.activeKeys[numKey] = false
    } else if (action >= 0 && action < 7) {
      this.activeActions[action] = false
    }

    this.handleUpdatedInput()
  }

  getGameAction(keyCode: number): number {
    switch (keyCode) {
      case 1:
      case 2:
      case 5:
      case 6:
      case 8:
        return keyCode
      default:
        return -1
    }
  }

  scheduleGameTimerTask(timerMessage: string, delayMs: number, rainbow = false): void {
    this.timerTriggered = false
    ++this.timerId
    this.timerMessage = timerMessage
    this.timerRainbow = rainbow
    this.timers.push(new Timer(this.timerId, delayMs))
  }

  setMenuManager(menuManager: MenuManager | null): void {
    this.menuManager = menuManager
  }

  setRepaintHandler(repaintHandler: (() => void) | null): void {
    this.repaintHandler = repaintHandler
  }

  openPauseMenu(): void {
    if (this.menuManager !== null) {
      this.menuManager.isOpeningPauseMenu = true
      this.micro.gameToMenu()
    }
  }

  handleBackAction(): void {
    if (Micro.isInGameMenu) {
      this.menuManager?.handleBackAction()
    }
  }

  keyPressed(var1: number): void {
    if (Micro.isInGameMenu && this.menuManager !== null) {
      this.menuManager.processKeyCode(var1)
    }

    this.processKeyPressed(var1)
  }

  keyReleased(var1: number): void {
    this.processKeyReleased(var1)
  }

  showMenuButton(): void {
    this.isMenuButtonVisible = true
  }

  hideMenuButton(): void {
    this.isMenuButtonVisible = false
  }

  hasMenuButton(): boolean {
    return this.isMenuButtonVisible
  }

  showBackButton(): void {
    this.isBackButtonVisible = true
  }

  hideBackButton(): void {
    this.isBackButtonVisible = false
  }

  hasBackButton(): boolean {
    return this.isBackButtonVisible
  }

  repaint(): void {
    this.repaintHandler?.()
  }

  serviceRepaints(): void {
    this.repaintHandler?.()
  }
}
