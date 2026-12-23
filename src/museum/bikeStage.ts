/**
 * A mod's bike and rider, put together from its sprite sheets and drawn by the game's own renderer and physics:
 * standing still on a label, or riding a track on the exhibit's phone.
 */
import LEVELS_MRG_URL from '../assets/levels.mrg?url'
import SPRITES_URL from '../assets/sprites.png?url'
import { GameCanvas, type SpriteArt } from '../GameCanvas.ts'
import { GamePhysics } from '../GamePhysics.ts'
import { LevelLoader } from '../LevelLoader.ts'
import { Micro } from '../Micro.ts'
import { themeManager } from '../ThemeManager.ts'
import { FileStream } from '../utils/FileStream.ts'
import { fileUrl, type BikeParts } from './catalog.ts'

/** 175cc: a thin wheel in front and a fat one behind, so both of a mod's wheels show. */
const LEAGUE = 1
const STEP_MS = 15
/** Longer than the demo rider needs for a track it can ride. */
const RIDE_STEPS = 60_000 / STEP_MS
const WRECK_STEPS = 1000 / STEP_MS

/**
 * Runs preview code with the shared state the game's drawing and physics read (engine class, menu dimming, theme)
 * set for the preview, and puts the game's back.
 */
function asPreview(run: () => void): void {
  const league = GamePhysics.curentMotoLeague
  const inMenu = Micro.isInGameMenu
  GamePhysics.useMotoLeague(LEAGUE)
  Micro.isInGameMenu = false
  try {
    themeManager.inLight(run)
  } finally {
    Micro.isInGameMenu = inMenu
    GamePhysics.useMotoLeague(league)
  }
}

function loadPicture(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Failed to load ${url}`))
    image.src = url
  })
}

const WHEEL = { x: 0, y: 10, w: 15, h: 30 }

/** The sprite sheets of a bike. Mods with a wheel picture of their own drew it over the wheels of sprites.png. */
async function artOf(parts: BikeParts): Promise<SpriteArt> {
  const { wheels, ...sheets } = parts
  const art: SpriteArt = Object.fromEntries(Object.entries(sheets).map(([k, v]) => [k, fileUrl(v)]))
  if (wheels === undefined) return art
  try {
    const wheel = await loadPicture(fileUrl(wheels))
    if (wheel.width > WHEEL.w * 2) return { ...art, sprites: fileUrl(wheels) } // a whole sprites.png under another name
    const sheet = await loadPicture(art.sprites ?? SPRITES_URL).catch(() => loadPicture(SPRITES_URL))
    const canvas = document.createElement('canvas')
    canvas.width = sheet.width
    canvas.height = sheet.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(sheet, 0, 0)
    ctx.clearRect(WHEEL.x, WHEEL.y, WHEEL.w, WHEEL.h)
    ctx.drawImage(wheel, WHEEL.x, WHEEL.y)
    return { ...art, sprites: canvas.toDataURL() }
  } catch {
    return art
  }
}

let careerPack: Promise<ArrayBuffer> | null = null
const career = (): Promise<ArrayBuffer> => (careerPack ??= fetch(LEVELS_MRG_URL).then((r) => r.arrayBuffer()))

function newRider(pack: ArrayBuffer): GamePhysics {
  let rider: GamePhysics | null = null
  asPreview(() => {
    rider = new GamePhysics(new LevelLoader(new FileStream(pack)), 'sim')
    rider.applyLoadedSpriteFlags(3)
  })
  return rider!
}

/** The bike at rest at the start of the first career track, once its suspension has settled. */
let parked: Promise<GamePhysics> | null = null
const parkedRider = (): Promise<GamePhysics> =>
  (parked ??= career().then((pack) => {
    const rider = newRider(pack)
    asPreview(() => {
      for (let i = 0; i < 80; ++i) rider.updatePhysics()
    })
    rider.syncRenderStateFromSimulation()
    rider.setMotoComponents()
    return rider
  }))

/** Draws the parked bike in the middle of `canvas`, `zoom` screen pixels to a phone pixel, on whatever is behind it. */
export async function drawParkedBike(canvas: HTMLCanvasElement, parts: BikeParts, zoom: number): Promise<void> {
  const [rider, art] = await Promise.all([parkedRider(), artOf(parts)])
  const screen = await GameCanvas.create(canvas, new Micro(), art)
  await screen.loadSprites(3)
  screen.resize(canvas.width, canvas.height, zoom)
  asPreview(() => {
    screen.beginFrame()
    const middle = rider.bikeParts[0].motoComponents[5]
    screen.setViewPosition(-(middle.xF16 >> 14) + (screen.width >> 1), (middle.yF16 >> 14) + (screen.height >> 1) + 9)
    rider.renderBikeOnly(screen)
  })
}

/** A phone's screen with a bike riding by itself, the way the game's menu shows it. */
export class BikeRide {
  private readonly screen: GameCanvas
  private readonly rider: GamePhysics
  private frame = 0
  private last = 0
  private steps = 0
  private wreckSteps = 0

  private constructor(screen: GameCanvas, rider: GamePhysics) {
    this.screen = screen
    this.rider = rider
    screen.init(rider)
  }

  /** `pack`: the cartridge whose first track to ride; the game's own when it cannot be ridden. */
  static async create(canvas: HTMLCanvasElement, parts: BikeParts | null, pack: ArrayBuffer | null, zoom: number): Promise<BikeRide> {
    const screen = await GameCanvas.create(canvas, new Micro(), parts === null ? {} : await artOf(parts))
    await screen.loadSprites(3)
    screen.resize(canvas.width, canvas.height, zoom)
    let rider: GamePhysics
    try {
      rider = newRider(pack ?? (await career()))
    } catch {
      rider = newRider(await career())
    }
    const ride = new BikeRide(screen, rider)
    ride.restart()
    ride.draw()
    return ride
  }

  start(): void {
    if (this.frame !== 0) return
    this.last = performance.now()
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop)
      // A tab that was hidden does not catch up on what it missed.
      const steps = Math.min(8, Math.floor((now - this.last) / STEP_MS))
      if (steps <= 0) return
      this.last = steps === 8 ? now : this.last + steps * STEP_MS
      asPreview(() => {
        for (let i = 0; i < steps; ++i) this.step()
      })
      this.draw()
    }
    this.frame = requestAnimationFrame(loop)
  }

  stop(): void {
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  private restart(): void {
    this.steps = 0
    this.wreckSteps = 0
    asPreview(() => this.rider.enableGenerateInputAI())
    this.rider.syncRenderStateFromSimulation()
  }

  private step(): void {
    const result = this.rider.updatePhysics()
    if (result === 3) ++this.wreckSteps
    if (++this.steps > RIDE_STEPS || this.wreckSteps > WRECK_STEPS || result === 1 || result === 2 || result === 5) this.restart()
  }

  private draw(): void {
    const { screen, rider } = this
    asPreview(() => {
      rider.syncRenderStateFromSimulation()
      rider.setMotoComponents()
      screen.beginFrame()
      screen.setViewPosition(-rider.getCamPosX() + (screen.width >> 1), rider.getCamPosY() + (screen.height >> 1))
      rider.renderGame(screen)
    })
  }
}
