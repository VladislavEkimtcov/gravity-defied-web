// The Cartridge Museum: every track pack in the archive as a cartridge on a shelf, in halls, with an
// exhibit case per pack (box art, a phone running the mod, tracks, measurements, the mod's own art and
// sounds, contemporary posts, a curator's note) and a button that inserts it into the game.
import { engineFlags, parsePack, type Track } from '../editor/mrg.ts'
import {
  fetchExhibitPack,
  loadAssets,
  loadCatalog,
  loadFixes,
  loadNames,
  loadReviews,
  type Catalog,
  type Exhibit,
  type Fix,
  type ModAssets,
  type Review,
} from './catalog.ts'
import { drawParkedBike } from './bikeStage.ts'
import { button, h, img, type Child } from './dom.ts'
import { FILTERS, SIZES, SORTS, find, termsOf, total, type Filter, type SortKey } from './facets.ts'
import { COMMON, ExhibitPhone, canShow } from './phone.ts'
import { museumState } from './state.ts'
import './museum.css'

/** `ride`: inserting a cartridge plays it here. `host`: it becomes the pack of the server being set up. */
export type MuseumMode = 'ride' | 'host'

export interface MuseumHost {
  /** Load the pack into the game; `start` also starts riding that track (in host mode: makes it the server's track). */
  insert(exhibit: Exhibit, bytes: ArrayBuffer, restored: boolean, start: { level: number; track: number } | null): void
  /** The id of the exhibit in the game now (`<id>` or `<id>:restored`), or null. */
  activeId(): string | null
}

const SVG = 'http://www.w3.org/2000/svg'
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  return el
}

const HALL_INTRO: Record<string, string> = {
  all: 'Every distinct track pack in the archive, one cartridge each. Packs that hold the very same tracks under another file are shown as editions of one another.',
  featured: 'The packs the scene kept passing around: mirrored on the most sites, bundled into the most megapacks, and talked about the most on the forums.',
  codebrew: 'Where it started: the 2004 career by Codebrew Software, and the 100% Pro career that ships with this port.',
  garage: 'Mods that repainted the bike, the rider or both, one sprite sheet at a time. Every bike here is drawn from the mod’s own files by the game’s renderer; open one to see it ride.',
  splashes: 'The first thing a rider saw: splash screens and logos, drawn to fit a 176-pixel screen.',
  jukebox: 'Mods that brought music or sounds, all of it MIDI. Insert one and its tune plays in the game’s menus, as it did on the phone.',
  recovered: 'Packs no download site listed: they were only inside a mod’s JAR, some under a false name, some left behind when the mod replaced them.',
  code: 'Packs that came in JARs with rewritten game code: new menus, physics tweaks, translations or whole new modes.',
  motofan: 'Attachments from the forum.motofan.ru megathread, where Motorola owners traded .rar files from 2005 on.',
  gdtr: 'The gdtr.net track library, the English-speaking hub, catalogued with dates and difficulty.',
  dinedi: 'The dinedi.ru download catalogue, 2008–2012: mods with notes written by the people who uploaded them.',
  gdclub: 'gd-club.at.ua, the club site: members-only downloads, box art and a busy forum.',
  gdmod: 'The gdmod.ru builder shelf: over a thousand packs you could bake into your own JAR online.',
  giants: 'Packs with 300 tracks or more: megapacks, marathons and summed collections.',
  covers: 'Packs that came with box art: the thumbnails the download sites used to sell a mod at a glance.',
  restored: 'Packs with dead ends: finish flags past the end of the track, or a start behind it. Insert them as released, or play the restored copy.',
  talked: 'Packs people wrote about at the time: three or more posts or catalogue notes.',
}

const LEAGUES = ['Easy', 'Medium', 'Pro']
const PAGE = 96
const SEEN_KEY = 'gd_museum_seen'

const hue = (e: Exhibit) => parseInt(e.sha.slice(0, 6), 16) % 360
const nf = new Intl.NumberFormat('en')

/** The featured track's elevation as a little landscape. */
function profileArt(e: Exhibit, w = 160, hgt = 100): SVGSVGElement {
  const svg = s('svg', { viewBox: `0 0 ${w} ${hgt}`, preserveAspectRatio: 'none', class: 'cart-art', 'aria-hidden': 'true' })
  const hu = hue(e)
  const id = `g${e.id}`
  const defs = s('defs')
  const grad = s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 })
  grad.append(s('stop', { offset: 0, 'stop-color': `hsl(${hu} 55% 62%)` }), s('stop', { offset: 1, 'stop-color': `hsl(${(hu + 40) % 360} 60% 86%)` }))
  defs.append(grad)
  svg.append(defs, s('rect', { width: w, height: hgt, fill: `url(#${id})` }))
  const prof = e.profile || 'mmmmmmmm'
  const n = prof.length
  const pts = [...prof].map((c, i) => [(i / (n - 1)) * w, hgt * 0.88 - ((c.charCodeAt(0) - 97) / 25) * hgt * 0.62])
  const d = `M0 ${hgt} ` + pts.map(([x, y]) => `L${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') + ` L${w} ${hgt} Z`
  svg.append(s('path', { d, fill: `hsl(${hu} 35% 22%)` }))
  svg.append(s('path', { d: 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L'), fill: 'none', stroke: `hsl(${hu} 80% 85%)`, 'stroke-width': 1.5 }))
  const [fx, fy] = pts[n - 3]
  svg.append(s('path', { d: `M${fx - 6} ${fy} v-16 l9 4 l-9 4`, fill: '#f8f3e6', stroke: '#222', 'stroke-width': 0.8 }))
  return svg
}

/** A track's shape as the game rides it: the kept points, scaled into a strip. */
function trackArt(t: Track, w = 120, hgt = 28): SVGSVGElement {
  const svg = s('svg', { viewBox: `0 0 ${w} ${hgt}`, class: 'track-art', 'aria-hidden': 'true' })
  const { kept } = engineFlags(t)
  const pts = kept.map((i) => t.points[i])
  if (pts.length < 2) return svg
  const step = Math.max(1, Math.floor(pts.length / 80))
  const sample = pts.filter((_, i) => i % step === 0 || i === pts.length - 1)
  const xs = sample.map((p) => p[0])
  const ys = sample.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const sx = (w - 2) / Math.max(1, x1 - x0)
  const sy = Math.min((hgt - 4) / Math.max(1, y1 - y0), sx * 4)
  const midY = (y0 + y1) / 2
  const line = sample.map(([x, y]) => `${(1 + (x - x0) * sx).toFixed(1)} ${(hgt / 2 - (y - midY) * sy).toFixed(1)}`).join(' L')
  svg.append(s('path', { d: `M${line}`, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }))
  return svg
}

/** Track names are Latin-1 in the file; many packs wrote them in Windows-1251. */
const cp1251 = new TextDecoder('windows-1251')
function trackName(name: string): string {
  const bytes = Uint8Array.from(name, (c) => c.charCodeAt(0) & 0xff)
  return bytes.some((b) => b >= 0x80) ? cp1251.decode(bytes) : name
}

/** What the repairs did, by the codes of fixes.json. */
const FIX_TEXT: Record<Fix[2], string> = {
  finish: 'finish flag moved back onto the track',
  start: 'start moved back onto the track',
  swapped: 'start and finish put the right way round',
  points: 'number of points corrected',
  dropped: 'could not be saved',
  league: 'this league was empty, so it was given another league’s tracks',
  directory: 'list of tracks rebuilt',
}

const plural = (n: number, one: string, many = `${one}s`) => `${nf.format(n)} ${n === 1 ? one : many}`

export class CartridgeMuseum {
  private readonly root: HTMLDivElement
  private readonly shelf: HTMLDivElement
  private readonly hallNav: HTMLElement
  private readonly intro: HTMLElement
  private readonly search: HTMLInputElement
  private readonly sort: HTMLSelectElement
  private readonly countEl: HTMLElement
  private readonly filterBar: HTMLElement
  private readonly site: HTMLSelectElement
  private readonly year: HTMLSelectElement
  private readonly size: HTMLSelectElement
  private readonly clear: HTMLButtonElement
  private readonly bikeObserver: IntersectionObserver
  private readonly bikesToDraw = new Map<Element, () => void>()
  private phone: ExhibitPhone | null = null
  private readonly caseEl: HTMLDivElement
  private readonly sentinel: HTMLDivElement
  private readonly observer: IntersectionObserver
  private catalog: Catalog | null = null
  private names: Record<string, string> | null = null
  private hall = 'featured'
  private sortKey: SortKey = 'fame'
  private filters = new Set<Filter>()
  private results: Exhibit[] = []
  private shown = 0
  private current: Exhibit | null = null
  private seen: Set<string>
  private lastFocus: Element | null = null

  private readonly host: MuseumHost
  private mode: MuseumMode = 'ride'
  private readonly modeLine: HTMLElement

  constructor(parent: HTMLElement, host: MuseumHost) {
    this.host = host
    try {
      this.seen = new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[])
    } catch {
      this.seen = new Set()
    }
    this.search = h('input', { type: 'search', class: 'museum-search', placeholder: 'Search titles, authors, tracks, “custom bike”, “music”…', 'aria-label': 'Search the museum' })
    this.sort = h('select', { class: 'museum-sort', 'aria-label': 'Sort' }, ...SORTS.map(([k, label]) => h('option', { value: k, text: label })))
    const close = h('button', { type: 'button', class: 'museum-close', 'aria-label': 'Leave the museum', text: '×' })
    this.hallNav = h('nav', { class: 'museum-halls', 'aria-label': 'Halls' })
    this.intro = h('p', { class: 'museum-intro' })
    this.countEl = h('span', { class: 'museum-count' })
    this.filterBar = h('div', { class: 'museum-filters' })
    this.site = h('select', { class: 'museum-sort', 'aria-label': 'Source' }, h('option', { value: '', text: 'Any source' }))
    this.year = h('select', { class: 'museum-sort', 'aria-label': 'Year' }, h('option', { value: '', text: 'Any year' }))
    this.size = h('select', { class: 'museum-sort', 'aria-label': 'Size' }, ...SIZES.map(([value, text]) => h('option', { value, text })))
    this.clear = button('museum-chip is-clear', 'Clear filters', () => this.clearFilters())
    this.shelf = h('div', { class: 'museum-shelf', role: 'list' })
    this.sentinel = h('div', { class: 'museum-sentinel' })
    this.modeLine = h('p', { class: 'museum-mode', hidden: true, text: 'Picking a cartridge for your server: every rider who joins gets its tracks.' })
    this.caseEl = h('div', { class: 'museum-case', hidden: true, role: 'dialog', 'aria-modal': 'true' })
    this.root = h(
      'div',
      { class: 'museum', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Cartridge Museum' },
      h(
        'header',
        { class: 'museum-head' },
        h('div', { class: 'museum-brand' }, h('span', { class: 'museum-kicker', text: 'Gravity Defied · the archive' }), h('h1', { text: 'Cartridge Museum' }), this.modeLine),
        h('div', { class: 'museum-tools' }, this.search, this.sort, close),
      ),
      this.hallNav,
      h('section', { class: 'museum-hallhead' }, this.intro, this.filterBar, h('div', { class: 'museum-filterrow' }, h('div', { class: 'museum-selects' }, this.site, this.year, this.size, this.clear), this.countEl)),
      h('div', { class: 'museum-scroll' }, this.shelf, this.sentinel),
      this.caseEl,
    )
    parent.append(this.root)

    for (const { name, filters } of FILTERS) {
      const group = h('div', { class: 'museum-filtergroup', role: 'group', 'aria-label': name }, h('span', { class: 'museum-filtername', text: name }))
      for (const [f, label] of filters) {
        const b = button('museum-chip', label, () => {
          if (this.filters.has(f)) this.filters.delete(f)
          else this.filters.add(f)
          b.setAttribute('aria-pressed', String(this.filters.has(f)))
          this.refresh()
        }, { 'aria-pressed': 'false' })
        group.append(b)
      }
      this.filterBar.append(group)
    }
    for (const select of [this.site, this.year, this.size]) select.addEventListener('change', () => this.refresh())
    close.addEventListener('click', () => this.close())
    let timer: ReturnType<typeof setTimeout> | undefined
    this.search.addEventListener('input', () => {
      if (this.names === null) void loadNames().then((n) => ((this.names = n), this.refresh()))
      clearTimeout(timer)
      timer = setTimeout(() => this.refresh(), 120)
    })
    this.sort.addEventListener('change', () => {
      this.sortKey = this.sort.value as SortKey
      this.refresh()
    })
    this.root.addEventListener('keydown', (ev) => this.onKey(ev))
    this.observer = new IntersectionObserver((entries) => {
      if (entries.some((x) => x.isIntersecting)) this.renderMore()
    }, { root: this.root.querySelector('.museum-scroll'), rootMargin: '600px' })
    this.observer.observe(this.sentinel)
    // Bikes are put together from eight pictures each: only for the cartridges in sight.
    this.bikeObserver = new IntersectionObserver((entries) => {
      for (const x of entries) {
        if (!x.isIntersecting) continue
        this.bikesToDraw.get(x.target)?.()
        this.bikesToDraw.delete(x.target)
        this.bikeObserver.unobserve(x.target)
      }
    }, { root: this.root.querySelector('.museum-scroll'), rootMargin: '200px' })
  }

  private clearFilters(): void {
    this.filters.clear()
    this.filterBar.querySelectorAll('.museum-chip').forEach((b) => b.setAttribute('aria-pressed', 'false'))
    this.site.value = ''
    this.year.value = ''
    this.size.value = ''
    this.refresh()
  }

  static isOpen(): boolean {
    return museumState.open
  }

  async open(mode: MuseumMode = 'ride'): Promise<void> {
    this.mode = mode
    this.modeLine.hidden = mode !== 'host'
    this.lastFocus = document.activeElement
    this.root.hidden = false
    museumState.open = true
    if (this.catalog === null) {
      this.shelf.replaceChildren(h('p', { class: 'museum-loading', text: 'Opening the doors…' }))
      try {
        this.catalog = await loadCatalog()
      } catch (error) {
        this.shelf.replaceChildren(h('p', { class: 'museum-loading', text: `The museum could not open: ${error instanceof Error ? error.message : String(error)}` }))
        return
      }
      this.buildHalls()
    }
    this.refresh()
    this.search.focus({ preventScroll: true })
  }

  close(): void {
    this.closeCase()
    this.root.hidden = true
    museumState.open = false
    if (this.lastFocus instanceof HTMLElement) this.lastFocus.blur()
  }

  private onKey(ev: KeyboardEvent): void {
    ev.stopPropagation()
    if (ev.key === 'Escape') {
      ev.preventDefault()
      if (!this.caseEl.hidden) this.closeCase()
      else this.close()
      return
    }
    if (!this.caseEl.hidden && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !(ev.target instanceof HTMLInputElement)) {
      ev.preventDefault()
      const i = this.results.indexOf(this.current!)
      const next = this.results[i + (ev.key === 'ArrowLeft' ? -1 : 1)]
      if (next) void this.openCase(next)
      return
    }
    if (ev.key === '/' && document.activeElement !== this.search && this.caseEl.hidden) {
      ev.preventDefault()
      this.search.focus()
    }
  }

  private buildHalls(): void {
    const cat = this.catalog!
    const halls = [{ id: 'all', name: 'All exhibits', count: cat.exhibits.length }, ...cat.halls]
    const order = ['featured', 'codebrew', 'all', 'garage', 'splashes', 'jukebox', 'covers', 'talked', 'code', 'recovered', 'restored', 'giants', 'motofan', 'gdtr', 'dinedi', 'gdclub', 'gdmod']
    halls.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    for (const hall of halls) {
      const b = h('button', { type: 'button', class: 'museum-hall', 'data-hall': hall.id }, h('span', { text: hall.name }), h('small', { text: nf.format(hall.count) }))
      b.addEventListener('click', () => {
        this.hall = hall.id
        this.refresh()
      })
      this.hallNav.append(b)
    }
    const sites = new Map<string, number>()
    const years = new Map<string, number>()
    for (const e of cat.exhibits) {
      for (const x of e.sites) sites.set(x, (sites.get(x) ?? 0) + 1)
      const y = String(e.year ?? 'undated')
      years.set(y, (years.get(y) ?? 0) + 1)
    }
    this.site.append(...[...sites].sort((a, b) => b[1] - a[1]).map(([x, n]) => h('option', { value: x, text: `${x} (${nf.format(n)})` })))
    this.year.append(...[...years].sort(([a], [b]) => a.localeCompare(b)).map(([y, n]) => h('option', { value: y, text: `${y === 'undated' ? 'Undated' : y} (${nf.format(n)})` })))
  }

  private refresh(): void {
    const cat = this.catalog
    if (cat === null) return
    this.hallNav.querySelectorAll<HTMLElement>('.museum-hall').forEach((b) => b.setAttribute('aria-current', String(b.dataset.hall === this.hall)))
    const hallName = this.hall === 'all' ? 'All exhibits' : (cat.halls.find((x) => x.id === this.hall)?.name ?? '')
    this.intro.replaceChildren(h('strong', { text: hallName }), ' ', HALL_INTRO[this.hall] ?? '')
    const terms = termsOf(this.search.value)
    const searching = terms.length > 0
    this.results = find(cat.exhibits, { hall: this.hall, terms, filters: this.filters, site: this.site.value, year: this.year.value, size: this.size.value, sort: this.sortKey }, this.names)
    this.clear.hidden = this.filters.size === 0 && this.site.value === '' && this.year.value === '' && this.size.value === ''
    this.bikesToDraw.clear()
    this.bikeObserver.disconnect()
    this.countEl.textContent = searching ? `${nf.format(this.results.length)} found in all halls` : `${nf.format(this.results.length)} cartridges`
    this.shelf.replaceChildren()
    this.shown = 0
    if (this.results.length === 0) this.shelf.append(h('p', { class: 'museum-loading', text: 'Nothing on these shelves matches.' }))
    this.renderMore()
    this.root.querySelector('.museum-scroll')?.scrollTo({ top: 0 })
  }

  private renderMore(): void {
    const next = this.results.slice(this.shown, this.shown + PAGE)
    this.shown += next.length
    for (const e of next) this.shelf.append(this.cartridge(e))
  }

  private cartridge(e: Exhibit, big = false): HTMLElement {
    const label = h('span', { class: 'cart-label' })
    const fallback = () => label.replaceChildren(profileArt(e), badges)
    const badges = h('span', { class: 'cart-badges' })
    if (e.halls.includes('featured')) badges.append(h('span', { class: 'cart-badge is-star', title: 'Featured: widely recognised', text: '★' }))
    if (e.reviews > 0) badges.append(h('span', { class: 'cart-badge', title: `${e.reviews} contemporary posts`, text: `“${e.reviews}”` }))
    if (e.assets && e.assets.bikes > 0) badges.append(h('span', { class: 'cart-badge', title: plural(e.assets.bikes, 'custom bike'), text: e.assets.bikes > 1 ? `${e.assets.bikes} bikes` : 'bike' }))
    if (e.assets && e.assets.images > 0) badges.append(h('span', { class: 'cart-badge', title: plural(e.assets.images, 'picture of its own', 'pictures of its own'), text: '▣' }))
    if (e.assets && e.assets.sounds > 0) badges.append(h('span', { class: 'cart-badge', title: 'Its own music or sounds', text: '♪' }))
    if (e.assets && e.assets.classes >= 3) badges.append(h('span', { class: 'cart-badge', title: `${e.assets.classes} rewritten code files`, text: '⚙' }))
    if (e.restored !== null) badges.append(h('span', { class: 'cart-badge', title: `A restored copy is here too: ${this.restoration(e)}`, text: '↺' }))
    const bike = e.assets?.bike ?? null
    const showBike = () => {
      if (bike === null) return fallback()
      const canvas = h('canvas', { class: 'cart-bike', width: big ? 480 : 320, height: big ? 420 : 264, role: 'img', 'aria-label': 'The mod’s bike and rider' })
      const paper = h('span', { class: 'cart-paper' }, canvas)
      label.replaceChildren(paper, badges)
      const draw = () => void drawParkedBike(canvas, bike, big ? 6 : 4).catch(fallback)
      if (big) return draw()
      this.bikesToDraw.set(canvas, draw)
      this.bikeObserver.observe(canvas)
    }
    // Each hall puts its own subject on the label: bikes in the garage, screens in the splash gallery.
    const pictures = (this.hall === 'splashes' ? [e.assets?.label, e.cover] : [e.cover, e.assets?.label]).filter((x): x is string => typeof x === 'string')
    const showPicture = () => {
      const next = pictures.shift()
      if (next === undefined) showBike()
      else label.replaceChildren(img(next, '', 'cart-cover', showPicture), badges)
    }
    if (this.hall === 'garage' && !big) showBike()
    else showPicture()
    const active = this.host.activeId()?.split(':')[0] === e.id
    const shell = h(
      'span',
      { class: 'cart-shell' },
      h('span', { class: 'cart-grip', 'aria-hidden': 'true' }),
      label,
      h('span', { class: 'cart-title', text: e.title }),
      h('span', { class: 'cart-meta', text: `${e.year ?? '—'} · ${e.counts.join('/')}` }),
      active ? h('span', { class: 'cart-stamp', text: 'In the slot' }) : this.seen.has(e.id) && !big ? h('span', { class: 'cart-stamp is-seen', text: 'Visited' }) : null,
      e.original !== null ? h('span', { class: 'cart-restored', title: `The original file does not load: this is a restored copy, ${this.restoration(e)}`, text: 'Restored copy' }) : null,
    )
    if (big) return h('div', { class: 'cart is-big', style: `--hue:${hue(e)}` }, shell)
    const b = h('button', { type: 'button', class: 'cart', role: 'listitem', style: `--hue:${hue(e)}`, 'aria-label': `${e.title}, ${e.year ?? 'undated'}, ${total(e)} tracks` }, shell)
    b.addEventListener('click', () => void this.openCase(e))
    return b
  }

  /** What the restored copy of a pack mends, in words. */
  private restoration(e: Exhibit): string {
    const parts = [e.mended ? `${plural(e.mended, 'track')} mended` : null, e.dropped ? `${plural(e.dropped, 'track')} beyond repair left out` : null].filter(Boolean)
    return parts.join(', ') || plural(e.fixes, 'repair')
  }

  // ---------------------------------------------------------------------------------------------
  // The exhibit case.

  private closeCase(): void {
    this.phone?.close()
    this.phone = null
    this.caseEl.hidden = true
    this.caseEl.replaceChildren()
    this.current = null
  }

  private async openCase(e: Exhibit): Promise<void> {
    this.phone?.close()
    this.current = e
    this.seen.add(e.id)
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...this.seen]))
    } catch {
      // storage unavailable
    }
    const hasRestored = e.restored !== null
    let useRestored = false
    const insertBtn = h('button', { type: 'button', class: 'museum-insert', text: this.mode === 'host' ? 'Put on the server' : 'Insert cartridge' })
    const status = h('p', { class: 'museum-status', role: 'status' })
    const insert = async (start: { level: number; track: number } | null) => {
      insertBtn.disabled = true
      status.textContent = 'Loading…'
      try {
        const bytes = await fetchExhibitPack(e, useRestored)
        this.host.insert(e, bytes, useRestored, start)
        this.close()
      } catch (error) {
        status.textContent = `Could not load the pack: ${error instanceof Error ? error.message : String(error)}`
        insertBtn.disabled = false
      }
    }
    insertBtn.addEventListener('click', () => void insert(null))

    const variant = hasRestored
      ? (() => {
          const box = h('fieldset', { class: 'museum-variant' }, h('legend', { text: 'Which copy' }))
          for (const [val, label] of [
            ['0', 'As released'],
            ['1', `Restored (${this.restoration(e)})`],
          ]) {
            const input = h('input', { type: 'radio', name: `variant-${e.id}`, value: val, checked: val === '0' })
            input.addEventListener('change', () => {
              useRestored = input.value === '1'
              void this.fillTracks(e, tracksSec, useRestored, ride)
            })
            box.append(h('label', {}, input, ` ${label}`))
          }
          box.append(h('p', { class: 'museum-fine', text: 'As released, some tracks finish past their end or start behind it: a dead end the game can fix from the pause menu. The restored copy moves those flags; the track list marks each one it mends.' }))
          return box
        })()
      : e.original !== null
        ? h('p', { class: 'museum-restored', text: `Restored copy: the original file does not load in the game. ${this.restoration(e)}.` })
        : null

    const ride = (level: number, track: number) => void insert({ level, track })
    const active = this.host.activeId()?.split(':')[0] === e.id
    const i = this.results.indexOf(e)
    const prev = h('button', { type: 'button', class: 'museum-nav', 'aria-label': 'Previous exhibit', text: '‹', disabled: i <= 0 })
    const next = h('button', { type: 'button', class: 'museum-nav', 'aria-label': 'Next exhibit', text: '›', disabled: i < 0 || i >= this.results.length - 1 })
    prev.addEventListener('click', () => this.results[i - 1] && void this.openCase(this.results[i - 1]))
    next.addEventListener('click', () => this.results[i + 1] && void this.openCase(this.results[i + 1]))
    const close = h('button', { type: 'button', class: 'museum-close', 'aria-label': 'Back to the shelves', text: '×' })
    close.addEventListener('click', () => this.closeCase())

    const facts = h('dl', { class: 'museum-facts' })
    const fact = (k: string, v: Child) => v && facts.append(h('dt', { text: k }), h('dd', {}, v))
    fact('Made by', e.authors.join(', ') || 'unknown')
    fact('Tracks', `${total(e)} — ${e.counts.map((c, l) => `${c} ${LEAGUES[l]}`).join(' · ')}`)
    fact('First seen', [e.date ?? e.year ?? 'undated', e.firstSeen].filter(Boolean).join(' · '))
    fact('Carried by', e.collections.length ? `${e.collections.join('; ')}${e.compilers.length ? ` (compiled by ${e.compilers.join(', ')})` : ''}` : e.compilers.length ? e.compilers.join(', ') : null)
    fact('Found on', e.sites.join(', '))
    fact('Copies', `${e.copies} in the archive${e.editions > 1 ? ` · ${e.editions} editions of the same tracks` : ''}`)
    if (e.redressed) fact('A new look for', 'Codebrew’s own tracks: this mod changed the art or the sounds and kept the 2004 career')
    if (e.restored !== null || e.original !== null) fact('Restoration', this.restoration(e))
    if (e.disguise) fact('Hidden as', `${e.disguise}, so that nobody would find the tracks in the JAR`)
    if (e.assets && e.assets.bikes > 0) fact('Bikes', `${plural(e.assets.bikes, 'custom bike')}${e.assets.bikeCount !== undefined && e.assets.bikeCount > 1 ? `; ${e.assets.bikeCount} mods rode the one shown` : ''}`)
    if (e.downloads) fact('Downloads', `${nf.format(e.downloads)} on forum.motofan.ru`)

    const tracksSec = h('section', { class: 'museum-sec' }, h('h3', { text: 'The tracks' }), h('p', { class: 'museum-loading', text: 'Reading the cartridge…' }))
    const voices = h('section', { class: 'museum-sec' }, h('h3', { text: 'Contemporary voices' }), h('p', { class: 'museum-loading', text: '…' }))
    const pack = fetchExhibitPack(e, false)
    pack.catch(() => undefined)
    const phone = new ExhibitPhone(pack)
    this.phone = phone
    const assetSec = h('section', { class: 'museum-sec', hidden: !e.assets })
    const sources = e.pages.length
      ? h('section', { class: 'museum-sec' }, h('h3', { text: 'Sources' }), h('ul', { class: 'museum-links' }, ...e.pages.map((p) => h('li', {}, h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', text: p.site }), ` — ${p.url}`))))
      : null

    const st = e.stats
    const ref = e.id === 'original' ? null : this.catalog?.exhibits.find((x) => x.id === 'original')
    const stat = (v: string, k: string) => h('div', { class: 'museum-stat' }, h('b', { text: v }), h('span', { text: k }))
    const stats = h(
      'section',
      { class: 'museum-sec' },
      h('h3', { text: 'Measurements' }),
      h(
        'div',
        { class: 'museum-stats' },
        stat(nf.format(st.length), 'median track length'),
        stat(nf.format(st.longest), 'longest track'),
        stat(nf.format(st.height), 'median height range'),
        stat(`${st.steep}°`, 'steepest slope'),
        stat(String(st.spikes), 'cliff segments per track'),
        stat(nf.format(st.points), 'points ridden'),
      ),
      h('p', { class: 'museum-fine', text: `Lengths in track units, from start flag to finish${ref ? `; for scale, the 2004 original’s median track is ${nf.format(ref.stats.length)} long and its steepest slope ${ref.stats.steep}°` : ''}. The label art shows “${e.featured}”, the pack’s steepest-looking track.` }),
    )

    const note = h(
      'section',
      { class: 'museum-sec museum-note' },
      h('h3', { text: 'Curator’s note' }),
      e.note !== null
        ? h('div', {}, h('p', { text: e.note.text }), e.note.by ? h('p', { class: 'museum-fine', text: `— ${e.note.by}` }) : null)
        : h('p', { class: 'museum-fine', text: 'Not written yet. This exhibit is waiting for its curator.' }),
    )

    this.caseEl.replaceChildren(
      h(
        'div',
        { class: 'museum-case-inner', style: `--hue:${hue(e)}` },
        h('div', { class: 'museum-case-bar' }, prev, next, h('span', { class: 'museum-fine', text: i >= 0 ? `${i + 1} of ${this.results.length}` : '' }), close),
        h(
          'div',
          { class: 'museum-case-grid' },
          h(
            'aside',
            { class: 'museum-plinth' },
            this.cartridge(e, true),
            ...e.covers.map((c) => img(c, 'Other box art', 'museum-altcover', () => undefined)),
            ...e.collectionCovers.map((c) => h('figure', { class: 'museum-collcover' }, img(c.src, '', 'museum-altcover', () => undefined), h('figcaption', { class: 'museum-fine', text: `Box art of ${c.title}, a collection that carried it` }))),
            insertBtn,
            active ? h('p', { class: 'museum-fine', text: this.mode === 'host' ? 'Your server will run this cartridge.' : 'This cartridge is in the game now.' }) : null,
            variant,
            status,
          ),
          h(
            'div',
            { class: 'museum-placard' },
            h('p', { class: 'museum-kicker', text: [e.year, e.firstSeen].filter(Boolean).join(' · ') }),
            h('h2', { text: e.title }),
            e.aka.length ? h('p', { class: 'museum-aka', text: `Also known as ${e.aka.join(' · ')}` }) : null,
            facts,
            phone.el,
            note,
            tracksSec,
            stats,
            assetSec,
            voices,
            sources,
          ),
        ),
      ),
    )
    this.caseEl.hidden = false
    this.caseEl.scrollTop = 0
    insertBtn.focus({ preventScroll: true })

    void this.fillTracks(e, tracksSec, false, ride)
    void loadReviews().then((r) => this.current === e && this.fillVoices(voices, r[e.id] ?? []), () => voices.replaceChildren())
    if (!e.assets) phone.show([], null)
    else {
      void loadAssets().then((a) => {
        if (this.current !== e) return
        phone.show(a[e.id] ?? [], e.assets!.label)
        this.fillAssets(assetSec, a[e.id] ?? [])
      }, () => {
        phone.show([], null)
        assetSec.hidden = true
      })
    }
  }

  private async fillTracks(e: Exhibit, sec: HTMLElement, restored: boolean, ride: (level: number, track: number) => void): Promise<void> {
    sec.dataset.restored = String(restored)
    let levels: Track[][]
    let fixes: Fix[] = []
    try {
      const [bytes, allFixes] = await Promise.all([fetchExhibitPack(e, restored), e.restored !== null || e.original !== null ? loadFixes().catch(() => null) : null])
      fixes = allFixes?.[e.id] ?? []
      levels = parsePack(new Uint8Array(bytes)).pack.levels
    } catch (error) {
      sec.replaceChildren(h('h3', { text: 'The tracks' }), h('p', { class: 'museum-fine', text: `Could not read the cartridge: ${error instanceof Error ? error.message : String(error)}` }))
      return
    }
    if (this.current !== e || sec.dataset.restored === String(!restored)) return
    // The file on show is the restored one when the original does not load, or when the visitor picked it.
    const mended = restored || e.original !== null
    const fixesOf = (level: number, track: number) => fixes.filter((f) => f[0] === level && f[1] >= 0 && f[mended ? 3 : 1] === track)
    const cols = h('div', { class: 'museum-leagues' })
    levels.forEach((tracks, level) => {
      const list = h('ol', { class: 'museum-tracklist' })
      const add = (from: number, to: number) => {
        for (let i = from; i < Math.min(to, tracks.length); ++i) {
          const b = h('button', { type: 'button', class: 'museum-track', title: this.mode === 'host' ? 'Put on the server, starting with this track' : 'Insert and ride this track' }, trackArt(tracks[i]), h('span', { text: trackName(tracks[i].name) || `Track ${i + 1}` }))
          const done = fixesOf(level, i)
          if (done.length > 0) {
            const what = done.map((f) => FIX_TEXT[f[2]]).join('; ')
            const lost = done.some((f) => f[2] === 'dropped')
            b.title = `${mended ? 'Restored' : lost ? 'Broken, and not in the restored copy' : 'Mended in the restored copy'}: ${what}. ${b.title}`
            b.append(h('span', { class: `track-fix${mended ? ' is-mended' : ''}`, text: mended ? 'restored' : lost ? 'lost' : 'broken' }))
          }
          b.addEventListener('click', () => ride(level, i))
          list.append(h('li', {}, b))
        }
      }
      add(0, 40)
      const col = h('div', { class: 'museum-league' }, h('h4', { text: `${LEAGUES[level]} · ${tracks.length}` }), list)
      const lost = mended ? fixes.filter((f) => f[0] === level && f[2] === 'dropped').length : 0
      const whole = fixes.filter((f) => f[0] === level && f[1] < 0).map((f) => FIX_TEXT[f[2]])
      if (lost > 0) whole.push(`${plural(lost, 'track')} in the original file could not be saved`)
      if (whole.length > 0) list.before(h('p', { class: 'museum-fine', text: `Restoration: ${whole.join('; ')}.` }))
      if (tracks.length > 40) {
        const more = h('button', { type: 'button', class: 'museum-chip', text: `Show all ${tracks.length}` })
        more.addEventListener('click', () => {
          add(40, tracks.length)
          more.remove()
        })
        col.append(more)
      }
      cols.append(col)
    })
    const marks = fixes.length === 0 ? null : h('p', { class: 'museum-fine', text: mended ? 'Tracks marked “restored” were mended for the museum; hold the pointer over one to see what was done.' : 'Tracks marked “broken” are as they were released. The restored copy mends them.' })
    sec.replaceChildren(h('h3', { text: 'The tracks' }), h('p', { class: 'museum-fine', text: this.mode === 'host' ? 'Pick a track to put the cartridge on your server and start the match there.' : 'Pick a track to insert the cartridge and ride it.' }), marks ?? '', cols)
  }

  private fillVoices(sec: HTMLElement, reviews: Review[]): void {
    const KIND: Record<Review['kind'], string> = { release: 'Release post', reply: 'Reply', mention: 'Mentioned by name', catalog: 'Catalogue note' }
    if (reviews.length === 0) {
      sec.replaceChildren(h('h3', { text: 'Contemporary voices' }), h('p', { class: 'museum-fine', text: 'Nobody in the archived forums wrote about this one by name.' }))
      return
    }
    sec.replaceChildren(
      h('h3', { text: 'Contemporary voices' }),
      h('p', { class: 'museum-fine', text: 'Posts from the time, as written. Mentions are matched by the pack’s name, so a few may be about a namesake.' }),
      ...reviews.map((r) =>
        h(
          'blockquote',
          { class: `museum-quote is-${r.kind}` },
          h('p', { text: r.text }),
          h(
            'footer',
            {},
            h('span', { class: 'museum-quote-kind', text: KIND[r.kind] + (r.via ? ` “${r.via}”` : '') }),
            ' ',
            [r.author, r.when ?? r.date].filter(Boolean).join(', '),
            ' — ',
            r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer', text: `${r.forum}${r.thread && r.thread !== 'catalog entry' ? `: ${r.thread}` : ''}` }) : r.forum,
          ),
        ),
      ),
    )
  }

  private fillAssets(sec: HTMLElement, mods: ModAssets[]): void {
    if (mods.length === 0) {
      sec.hidden = true
      return
    }
    const KIND: Record<string, string> = { splash: 'Splash screen', logo: 'Logo', icon: 'Icon', background: 'Backdrop', menu: 'Menu art', skin: 'Sprite sheet', raster: 'Menu pattern', font: 'Font', other: 'Picture' }
    const figure = (a: ModAssets['images'][number]) => {
      const missing = (text: string) => h('span', { class: 'museum-asset-missing', text })
      const pic: HTMLElement = a.withheld ? missing(a.withheld === 'nude' ? 'left out: a nude' : 'left out: a photo of a private person') : canShow(a) ? img(a.src, `${KIND[a.kind] ?? a.kind}: ${a.name}`, 'museum-asset-img', () => pic.replaceWith(missing('could not be loaded'))) : missing('damaged file')
      const shared = a.jars > COMMON ? `builder stock, in ${a.jars} mods` : a.jars > 1 ? `in ${a.jars} mods` : 'only here'
      return h('figure', { class: 'museum-asset' }, pic, h('figcaption', { text: `${KIND[a.kind] ?? a.kind} · ${a.name}${a.w ? ` · ${a.w}×${a.h}` : ''} · ${shared}` }))
    }
    const block = (m: ModAssets) => {
      const art = m.images.filter((i) => i.kind !== 'skin')
      const sheets = m.images.filter((i) => i.kind === 'skin')
      return h(
        'div',
        { class: 'museum-mod' },
        h('h4', { text: [m.midlet ?? m.found[0].jar, m.version && `v${m.version}`, m.vendor && `by ${m.vendor}`].filter(Boolean).join(' ') }),
        h('p', { class: 'museum-fine', text: m.found.map((f) => `${f.jar} (${f.site})`).join(' · ') }),
        m.about ? h('p', { text: m.about }) : null,
        art.length > 0 ? h('div', { class: 'museum-assets' }, ...art.map(figure)) : null,
        sheets.length > 0 ? h('details', { class: 'museum-more' }, h('summary', { text: `Bike and rider sprite sheets (${sheets.length})` }), h('div', { class: 'museum-assets' }, ...sheets.map(figure))) : null,
        m.readme ? h('details', { class: 'museum-more' }, h('summary', { text: 'Readme' }), h('pre', { class: 'museum-readme', text: m.readme })) : null,
        m.classes > 0 ? h('p', { class: 'museum-fine', text: `${plural(m.classes, 'code file')} of its own, found in no more than one other JAR` }) : null,
      )
    }
    const FIRST = 3
    const rest = mods.slice(FIRST)
    sec.hidden = false
    sec.replaceChildren(
      h('h3', { text: 'Inside the JAR' }),
      h('p', { class: 'museum-fine', text: `What ${mods.length === 1 ? 'the mod that carried this pack' : `the ${mods.length} mods that carried this pack`} changed from the original game.` }),
      ...mods.slice(0, FIRST).map(block),
      rest.length > 0 ? h('details', { class: 'museum-more' }, h('summary', { text: `${plural(rest.length, 'more mod')} with these tracks` }), ...rest.map(block)) : '',
    )
  }
}
