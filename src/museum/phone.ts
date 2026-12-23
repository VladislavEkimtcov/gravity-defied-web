/**
 * The exhibit's phone: what a mod looked like when it started, from its splash and logo to its bike riding the
 * pack's first track, with the garage of its bikes and a player for its sounds beside it.
 */
import { loadSong } from '../audio/packSounds.ts'
import { synth, type Playback } from '../audio/synth.ts'
import { BikeRide, drawParkedBike } from './bikeStage.ts'
import { fileUrl, type BikeParts, type ModAssets } from './catalog.ts'
import { button, h, img } from './dom.ts'

/** The screen of a common phone of the time, and how many canvas pixels each of its pixels gets. */
const SCREEN = { w: 176, h: 208, zoom: 3 }
const SHOW_MS = 1700

type Picture = ModAssets['images'][number]
type Scene = { name: string; picture: Picture | null }
type Sound = ModAssets['sounds'][number]

const SOUND_ROLE: Record<NonNullable<Sound['role']>, string> = { menu: 'Menu tune', crash: 'Crash', wheelie: 'Wheelie finish', finish: 'Finish', intro: 'Intro tune' }

/** Builder stock art says nothing about a mod: see COMMON in build_museum.mjs. */
export const COMMON = 12
export const canShow = (i: Picture): i is Picture & { src: string } => i.src !== null && !i.src.endsWith('.bin')

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`

export class ExhibitPhone {
  readonly el: HTMLElement
  private readonly pack: Promise<ArrayBuffer>
  private readonly glass = h('div', { class: 'phone-glass' })
  private readonly tabs = h('div', { class: 'phone-tabs', role: 'group', 'aria-label': 'What the phone shows' })
  private readonly side = h('div', { class: 'phone-side' })
  private readonly caption = h('p', { class: 'museum-fine' })
  private ride: BikeRide | null = null
  private paused = matchMedia('(prefers-reduced-motion: reduce)').matches
  private timer: ReturnType<typeof setTimeout> | undefined
  private tune: { playback: Playback; button: HTMLButtonElement } | null = null
  /** Counts scenes, so a slow one does not come up over a later one. */
  private turn = 0
  private closed = false
  private bike: BikeParts | null = null

  constructor(pack: Promise<ArrayBuffer>) {
    this.pack = pack
    this.el = h('section', { class: 'museum-sec phone-sec' }, h('h3', { text: 'On the phone' }), h('div', { class: 'phone-row' }, h('div', { class: 'phone' }, h('div', { class: 'phone-ear', 'aria-hidden': 'true' }), this.glass, this.tabs, h('div', { class: 'phone-keys', 'aria-hidden': 'true' })), this.side))
  }

  /** `label`: the picture on the cartridge; the mod it came from is the one to show first. */
  show(mods: ModAssets[], label: string | null): void {
    if (this.closed) return
    const worth = mods.filter((m) => m.bikes.length > 0 || m.sounds.length > 0 || m.images.some((i) => canShow(i) && (i.kind === 'splash' || i.kind === 'logo')))
    if (worth.length === 0) {
      this.side.replaceChildren(h('p', { class: 'museum-fine', text: 'No mod with art of its own carried this pack, so the original’s bike rides it.' }), this.caption)
      this.scenes([{ name: 'Ride', picture: null }])
      return
    }
    const first = worth.find((m) => label !== null && m.images.some((i) => i.src === label)) ?? worth.find((m) => m.bikes.length > 0) ?? worth[0]
    const rest = h('div', { class: 'phone-mod' })
    const pick = h('select', { class: 'museum-sort', 'aria-label': 'Which mod' }, ...worth.map((m, i) => h('option', { value: i, selected: m === first, text: `${m.midlet ?? m.found[0].jar} (${m.found[0].site})` })))
    pick.addEventListener('change', () => this.showMod(worth[Number(pick.value)], rest))
    this.side.replaceChildren(...(worth.length > 1 ? [h('label', { class: 'phone-pick' }, h('span', { class: 'museum-fine', text: `${worth.length} mods carried this pack with their own art or sound` }), pick)] : []), rest, this.caption)
    this.showMod(first, rest)
  }

  private showMod(m: ModAssets, into: HTMLElement): void {
    this.stopTune()
    this.bike = m.bikes[0]?.parts ?? null
    const parts: Node[] = [h('h4', { text: [m.midlet ?? m.found[0].jar, m.version && `v${m.version}`].filter(Boolean).join(' ') })]
    if (m.about) parts.push(h('p', { class: 'phone-about', text: m.about }))
    if (m.bikes.length > 0) {
      const row = h('div', { class: 'phone-garage', role: 'group', 'aria-label': 'Bikes' })
      m.bikes.forEach((b, i) => {
        const canvas = h('canvas', { width: 168, height: 126, 'aria-hidden': 'true' })
        const name = b.variant || (m.bikes.length > 1 ? `Bike ${i + 1}` : 'Its bike')
        const choose = button('phone-bike', '', () => {
          this.bike = b.parts
          for (const x of Array.from(row.children)) x.setAttribute('aria-pressed', String(x === choose))
          this.scene({ name: 'Ride', picture: null })
        }, { 'aria-pressed': String(i === 0), title: b.jars > 1 ? `${b.jars} mods rode this bike` : 'Only this mod rode this bike' })
        choose.append(canvas, h('span', { text: name }), h('small', { text: b.jars > 1 ? `in ${b.jars} mods` : 'one of a kind' }))
        void drawParkedBike(canvas, b.parts, 2.5).catch(() => choose.remove())
        row.append(choose)
      })
      parts.push(row)
    }
    if (m.sounds.length > 0) parts.push(h('div', { class: 'phone-sounds' }, ...m.sounds.map((s) => this.soundButton(s))))
    into.replaceChildren(...parts)

    const scenes: Scene[] = []
    for (const [kind, name] of [['splash', 'Splash'], ['logo', 'Logo']] as const) {
      const pictures = m.images.filter((i) => i.kind === kind && canShow(i)).slice(0, 3)
      pictures.forEach((picture, i) => scenes.push({ name: i === 0 ? name : `${name} ${i + 1}`, picture }))
    }
    this.scenes([...scenes, { name: 'Ride', picture: null }])
  }

  private soundButton(s: Sound): HTMLElement {
    const length = h('small')
    const b = button('phone-sound', '', () => {
      const again = this.tune?.button === b
      this.stopTune()
      if (again) return
      void loadSong(fileUrl(s.src)).then((song) => {
        if (this.closed) return
        this.stopTune()
        b.setAttribute('aria-pressed', 'true')
        this.tune = { button: b, playback: synth.play(song, { onEnd: () => this.stopTune() }) }
      }, () => (length.textContent = 'could not be read'))
    }, { 'aria-pressed': 'false' })
    b.append(h('span', { class: 'phone-play', 'aria-hidden': 'true' }), h('span', { text: s.role ? SOUND_ROLE[s.role] : 'Sound' }), length)
    b.title = `${s.name}${s.jars > 1 ? ` · in ${s.jars} mods` : ' · only in this mod'}`
    void loadSong(fileUrl(s.src)).then((song) => (length.textContent = clock(song.duration)), () => (length.textContent = 'could not be read'))
    return b
  }

  private stopTune(): void {
    this.tune?.playback.stop()
    this.tune?.button.setAttribute('aria-pressed', 'false')
    this.tune = null
  }

  /** Runs through the scenes once, the way the mod started, until someone picks one. */
  private scenes(list: Scene[]): void {
    this.tabs.replaceChildren(...list.map((s) => button('phone-tab', s.name, () => this.scene(s), { 'data-scene': s.name })))
    this.tabs.hidden = list.length < 2
    const run = (i: number) => {
      this.scene(list[i])
      if (i + 1 < list.length) this.timer = setTimeout(() => run(i + 1), SHOW_MS)
    }
    run(0)
  }

  private scene(s: Scene): void {
    clearTimeout(this.timer)
    const turn = ++this.turn
    this.ride?.stop()
    this.ride = null
    this.tabs.querySelectorAll<HTMLElement>('.phone-tab').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.scene === s.name)))
    if (s.picture !== null) {
      const { src, name, w, h: height } = s.picture
      this.caption.textContent = `${name}${w ? `, ${w}×${height} pixels` : ''}, as the phone showed it while loading.`
      this.glass.replaceChildren(img(src!, `${s.name}: ${name}`, 'phone-picture', () => undefined))
      return
    }
    this.caption.textContent = 'The game’s own demo rider on the pack’s first track, as it rode behind the menu.'
    const canvas = h('canvas', { width: SCREEN.w * SCREEN.zoom, height: SCREEN.h * SCREEN.zoom, class: 'phone-canvas', role: 'img', 'aria-label': 'The bike riding the pack’s first track' })
    void this.pack
      .catch(() => null)
      .then((pack) => BikeRide.create(canvas, this.bike, pack, SCREEN.zoom))
      .then((ride) => {
        if (turn !== this.turn || this.closed) return
        this.ride = ride
        const toggle = button('phone-pause', this.paused ? '▶' : '❚❚', () => {
          this.paused = !this.paused
          toggle.textContent = this.paused ? '▶' : '❚❚'
          toggle.setAttribute('aria-label', this.paused ? 'Ride' : 'Pause')
          if (this.paused) ride.stop()
          else ride.start()
        }, { 'aria-label': this.paused ? 'Ride' : 'Pause' })
        this.glass.replaceChildren(canvas, toggle)
        if (!this.paused) ride.start()
      })
      .catch((error: unknown) => {
        if (turn === this.turn) this.glass.replaceChildren(h('p', { class: 'phone-error', text: `No signal: ${error instanceof Error ? error.message : String(error)}` }))
      })
  }

  close(): void {
    this.closed = true
    clearTimeout(this.timer)
    this.ride?.stop()
    this.stopTune()
  }
}
