// The Cartridge Museum: every track pack in the archive as a cartridge on a shelf, in halls, with an
// exhibit case per pack (box art, tracks, measurements, unique assets, contemporary posts, a curator's
// note) and a button that inserts it into the game.
import { engineFlags, parsePack, type Track } from '../editor/mrg.ts'
import {
  fetchExhibitPack,
  fileUrl,
  loadAssets,
  loadCatalog,
  loadNames,
  loadReviews,
  type Catalog,
  type Exhibit,
  type ModAssets,
  type Review,
} from './catalog.ts'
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

type Child = Node | string | null | undefined | false
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | number | boolean | null | undefined> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue
    if (k === 'class') el.className = String(v)
    else if (k === 'text') el.textContent = String(v)
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c)
  return el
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
  assets: 'Mods that brought more than tracks: their own splash screens, logos, bike and rider skins, or ringtone-grade music.',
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

type SortKey = 'fame' | 'oldest' | 'newest' | 'most' | 'fewest' | 'steep' | 'talked' | 'title'
const SORTS: [SortKey, string][] = [
  ['fame', 'Most recognised'],
  ['oldest', 'Oldest first'],
  ['newest', 'Newest first'],
  ['most', 'Most tracks'],
  ['fewest', 'Fewest tracks'],
  ['steep', 'Steepest'],
  ['talked', 'Most talked about'],
  ['title', 'Title A–Z'],
]
type Filter = 'cover' | 'reviews' | 'assets' | 'restored'
const FILTERS: [Filter, string][] = [
  ['cover', 'Box art'],
  ['reviews', 'Contemporary posts'],
  ['assets', 'Unique assets'],
  ['restored', 'Restored'],
]
const LEAGUES = ['Easy', 'Medium', 'Pro']
const PAGE = 96
const SEEN_KEY = 'gd_museum_seen'

const total = (e: Exhibit) => e.counts[0] + e.counts[1] + e.counts[2]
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

function img(src: string, alt: string, cls: string, onFail: () => void): HTMLImageElement {
  const el = h('img', { src: fileUrl(src), alt, class: cls, loading: 'lazy', decoding: 'async' })
  el.addEventListener('error', onFail, { once: true })
  return el
}

export class CartridgeMuseum {
  private readonly root: HTMLDivElement
  private readonly shelf: HTMLDivElement
  private readonly hallNav: HTMLElement
  private readonly intro: HTMLElement
  private readonly search: HTMLInputElement
  private readonly sort: HTMLSelectElement
  private readonly countEl: HTMLElement
  private readonly filterBar: HTMLElement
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
    this.search = h('input', { type: 'search', class: 'museum-search', placeholder: 'Search titles, authors, track names, years…', 'aria-label': 'Search the museum' })
    this.sort = h('select', { class: 'museum-sort', 'aria-label': 'Sort' }, ...SORTS.map(([k, label]) => h('option', { value: k, text: label })))
    const close = h('button', { type: 'button', class: 'museum-close', 'aria-label': 'Leave the museum', text: '×' })
    this.hallNav = h('nav', { class: 'museum-halls', 'aria-label': 'Halls' })
    this.intro = h('p', { class: 'museum-intro' })
    this.countEl = h('span', { class: 'museum-count' })
    this.filterBar = h('div', { class: 'museum-filters' })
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
      h('section', { class: 'museum-hallhead' }, this.intro, h('div', { class: 'museum-filterrow' }, this.filterBar, this.countEl)),
      h('div', { class: 'museum-scroll' }, this.shelf, this.sentinel),
      this.caseEl,
    )
    parent.append(this.root)

    for (const [f, label] of FILTERS) {
      const b = h('button', { type: 'button', class: 'museum-chip', 'aria-pressed': 'false', text: label })
      b.addEventListener('click', () => {
        if (this.filters.has(f)) this.filters.delete(f)
        else this.filters.add(f)
        b.setAttribute('aria-pressed', String(this.filters.has(f)))
        this.refresh()
      })
      this.filterBar.append(b)
    }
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
    const order = ['featured', 'codebrew', 'all', 'assets', 'code', 'talked', 'covers', 'giants', 'restored', 'motofan', 'gdtr', 'dinedi', 'gdclub', 'gdmod']
    halls.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    for (const hall of halls) {
      const b = h('button', { type: 'button', class: 'museum-hall', 'data-hall': hall.id }, h('span', { text: hall.name }), h('small', { text: nf.format(hall.count) }))
      b.addEventListener('click', () => {
        this.hall = hall.id
        this.refresh()
      })
      this.hallNav.append(b)
    }
  }

  private matches(e: Exhibit, terms: string[]): boolean {
    if (terms.length === 0) return true
    const hay = [e.title, ...e.aka, ...e.authors, ...e.compilers, ...e.collections, ...e.sites, String(e.year ?? ''), e.featured, ...e.leagues.flat(), this.names?.[e.id] ?? '']
      .join('\n')
      .toLowerCase()
      .replace(/ё/g, 'е')
    return terms.every((t) => hay.includes(t))
  }

  private refresh(): void {
    const cat = this.catalog
    if (cat === null) return
    this.hallNav.querySelectorAll<HTMLElement>('.museum-hall').forEach((b) => b.setAttribute('aria-current', String(b.dataset.hall === this.hall)))
    const hallName = this.hall === 'all' ? 'All exhibits' : (cat.halls.find((x) => x.id === this.hall)?.name ?? '')
    this.intro.replaceChildren(h('strong', { text: hallName }), ' ', HALL_INTRO[this.hall] ?? '')
    const terms = this.search.value.toLowerCase().replace(/ё/g, 'е').split(/\s+/).filter(Boolean)
    const searching = terms.length > 0
    const f = this.filters
    this.results = cat.exhibits.filter(
      (e) =>
        (searching || this.hall === 'all' || e.halls.includes(this.hall)) &&
        (!f.has('cover') || e.cover !== null || e.collectionCovers.length > 0) &&
        (!f.has('reviews') || e.reviews > 0) &&
        (!f.has('assets') || (e.assets !== undefined && e.assets.images + e.assets.sounds > 0)) &&
        (!f.has('restored') || e.restored !== null || e.original !== null) &&
        this.matches(e, terms),
    )
    const yr = (e: Exhibit, dflt: number) => (e.date ?? (e.year !== null ? String(e.year) : null)) ?? String(dflt)
    const cmp: Record<SortKey, (a: Exhibit, b: Exhibit) => number> = {
      fame: (a, b) => b.fame - a.fame,
      oldest: (a, b) => yr(a, 9999).localeCompare(yr(b, 9999)),
      newest: (a, b) => yr(b, 0).localeCompare(yr(a, 0)),
      most: (a, b) => total(b) - total(a),
      fewest: (a, b) => total(a) - total(b),
      steep: (a, b) => b.stats.steep - a.stats.steep || b.stats.spikes - a.stats.spikes,
      talked: (a, b) => b.reviews - a.reviews || b.fame - a.fame,
      title: (a, b) => a.title.localeCompare(b.title, 'ru'),
    }
    this.results.sort((a, b) => cmp[this.sortKey](a, b) || b.fame - a.fame || a.title.localeCompare(b.title))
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
    if (e.assets && e.assets.images > 0) badges.append(h('span', { class: 'cart-badge', title: `${e.assets.images} unique images`, text: '▣' }))
    if (e.assets && e.assets.sounds > 0) badges.append(h('span', { class: 'cart-badge', title: 'Its own music or sounds', text: '♪' }))
    if (e.assets && e.assets.classes >= 3) badges.append(h('span', { class: 'cart-badge', title: `${e.assets.classes} rewritten code files`, text: '⚙' }))
    if (e.restored !== null || e.original !== null) badges.append(h('span', { class: 'cart-badge', title: 'Restored copy available', text: '↺' }))
    const art = e.cover ?? e.assets?.label ?? null
    if (art !== null) {
      label.append(
        img(art, '', 'cart-cover', () => {
          if (e.cover !== null && e.assets?.label && art === e.cover) label.replaceChildren(img(e.assets.label, '', 'cart-cover', fallback), badges)
          else fallback()
        }),
        badges,
      )
    } else fallback()
    const active = this.host.activeId()?.split(':')[0] === e.id
    const shell = h(
      'span',
      { class: 'cart-shell' },
      h('span', { class: 'cart-grip', 'aria-hidden': 'true' }),
      label,
      h('span', { class: 'cart-title', text: e.title }),
      h('span', { class: 'cart-meta', text: `${e.year ?? '—'} · ${e.counts.join('/')}` }),
      active ? h('span', { class: 'cart-stamp', text: 'In the slot' }) : this.seen.has(e.id) && !big ? h('span', { class: 'cart-stamp is-seen', text: 'Visited' }) : null,
    )
    if (big) return h('div', { class: 'cart is-big', style: `--hue:${hue(e)}` }, shell)
    const b = h('button', { type: 'button', class: 'cart', role: 'listitem', style: `--hue:${hue(e)}`, 'aria-label': `${e.title}, ${e.year ?? 'undated'}, ${total(e)} tracks` }, shell)
    b.addEventListener('click', () => void this.openCase(e))
    return b
  }

  // ---------------------------------------------------------------------------------------------
  // The exhibit case.

  private closeCase(): void {
    this.caseEl.hidden = true
    this.caseEl.replaceChildren()
    this.current = null
  }

  private async openCase(e: Exhibit): Promise<void> {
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
            ['1', `Restored (${e.fixes} fix${e.fixes === 1 ? '' : 'es'})`],
          ]) {
            const input = h('input', { type: 'radio', name: `variant-${e.id}`, value: val, checked: val === '0' })
            input.addEventListener('change', () => (useRestored = input.value === '1'))
            box.append(h('label', {}, input, ` ${label}`))
          }
          box.append(h('p', { class: 'museum-fine', text: 'As released, some tracks finish past their end or start behind it: a dead end the game can fix from the pause menu. The restored copy moves those flags.' }))
          return box
        })()
      : e.original !== null
        ? h('p', { class: 'museum-fine', text: 'The original file does not load in the game; this is the restored copy.' })
        : null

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
    if (e.downloads) fact('Downloads', `${nf.format(e.downloads)} on forum.motofan.ru`)

    const tracksSec = h('section', { class: 'museum-sec' }, h('h3', { text: 'The tracks' }), h('p', { class: 'museum-loading', text: 'Reading the cartridge…' }))
    const voices = h('section', { class: 'museum-sec' }, h('h3', { text: 'Contemporary voices' }), h('p', { class: 'museum-loading', text: '…' }))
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

    void this.fillTracks(e, tracksSec, (level, track) => void insert({ level, track }))
    void loadReviews().then((r) => this.current === e && this.fillVoices(voices, r[e.id] ?? []), () => voices.replaceChildren())
    if (e.assets) void loadAssets().then((a) => this.current === e && this.fillAssets(assetSec, a[e.id] ?? []), () => (assetSec.hidden = true))
  }

  private async fillTracks(e: Exhibit, sec: HTMLElement, ride: (level: number, track: number) => void): Promise<void> {
    let levels: Track[][]
    try {
      const bytes = await fetchExhibitPack(e, false)
      levels = parsePack(new Uint8Array(bytes)).pack.levels
    } catch (error) {
      sec.replaceChildren(h('h3', { text: 'The tracks' }), h('p', { class: 'museum-fine', text: `Could not read the cartridge: ${error instanceof Error ? error.message : String(error)}` }))
      return
    }
    if (this.current !== e) return
    const cols = h('div', { class: 'museum-leagues' })
    levels.forEach((tracks, level) => {
      const list = h('ol', { class: 'museum-tracklist' })
      const add = (from: number, to: number) => {
        for (let i = from; i < Math.min(to, tracks.length); ++i) {
          const b = h('button', { type: 'button', class: 'museum-track', title: this.mode === 'host' ? 'Put on the server, starting with this track' : 'Insert and ride this track' }, trackArt(tracks[i]), h('span', { text: trackName(tracks[i].name) || `Track ${i + 1}` }))
          b.addEventListener('click', () => ride(level, i))
          list.append(h('li', {}, b))
        }
      }
      add(0, 40)
      const col = h('div', { class: 'museum-league' }, h('h4', { text: `${LEAGUES[level]} · ${tracks.length}` }), list)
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
    sec.replaceChildren(h('h3', { text: 'The tracks' }), h('p', { class: 'museum-fine', text: this.mode === 'host' ? 'Pick a track to put the cartridge on your server and start the match there.' : 'Pick a track to insert the cartridge and ride it.' }), cols)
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
    const KIND: Record<string, string> = { splash: 'Splash screen', logo: 'Logo', icon: 'Icon', background: 'Background', menu: 'Menu art', skin: 'Bike / rider skin', raster: 'Ground texture', font: 'Font', other: 'Image' }
    let missing = 0
    const note = h('p', { class: 'museum-fine', hidden: true })
    const blocks = mods.map((m) => {
      const grid = h('div', { class: 'museum-assets' })
      for (const a of m.images) {
        const fig = h('figure', { class: 'museum-asset' })
        const pic = img(a.src, `${KIND[a.kind] ?? a.kind}: ${a.name}`, 'museum-asset-img', () => {
          pic.replaceWith(h('span', { class: 'museum-asset-missing', text: 'kept with the JAR' }))
          ++missing
          note.hidden = false
          note.textContent = `${missing} image${missing === 1 ? ' is' : 's are'} kept with the downloaded JARs, outside the repo, until chosen for the game.`
        })
        fig.append(pic, h('figcaption', { text: `${KIND[a.kind] ?? a.kind} · ${a.name}${a.w ? ` · ${a.w}×${a.h}` : ''}` }))
        grid.append(fig)
      }
      return h(
        'div',
        { class: 'museum-mod' },
        h('h4', { text: `${m.midlet ?? m.jar} — ${m.site}` }),
        m.images.length ? grid : null,
        m.sounds.length ? h('p', {}, h('b', { text: 'Sounds: ' }), m.sounds.join(', ')) : null,
        m.classes ? h('p', {}, h('b', { text: 'Code: ' }), `${m.classes} class file${m.classes === 1 ? '' : 's'} found in no more than one other JAR`) : null,
      )
    })
    sec.hidden = false
    sec.replaceChildren(h('h3', { text: 'Unique assets' }), h('p', { class: 'museum-fine', text: 'What the mods carrying this pack made themselves: files found in at most two of the 850 archived JARs.' }), note, ...blocks)
  }
}
