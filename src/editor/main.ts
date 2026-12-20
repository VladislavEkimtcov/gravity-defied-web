import './editor.css'
import { deleteDraft, type Draft, type DraftSource, getDraft, listDrafts, putDraft, sessionId } from './drafts.ts'
import { checkedIssues, validatePack } from './engine.ts'
import { History, type View } from './history.ts'
import {
  ENGINE_SCALE,
  LEVEL_NAMES,
  SPAWN,
  type FixKind,
  type Issue,
  type NameEncoding,
  type Pack,
  type Track,
  applyFix,
  cloneTrack,
  emptyPack,
  encodeName,
  engineFlags,
  finishOnPoint,
  fixStart,
  groundUnderWheels,
  guessEncoding,
  keptIndices,
  newTrack,
  packIssues,
  parsePack,
  serializePack,
  singleTrackPack,
  startClearance,
  toEngine,
  trackIssues,
  trackName,
  withName,
} from './mrg.ts'
import { PRESETS, type Points, insertRun, moveSelection, scaleHeight, simplify, smooth, straighten, subdivide, toRun } from './shapes.ts'

const S = ENGINE_SCALE
const BASE = import.meta.env.BASE_URL
const API = `${BASE}__editor`
const SETTINGS_KEY = 'gd-track-builder-settings'
const RECENT_KEY = 'gd-track-builder-recent'

type Tool = 'select' | 'add' | 'draw' | 'delete' | 'move'
type Handle = { kind: 'node'; index: number } | { kind: 'start' } | { kind: 'finish' }

interface RootListing {
  id: string
  label: string
  dir: string
  writable: boolean
  files: { path: string; size: number; mtime: number }[]
}

interface Ghost {
  level: number
  index: number
  points: number[]
  outcome: 'crash' | 'finish'
  timeMs: number
}

interface Settings {
  autosaveMin: number
  newPos: 'after' | 'top' | 'end'
  wheel: 'auto' | 'zoom' | 'pan'
  moto: 'bike' | 'point'
  colors: { bg: string; line: string; node: string }
}

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (el === null) throw new Error(`Missing #${id}`)
  return el as T
}

const canvas = $<HTMLCanvasElement>('stage')
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
const minimap = $<HTMLCanvasElement>('minimap')
const mctx = minimap.getContext('2d') as CanvasRenderingContext2D

const settings: Settings = (() => {
  const d: Settings = { autosaveMin: 5, newPos: 'after', wheel: 'auto', moto: 'bike', colors: { bg: '', line: '', node: '' } }
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>
    return { ...d, ...s, colors: { ...d.colors, ...(s.colors ?? {}) } }
  } catch {
    return d
  }
})()

const state = {
  pack: emptyPack() as Pack,
  label: 'untitled.mrg',
  source: null as DraftSource | null,
  encoding: 'cp1252' as NameEncoding,
  loadWarnings: [] as string[],
  level: 0,
  track: 0,
  trackByLevel: [0, 0, 0],
  /** Selected point indices, sorted. */
  selection: [] as number[],
  /** Selected track indices in the current level (the current track is always one of them). */
  listSel: new Set<number>([0]),
  listAnchor: 0,
  tool: 'select' as Tool,
  hover: null as Handle | null,
  grid: { on: true, snap: false, size: 20 },
  hints: true,
  view: { scale: 1.5, ox: 80, oy: 300 },
  apiAvailable: false,
  mouse: null as { wx: number; wy: number; sx: number; sy: number } | null,
  changeSeq: 0,
  savedSeq: 0,
  savedTracks: new WeakSet<Track>(),
  ghost: null as Ghost | null,
  clipboard: [] as Points,
  testBusy: false,
}

const history = new History(() => state.pack)
const sid = sessionId()

const track = (): Track => state.pack.levels[state.level][state.track]
const dirty = (): boolean => state.changeSeq !== state.savedSeq
const nameOf = (t: Track): string => trackName(t, state.encoding)

// ---------------------------------------------------------------------------
// Issues (cached per track object: tracks are replaced, never changed in place)
// ---------------------------------------------------------------------------

const geoCache = new WeakMap<Track, Issue[]>()
function geoIssues(t: Track): Issue[] {
  let v = geoCache.get(t)
  if (v === undefined) {
    v = trackIssues(t)
    geoCache.set(t, v)
  }
  return v
}

/**
 * Issues for list rows and badges: physics-checked for packs small enough to check at once (about 2 ms a
 * track, cached), else the quick geometric ones, whose start-height estimate can false-alarm on slopes.
 */
function listIssues(t: Track): Issue[] {
  return state.pack.levels[0].length + state.pack.levels[1].length + state.pack.levels[2].length <= 400 ? checkedIssues(t) : geoIssues(t)
}

/** The physics-checked issues, except while dragging (then the quick geometric ones). */
function issuesFor(t: Track): Issue[] {
  return drag !== null ? geoIssues(t) : checkedIssues(t)
}

function worst(issues: Issue[]): 'error' | 'warning' | null {
  return issues.some((i) => i.severity === 'error') ? 'error' : issues.length > 0 ? 'warning' : null
}

// ---------------------------------------------------------------------------
// Editing: every change replaces track objects and is recorded in the history
// ---------------------------------------------------------------------------

function view(): View {
  return { level: state.level, track: state.track, selection: [...state.selection] }
}

function replaceTrack(next: Track, label: string, opts: { selection?: number[]; mergeKey?: string; level?: number; index?: number } = {}): void {
  const level = opts.level ?? state.level
  const index = opts.index ?? state.track
  const before = state.pack.levels[level][index]
  if (next === before) return
  const vb = view()
  state.pack.levels[level][index] = next
  if (opts.selection !== undefined) state.selection = opts.selection
  history.recordTrack(label, level, index, before, next, vb, view(), opts.mergeKey)
  changed()
}

function editPoints(label: string, points: Points, selection?: number[], extra?: Partial<Track>): void {
  replaceTrack({ ...track(), ...extra, points }, label, { selection: selection ?? state.selection.filter((i) => i < points.length) })
}

function editList(label: string, fn: (levels: Track[][]) => { level?: number; track?: number; listSel?: number[] } | void): void {
  const before = state.pack.levels.map((l) => l.slice())
  const vb = view()
  const r = fn(state.pack.levels) ?? {}
  state.level = r.level ?? state.level
  const n = state.pack.levels[state.level].length
  state.track = Math.max(0, Math.min(n - 1, r.track ?? state.track))
  state.listSel = new Set((r.listSel ?? [state.track]).filter((i) => i >= 0 && i < n))
  state.listSel.add(state.track)
  state.listAnchor = state.track
  state.selection = []
  history.recordList(label, before, vb, view())
  changed({ list: true })
}

function changed(opts: { list?: boolean } = {}): void {
  ++state.changeSeq
  scheduleDraft()
  render({ list: opts.list ?? false })
}

function restoreView(v: View | null): void {
  if (v === null) return
  state.level = v.level
  state.track = Math.min(v.track, state.pack.levels[v.level].length - 1)
  state.selection = v.selection.filter((i) => i < track().points.length)
  state.listSel = new Set([state.track])
  ++state.changeSeq
  scheduleDraft()
  render({ list: true })
}

const undo = () => restoreView(history.undo())
const redo = () => restoreView(history.redo())

// ---------------------------------------------------------------------------
// Drafts and autosave
// ---------------------------------------------------------------------------

let draftTimer = 0
function setDraftState(text: string): void {
  $('draft-state').textContent = text
}

function scheduleDraft(): void {
  window.clearTimeout(draftTimer)
  draftTimer = window.setTimeout(() => void writeDraft(), 800)
}

async function writeDraft(): Promise<void> {
  if (!dirty()) {
    await deleteDraft(sid).catch(() => undefined)
    setDraftState('')
    return
  }
  const d: Draft = { id: sid, label: state.label, source: state.source, encoding: state.encoding, level: state.level, track: state.track, pack: state.pack, at: Date.now() }
  try {
    await putDraft(d)
    setDraftState(`draft kept ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`)
  } catch (error) {
    setDraftState(`⚠ draft not kept: ${error instanceof Error ? error.message : String(error)}`)
  }
}

let autosaveTimer = 0
function scheduleAutosave(): void {
  window.clearInterval(autosaveTimer)
  if (settings.autosaveMin <= 0) return
  autosaveTimer = window.setInterval(() => void autosave(), settings.autosaveMin * 60_000)
}

async function autosave(): Promise<void> {
  if (!state.apiAvailable || !dirty() || packIssues(state.pack).length > 0) return
  const base = state.label.replace(/\.mrg$/i, '').replace(/[^\w\- ]+/g, '_') || 'untitled'
  try {
    await putFile('autosave', `${base}.mrg`, serializePack(state.pack), false)
    setDraftState(`autosaved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`)
  } catch (error) {
    setDraftState(`⚠ autosave failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

// ---------------------------------------------------------------------------
// Coordinates and view
// ---------------------------------------------------------------------------

function toScreen(wx: number, wy: number): [number, number] {
  return [state.view.ox + wx * state.view.scale, state.view.oy - wy * state.view.scale]
}

function toWorld(sx: number, sy: number): [number, number] {
  return [(sx - state.view.ox) / state.view.scale, (state.view.oy - sy) / state.view.scale]
}

function snap(v: number): number {
  return state.grid.snap ? Math.round(v / state.grid.size) * state.grid.size : Math.round(v)
}

function zoomAt(sx: number, sy: number, factor: number): void {
  const [wx, wy] = toWorld(sx, sy)
  state.view.scale = Math.max(0.02, Math.min(40, state.view.scale * factor))
  state.view.ox = sx - wx * state.view.scale
  state.view.oy = sy + wy * state.view.scale
  render()
}

function fit(): void {
  const t = track()
  const xs = [...t.points.map(([x]) => x), t.startX / S, t.finishX / S]
  const ys = [...t.points.map(([, y]) => y), t.startY / S]
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const w = canvas.clientWidth
  const h = canvas.clientHeight - 60
  const margin = 50
  const scale = Math.min((w - 2 * margin) / Math.max(1, maxX - minX), (h - 2 * margin) / Math.max(1, maxY - minY), 8)
  state.view.scale = Math.max(0.02, scale)
  state.view.ox = w / 2 - ((minX + maxX) / 2) * state.view.scale
  state.view.oy = h / 2 + ((minY + maxY) / 2) * state.view.scale
  render()
}

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

let palette: Record<string, string> = {}
function refreshPalette(): void {
  const cs = getComputedStyle(document.documentElement)
  const v = (n: string) => cs.getPropertyValue(n).trim()
  palette = {
    stage: settings.colors.bg || v('--stage'),
    line: v('--line'),
    text: v('--text'),
    muted: v('--muted'),
    accent: v('--accent'),
    danger: v('--danger'),
    warn: v('--warn'),
    track: settings.colors.line || v('--track'),
    fill: v('--track-fill'),
    node: settings.colors.node || v('--node'),
    start: v('--start'),
    ghost: v('--ghost'),
  }
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  refreshPalette()
  render({ list: true })
})

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function sizeCanvas(c: HTMLCanvasElement, g: CanvasRenderingContext2D): [number, number] {
  const dpr = window.devicePixelRatio || 1
  const w = c.clientWidth
  const h = c.clientHeight
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr)
    c.height = Math.round(h * dpr)
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  return [w, h]
}

function draw(): void {
  const [w, h] = sizeCanvas(canvas, ctx)
  const p = palette
  ctx.fillStyle = p.stage
  ctx.fillRect(0, 0, w, h)

  if (state.grid.on) {
    let step = state.grid.size
    while (step * state.view.scale < 8) step *= 5
    const [x0, y1] = toWorld(0, 0)
    const [x1, y0] = toWorld(w, h)
    ctx.strokeStyle = p.line
    ctx.lineWidth = 1
    ctx.globalAlpha = 0.55
    ctx.beginPath()
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      const sx = Math.round(toScreen(x, 0)[0]) + 0.5
      ctx.moveTo(sx, 0)
      ctx.lineTo(sx, h)
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      const sy = Math.round(toScreen(0, y)[1]) + 0.5
      ctx.moveTo(0, sy)
      ctx.lineTo(w, sy)
    }
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  const t = track()
  const pts = t.points
  const issues = issuesFor(t)
  const kept = new Set(keptIndices(pts))
  const outside = new Set(issues.filter((i) => i.kind === 'out-of-range').flatMap((i) => i.points ?? []))

  // Last test ride.
  const g = state.ghost
  if (g !== null && g.level === state.level && g.index === state.track && g.points.length >= 4) {
    ctx.strokeStyle = p.ghost
    ctx.lineWidth = 2
    ctx.setLineDash([2, 3])
    ctx.beginPath()
    for (let i = 0; i < g.points.length; i += 2) {
      const [sx, sy] = toScreen(g.points[i], g.points[i + 1])
      if (i === 0) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    }
    ctx.stroke()
    ctx.setLineDash([])
    const [ex, ey] = toScreen(g.points[g.points.length - 2], g.points[g.points.length - 1])
    ctx.fillStyle = g.outcome === 'crash' ? p.danger : p.start
    ctx.font = 'bold 13px system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(g.outcome === 'crash' ? '✕' : '★', ex, ey - 8)
  }

  // Ground fill, then the line (coloured by slope when hints are on).
  if (pts.length > 1) {
    ctx.beginPath()
    ctx.moveTo(toScreen(pts[0][0], 0)[0], h)
    for (const [x, y] of pts) ctx.lineTo(...toScreen(x, y))
    ctx.lineTo(toScreen(pts[pts.length - 1][0], 0)[0], h)
    ctx.closePath()
    ctx.fillStyle = p.fill
    ctx.fill()
    ctx.lineWidth = 2
    for (let i = 0; i + 1 < pts.length; ++i) {
      const [x0, y0] = pts[i]
      const [x1, y1] = pts[i + 1]
      let color = p.track
      if (state.hints) {
        const deg = (Math.atan2(Math.abs(y1 - y0), Math.max(0, x1 - x0)) * 180) / Math.PI
        if (x1 <= x0 || deg > 70) color = p.danger
        else if (deg > 45) color = p.warn
      }
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.moveTo(...toScreen(x0, y0))
      ctx.lineTo(...toScreen(x1, y1))
      ctx.stroke()
    }
  }

  // Engine flags, where the game will really draw them.
  if (kept.size > 1) {
    const f = engineFlags(t)
    drawFlag(pts[f.startFlag], p.start, 'start', `start flag · node ${f.startFlag + 1}`)
    if (f.finishK > 0) drawFlag(pts[f.finishFlag], p.text, 'finish', `finish flag · node ${f.finishFlag + 1}`)
  }

  // Nodes.
  const selected = new Set(state.selection)
  const r = state.view.scale > 0.6 ? 4 : 2.5
  for (const [i, [x, y]] of pts.entries()) {
    const [sx, sy] = toScreen(x, y)
    if (sx < -10 || sx > w + 10) continue
    const hovered = state.hover?.kind === 'node' && state.hover.index === i
    const isSel = selected.has(i)
    if (state.hints && !kept.has(i)) {
      ctx.strokeStyle = p.danger
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(sx - 4, sy - 4)
      ctx.lineTo(sx + 4, sy + 4)
      ctx.moveTo(sx + 4, sy - 4)
      ctx.lineTo(sx - 4, sy + 4)
      ctx.stroke()
      continue
    }
    ctx.beginPath()
    ctx.arc(sx, sy, isSel || hovered ? r + 2 : r, 0, Math.PI * 2)
    ctx.fillStyle = outside.has(i) ? p.danger : isSel ? p.accent : p.node
    ctx.fill()
    if (isSel) {
      ctx.strokeStyle = p.text
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
  }

  drawStart(t, issues)

  // Finish line handle.
  const [fsx] = toScreen(t.finishX / S, 0)
  ctx.setLineDash([6, 4])
  ctx.strokeStyle = state.hover?.kind === 'finish' ? p.accent : p.muted
  ctx.lineWidth = state.hover?.kind === 'finish' ? 2 : 1
  ctx.beginPath()
  ctx.moveTo(fsx, 0)
  ctx.lineTo(fsx, h)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = p.muted
  ctx.font = '11px system-ui'
  ctx.textAlign = 'left'
  ctx.fillText('finish line', fsx + 4, 14)

  // Draw tool preview.
  if (state.tool === 'draw' && state.mouse !== null && pts.length > 0) {
    const last = pts[pts.length - 1]
    const nx = snap(state.mouse.wx)
    const ny = snap(state.mouse.wy)
    ctx.setLineDash([4, 4])
    ctx.strokeStyle = nx > last[0] ? p.accent : p.danger
    ctx.beginPath()
    ctx.moveTo(...toScreen(last[0], last[1]))
    ctx.lineTo(...toScreen(nx, ny))
    ctx.stroke()
    ctx.setLineDash([])
  }

  // Box selection.
  if (drag?.handle.kind === 'box' && drag.box !== null) {
    const b = drag.box
    ctx.fillStyle = `color-mix(in srgb, ${p.accent} 12%, transparent)`
    ctx.strokeStyle = p.accent
    ctx.lineWidth = 1
    ctx.fillRect(b.x, b.y, b.w, b.h)
    ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h)
  }

  drawMinimap()
}

function drawStart(t: Track, issues: Issue[]): void {
  const p = palette
  const sx = t.startX / S
  const sy = t.startY / S
  const bad = issues.find((i) => i.kind === 'spawn-crash' || i.kind === 'start-in-ground' || i.kind === 'start-low' || i.kind === 'start-high')
  const color = bad === undefined ? p.start : bad.severity === 'error' ? p.danger : p.warn
  const hovered = state.hover?.kind === 'start'
  // How far the rider drops to the ground under the wheels.
  if (t.points.length > 1) {
    const ground = groundUnderWheels(t, t.startX) / S
    const [gx, gy] = toScreen(sx, ground)
    const [, ty] = toScreen(sx, sy)
    ctx.strokeStyle = color
    ctx.setLineDash([2, 3])
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(gx, ty)
    ctx.lineTo(gx, gy)
    ctx.stroke()
    ctx.setLineDash([])
    if (Math.abs(gy - ty) > 18) {
      ctx.fillStyle = color
      ctx.font = '11px system-ui'
      ctx.textAlign = 'left'
      ctx.fillText(`${Math.round(sy - ground)}`, gx + 4, (gy + ty) / 2)
    }
  }
  if (settings.moto === 'point') {
    const [cx, cy] = toScreen(sx, sy)
    ctx.beginPath()
    ctx.arc(cx, cy, hovered ? 9 : 7, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 10px system-ui'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('S', cx, cy + 0.5)
    ctx.textBaseline = 'alphabetic'
    return
  }
  // The bike as the physics places it: wheels 14 units either side (radius 7), the head 20 up.
  const k = state.view.scale
  ctx.strokeStyle = color
  ctx.lineWidth = hovered ? 2.5 : 1.5
  for (const dx of [-14, 14]) {
    const [wx, wy] = toScreen(sx + dx, sy)
    ctx.beginPath()
    ctx.arc(wx, wy, 7 * k, 0, Math.PI * 2)
    ctx.stroke()
  }
  const [ax, ay] = toScreen(sx - 14, sy)
  const [bx, by] = toScreen(sx + 14, sy)
  const [hx, hy] = toScreen(sx, sy + 20)
  ctx.beginPath()
  ctx.moveTo(ax, ay)
  ctx.lineTo(hx, hy + 4 * k)
  ctx.lineTo(bx, by)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(hx, hy, Math.max(2.5, 3 * k), 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function drawFlag(pt: [number, number] | undefined, color: string, kind: 'start' | 'finish', label: string): void {
  if (pt === undefined) return
  const [sx, sy] = toScreen(pt[0], pt[1])
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.lineTo(sx, sy - 26)
  ctx.stroke()
  if (kind === 'start') {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(sx, sy - 26)
    ctx.lineTo(sx + 14, sy - 21)
    ctx.lineTo(sx, sy - 16)
    ctx.fill()
  } else {
    for (let r = 0; r < 2; ++r) {
      for (let c = 0; c < 3; ++c) {
        ctx.fillStyle = (r + c) % 2 === 0 ? color : palette.stage
        ctx.fillRect(sx + c * 4, sy - 26 + r * 4, 4, 4)
      }
    }
  }
  if (state.view.scale > 0.5) {
    ctx.fillStyle = color
    ctx.font = '10px system-ui'
    ctx.textAlign = 'left'
    ctx.fillText(label, sx + 16, sy - 28)
  }
}

function minimapTransform(): { k: number; ox: number; oy: number } | null {
  const pts = track().points
  if (pts.length < 2) return null
  const w = minimap.clientWidth
  const h = minimap.clientHeight
  const xs = pts.map(([x]) => x)
  const ys = pts.map(([, y]) => y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const k = Math.min((w - 8) / Math.max(1, maxX - minX), (h - 8) / Math.max(1, maxY - minY))
  return { k, ox: 4 - minX * k + (w - 8 - (maxX - minX) * k) / 2, oy: h - 4 + minY * k - (h - 8 - (maxY - minY) * k) / 2 }
}

function drawMinimap(): void {
  const [w, h] = sizeCanvas(minimap, mctx)
  mctx.clearRect(0, 0, w, h)
  const m = minimapTransform()
  if (m === null) return
  const pts = track().points
  mctx.strokeStyle = palette.track
  mctx.lineWidth = 1
  mctx.beginPath()
  pts.forEach(([x, y], i) => (i === 0 ? mctx.moveTo(m.ox + x * m.k, m.oy - y * m.k) : mctx.lineTo(m.ox + x * m.k, m.oy - y * m.k)))
  mctx.stroke()
  const [x0, y1] = toWorld(0, 0)
  const [x1, y0] = toWorld(canvas.clientWidth, canvas.clientHeight)
  mctx.strokeStyle = palette.accent
  mctx.lineWidth = 1.5
  mctx.strokeRect(m.ox + x0 * m.k, m.oy - y1 * m.k, (x1 - x0) * m.k, (y1 - y0) * m.k)
}

function drawThumb(c: HTMLCanvasElement, t: Track): void {
  const g = c.getContext('2d')
  if (g === null) return
  const [w, h] = sizeCanvas(c, g)
  g.clearRect(0, 0, w, h)
  const pts = t.points
  if (pts.length < 2) return
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [x, y] of pts) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const k = Math.min((w - 2) / Math.max(1, maxX - minX), (h - 2) / Math.max(1, maxY - minY))
  const ox = 1 - minX * k
  const oy = h - 1 + minY * k - (h - 2 - (maxY - minY) * k) / 2
  g.strokeStyle = palette.track
  g.lineWidth = 1
  g.beginPath()
  const step = Math.max(1, Math.floor(pts.length / 200))
  for (let i = 0; i < pts.length; i += step) {
    const [x, y] = pts[i]
    if (i === 0) g.moveTo(ox + x * k, oy - y * k)
    else g.lineTo(ox + x * k, oy - y * k)
  }
  g.stroke()
}

// ---------------------------------------------------------------------------
// Rendering the panels (batched on animation frames)
// ---------------------------------------------------------------------------

let frame = 0
let listDirty = true
function render(opts: { list?: boolean } = {}): void {
  if (opts.list === true) listDirty = true
  if (frame !== 0) return
  frame = requestAnimationFrame(() => {
    frame = 0
    if (listDirty) {
      listDirty = false
      renderList()
    } else {
      updateRow(state.track)
    }
    renderChrome()
    renderInspector()
    draw()
  })
}

function renderChrome(): void {
  $('pack-label').textContent = state.label + (state.source !== null && !state.source.writable ? ' (read-only)' : '')
  $('pack-label').title = state.source === null ? 'Not saved to disk yet' : `${state.source.root}: ${state.source.path}`
  $('dirty').hidden = !dirty()
  $<HTMLSelectElement>('name-enc').value = state.encoding
  $<HTMLButtonElement>('btn-undo').disabled = !history.canUndo()
  $<HTMLButtonElement>('btn-redo').disabled = !history.canRedo()
  for (const id of ['btn-save', 'btn-save-as', 'btn-open', 'btn-add-from']) $<HTMLButtonElement>(id).disabled = !state.apiAvailable
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === state.tool))

  let errors = 0
  let warnings = 0
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-level]')) {
    const level = Number(b.dataset.level)
    const tracks = state.pack.levels[level]
    const bad = tracks.filter((t) => worst(listIssues(t)) === 'error').length
    errors += bad
    warnings += tracks.filter((t) => worst(listIssues(t)) === 'warning').length
    b.setAttribute('aria-selected', String(level === state.level))
    b.tabIndex = level === state.level ? 0 : -1
    b.replaceChildren(`${LEVEL_NAMES[level]} ${tracks.length}`)
    if (bad > 0) {
      const badge = document.createElement('span')
      badge.className = 'ed-badge'
      badge.textContent = String(bad)
      badge.title = `${bad} track(s) with errors`
      b.append(badge)
    }
  }
  const badge = $('problems-badge')
  const packErr = packIssues(state.pack).length
  badge.hidden = errors + warnings + packErr === 0
  badge.className = errors + packErr > 0 ? 'ed-badge' : 'ed-badge warn'
  badge.textContent = String(errors + packErr > 0 ? errors + packErr : warnings)
  const names: Record<Tool, string> = { select: 'Select', add: 'Add node', draw: 'Draw', delete: 'Delete node', move: 'Move track' }
  $('st-tool').textContent = `Tool: ${names[state.tool]}${state.tool === 'select' ? '' : ' (right click: back to Select)'}`
  $('st-zoom').textContent = `Zoom ${Math.round(state.view.scale * 100)}%`
}

const thumbObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue
    const c = e.target as HTMLCanvasElement
    const t = state.pack.levels[state.level][Number(c.dataset.index)]
    if (t !== undefined) drawThumb(c, t)
    thumbObserver.unobserve(c)
  }
})

function rowFor(t: Track, i: number): HTMLLIElement {
  const li = document.createElement('li')
  li.id = `trk-${i}`
  li.dataset.index = String(i)
  li.setAttribute('role', 'option')
  li.draggable = true
  const n = document.createElement('span')
  n.className = 'n'
  n.textContent = String(i + 1)
  const thumb = document.createElement('canvas')
  thumb.dataset.index = String(i)
  const name = document.createElement('span')
  name.className = 'nm'
  const mark = document.createElement('span')
  mark.className = 'mark'
  li.append(n, thumb, name, mark)
  fillRow(li, t, i)
  thumbObserver.observe(thumb)
  return li
}

function fillRow(li: HTMLElement, t: Track, i: number): void {
  li.setAttribute('aria-selected', String(state.listSel.has(i)))
  li.classList.toggle('current', i === state.track)
  const name = li.querySelector('.nm') as HTMLElement
  name.textContent = nameOf(t) || '(no name)'
  const mark = li.querySelector('.mark') as HTMLElement
  const issues = listIssues(t)
  const w = worst(issues)
  const unsaved = !state.savedTracks.has(t)
  mark.className = `mark ${w === 'error' ? 'err' : w === 'warning' ? 'warn' : unsaved ? 'unsaved' : ''}`
  mark.textContent = w === 'error' ? '●' : w === 'warning' ? '▲' : unsaved ? '•' : ''
  mark.title = [...issues.map((x) => x.message), ...(unsaved ? ['Changed since the last save'] : [])].join('\n')
  li.title = `${nameOf(t)} · ${t.points.length} nodes`
}

function applyFilter(): void {
  const q = $<HTMLInputElement>('track-filter').value.trim().toLowerCase()
  for (const li of $('track-list').children) {
    const t = state.pack.levels[state.level][Number((li as HTMLElement).dataset.index)]
    ;(li as HTMLElement).hidden = q !== '' && t !== undefined && !nameOf(t).toLowerCase().includes(q)
  }
}

function renderList(): void {
  const list = $('track-list')
  thumbObserver.disconnect()
  list.replaceChildren(...state.pack.levels[state.level].map((t, i) => rowFor(t, i)))
  list.setAttribute('aria-activedescendant', `trk-${state.track}`)
  list.setAttribute('aria-labelledby', `tab-${state.level}`)
  applyFilter()
  list.children[state.track]?.scrollIntoView({ block: 'nearest' })
}

let lastRow = -1
function updateRow(i: number): void {
  const list = $('track-list')
  const t = state.pack.levels[state.level][i]
  const li = list.children[i] as HTMLElement | undefined
  if (t === undefined || li === undefined) return
  fillRow(li, t, i)
  const thumb = li.querySelector('canvas')
  if (thumb !== null && drag === null) drawThumb(thumb, t)
  if (lastRow !== i) {
    for (const el of list.children) fillRow(el as HTMLElement, state.pack.levels[state.level][Number((el as HTMLElement).dataset.index)], Number((el as HTMLElement).dataset.index))
    lastRow = i
    list.setAttribute('aria-activedescendant', `trk-${i}`)
    li.scrollIntoView({ block: 'nearest' })
  }
}

function setField(id: string, v: number | string): void {
  const el = $<HTMLInputElement>(id)
  if (document.activeElement !== el) el.value = String(v)
}

function renderInspector(): void {
  const t = track()
  const enc = encodeName(nameOf(t), state.encoding)
  setField('trk-name', nameOf(t))
  $('name-warn').hidden = enc.exact || document.activeElement !== $('trk-name')

  // Stats.
  const kept = keptIndices(t.points)
  const pts = t.points
  let steepest = 0
  let longest = 0
  for (let i = 0; i + 1 < kept.length; ++i) {
    const [x0, y0] = pts[kept[i]]
    const [x1, y1] = pts[kept[i + 1]]
    steepest = Math.max(steepest, (Math.atan2(Math.abs(y1 - y0), x1 - x0) * 180) / Math.PI)
    longest = Math.max(longest, Math.hypot(x1 - x0, y1 - y0))
  }
  const ys = pts.map(([, y]) => y)
  const { clearance } = kept.length > 1 ? startClearance(t) : { clearance: NaN }
  const rows: [string, string][] = [
    ['Nodes', `${pts.length}${kept.length < pts.length ? ` (game keeps ${kept.length})` : ''}`],
    ['Length', `${pts.length > 1 ? pts[pts.length - 1][0] - pts[0][0] : 0}`],
    ['Height', ys.length > 0 ? `${Math.min(...ys)} to ${Math.max(...ys)}` : '—'],
    ['Steepest', `${Math.round(steepest)}°`],
    ['Longest line', `${Math.round(longest)}`],
    ['Start clearance', Number.isFinite(clearance) ? `${Math.round(clearance)} (safe: ${SPAWN.safeClearance}+)` : '—'],
  ]
  $('trk-stats').replaceChildren(
    ...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt')
      dt.textContent = k
      const dd = document.createElement('dd')
      dd.textContent = v
      return [dt, dd]
    }),
  )

  // Selection.
  const sel = state.selection
  $('sel-title').textContent = sel.length > 1 ? `Selection: ${sel.length} nodes` : sel.length === 1 ? `Node ${sel[0] + 1}` : 'Selection'
  $('sel-empty').hidden = sel.length > 0
  $('sel-one').hidden = sel.length !== 1
  $('sel-many').hidden = sel.length < 2
  if (sel.length === 1 && pts[sel[0]] !== undefined) {
    setField('node-x', pts[sel[0]][0])
    setField('node-y', pts[sel[0]][1])
  }
  $<HTMLButtonElement>('btn-paste-nodes').disabled = state.clipboard.length === 0
  $<HTMLButtonElement>('btn-copy-nodes').disabled = sel.length === 0

  setField('start-x', Math.round(t.startX / S))
  setField('start-y', Math.round(t.startY / S))
  setField('finish-x', Math.round(t.finishX / S))

  // Problems.
  const issues = issuesFor(t)
  const ul = $('issues')
  if (issues.length === 0) {
    const li = document.createElement('li')
    li.className = 'ok'
    li.textContent = drag !== null ? 'Checking when you let go…' : 'None: the rider starts safely and the track can be finished.'
    ul.replaceChildren(li)
  } else {
    ul.replaceChildren(
      ...issues.map((i) => {
        const li = document.createElement('li')
        li.className = i.severity
        li.append(i.message)
        if (i.fix !== undefined) {
          const b = document.createElement('button')
          b.type = 'button'
          b.textContent = fixLabel(i.fix)
          b.addEventListener('click', () => fixTrack([i.fix as FixKind]))
          li.append(b)
        }
        if (i.points !== undefined && i.points.length > 0) {
          const b = document.createElement('button')
          b.type = 'button'
          b.textContent = 'Show'
          b.addEventListener('click', () => {
            state.selection = [...(i.points as number[])].slice(0, 500)
            centerOn(pts[state.selection[0]])
          })
          li.append(b)
        }
        return li
      }),
    )
  }
  $('btn-fix-all').hidden = issues.filter((i) => i.fix !== undefined).length < 2

  // Last test ride.
  const g = state.ghost
  const showGhost = g !== null && g.level === state.level && g.index === state.track
  $('ghost-section').hidden = !showGhost
  if (showGhost && g !== null) {
    const x = g.points[g.points.length - 2]
    $('ghost-info').textContent = g.outcome === 'finish' ? `Finished in ${(g.timeMs / 1000).toFixed(2)} s.` : `Crashed at x ${x}, after ${(g.timeMs / 1000).toFixed(2)} s. The dotted line shows the ride.`
  }

  // History.
  const { past, future } = history.labels()
  const hist = $('history')
  const items: HTMLLIElement[] = []
  const first = Math.max(0, past.length - 25)
  for (let i = first; i < past.length; ++i) {
    const li = document.createElement('li')
    li.textContent = past[i]
    if (i === past.length - 1) li.className = 'now'
    const steps = past.length - 1 - i
    li.title = steps === 0 ? 'The latest change' : `Undo ${steps} step(s) to get back here`
    li.addEventListener('click', () => {
      for (let k = 0; k < steps; ++k) undo()
    })
    items.push(li)
  }
  for (const [j, label] of future.entries()) {
    const li = document.createElement('li')
    li.textContent = label
    li.className = 'future'
    li.title = 'Undone: click to redo up to here'
    li.addEventListener('click', () => {
      for (let k = 0; k <= j; ++k) redo()
    })
    items.push(li)
  }
  if (items.length === 0) {
    const li = document.createElement('li')
    li.className = 'ed-muted'
    li.textContent = 'No changes yet'
    items.push(li)
  }
  hist.replaceChildren(...items)
}

function fixLabel(fix: FixKind): string {
  return fix === 'flags' ? 'Fix flags' : fix === 'start' ? 'Fix start' : 'Remove them'
}

function centerOn(pt: [number, number] | undefined): void {
  if (pt === undefined) return
  state.view.ox = canvas.clientWidth / 2 - pt[0] * state.view.scale
  state.view.oy = canvas.clientHeight / 2 + pt[1] * state.view.scale
  render()
}

let flashTimer = 0
function flash(msg: string, error = false): void {
  const el = $('st-msg')
  el.textContent = msg
  el.classList.toggle('err', error)
  window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => (el.textContent = ''), error ? 9000 : 4500)
}

function banner(msg: string, actions: [string, () => void][] = [], error = false): void {
  const el = $('banner')
  el.classList.toggle('err', error)
  const text = document.createElement('span')
  text.textContent = msg
  const buttons = actions.map(([label, fn]) => {
    const b = document.createElement('button')
    b.textContent = label
    b.addEventListener('click', () => {
      el.hidden = true
      fn()
    })
    return b
  })
  const close = document.createElement('button')
  close.textContent = '×'
  close.setAttribute('aria-label', 'Dismiss')
  close.addEventListener('click', () => (el.hidden = true))
  el.replaceChildren(text, ...buttons, close)
  el.hidden = false
}

// ---------------------------------------------------------------------------
// Track selection and the track list
// ---------------------------------------------------------------------------

function selectTrack(level: number, index: number, opts: { keepListSel?: boolean } = {}): void {
  const n = state.pack.levels[level].length
  const i = Math.max(0, Math.min(index, n - 1))
  const changedTrack = state.level !== level || state.track !== i
  const changedLevel = state.level !== level
  state.trackByLevel[state.level] = state.track
  state.level = level
  state.track = i
  state.trackByLevel[level] = i
  if (!opts.keepListSel) {
    state.listSel = new Set([i])
    state.listAnchor = i
  }
  if (changedTrack) state.selection = []
  render({ list: changedLevel })
  if (changedLevel) $<HTMLInputElement>('track-filter').value = ''
  if (changedTrack) requestAnimationFrame(fit)
}

$('track-list').addEventListener('click', (e) => {
  const li = (e.target as HTMLElement).closest('li')
  if (li === null) return
  const i = Number(li.dataset.index)
  if (e.shiftKey) {
    const [a, b] = [Math.min(state.listAnchor, i), Math.max(state.listAnchor, i)]
    state.listSel = new Set(Array.from({ length: b - a + 1 }, (_, k) => a + k))
    selectTrack(state.level, i, { keepListSel: true })
  } else if (e.ctrlKey || e.metaKey) {
    if (state.listSel.has(i) && state.listSel.size > 1) state.listSel.delete(i)
    else state.listSel.add(i)
    state.listAnchor = i
    selectTrack(state.level, state.listSel.has(i) ? i : [...state.listSel][0], { keepListSel: true })
  } else {
    selectTrack(state.level, i)
  }
  render({ list: false })
  for (const el of $('track-list').children) (el as HTMLElement).setAttribute('aria-selected', String(state.listSel.has(Number((el as HTMLElement).dataset.index))))
})

$('track-list').addEventListener('dblclick', () => $('trk-name').focus())

$('track-list').addEventListener('keydown', (e) => {
  const n = state.pack.levels[state.level].length
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const j = Math.max(0, Math.min(n - 1, state.track + (e.key === 'ArrowDown' ? 1 : -1)))
    if (e.shiftKey) {
      state.listSel.add(j)
      selectTrack(state.level, j, { keepListSel: true })
    } else {
      selectTrack(state.level, j)
    }
  } else if (e.key === 'Enter') {
    e.preventDefault()
    $('trk-name').focus()
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    deleteTracks()
  }
})

// Drag to reorder (several at once when they are selected).
let listDrag: number[] | null = null
$('track-list').addEventListener('dragstart', (e) => {
  const li = (e.target as HTMLElement).closest('li')
  if (li === null || $<HTMLInputElement>('track-filter').value !== '') {
    e.preventDefault()
    return
  }
  const i = Number(li.dataset.index)
  listDrag = state.listSel.has(i) ? [...state.listSel].sort((a, b) => a - b) : [i]
  e.dataTransfer?.setData('text/plain', listDrag.join(','))
  if (e.dataTransfer !== null) e.dataTransfer.effectAllowed = 'move'
})
$('track-list').addEventListener('dragover', (e) => {
  if (listDrag === null) return
  e.preventDefault()
  for (const el of $('track-list').querySelectorAll('.drop-before')) el.classList.remove('drop-before')
  ;(e.target as HTMLElement).closest('li')?.classList.add('drop-before')
})
$('track-list').addEventListener('dragend', () => {
  listDrag = null
  for (const el of $('track-list').querySelectorAll('.drop-before')) el.classList.remove('drop-before')
})
$('track-list').addEventListener('drop', (e) => {
  e.preventDefault()
  const moving = listDrag
  listDrag = null
  const li = (e.target as HTMLElement).closest('li')
  if (moving === null) return
  const target = li === null ? state.pack.levels[state.level].length : Number(li.dataset.index)
  editList(moving.length > 1 ? `Move ${moving.length} tracks` : 'Move track', (levels) => {
    const tracks = levels[state.level]
    const items = moving.map((i) => tracks[i])
    const before = moving.filter((i) => i < target).length
    for (const i of [...moving].reverse()) tracks.splice(i, 1)
    tracks.splice(target - before, 0, ...items)
    const first = target - before
    return { track: first, listSel: items.map((_, k) => first + k) }
  })
})

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-level]')) {
  b.addEventListener('click', () => selectTrack(Number(b.dataset.level), state.trackByLevel[Number(b.dataset.level)]))
  b.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const level = (state.level + (e.key === 'ArrowRight' ? 1 : 2)) % 3
    selectTrack(level, state.trackByLevel[level])
    $(`tab-${level}`).focus()
  })
}

$('track-filter').addEventListener('input', applyFilter)

function newTrackIndex(): number {
  const n = state.pack.levels[state.level].length
  return settings.newPos === 'top' ? 0 : settings.newPos === 'end' ? n : state.track + 1
}

$('trk-add').addEventListener('click', () => {
  editList('Add track', (levels) => {
    const at = newTrackIndex()
    levels[state.level].splice(at, 0, newTrack(`Track ${levels[state.level].length + 1}`))
    return { track: at }
  })
  requestAnimationFrame(fit)
})

$('trk-copy').addEventListener('click', () => {
  const picked = [...state.listSel].sort((a, b) => a - b)
  editList(picked.length > 1 ? `Copy ${picked.length} tracks` : 'Copy track', (levels) => {
    const tracks = levels[state.level]
    const copies = picked.map((i) => withName(cloneTrack(tracks[i]), `${trackName(tracks[i], state.encoding)} copy`.slice(0, 40), state.encoding))
    const at = picked[picked.length - 1] + 1
    tracks.splice(at, 0, ...copies)
    return { track: at, listSel: copies.map((_, k) => at + k) }
  })
})

function deleteTracks(): void {
  const picked = [...state.listSel].sort((a, b) => a - b)
  const tracks = state.pack.levels[state.level]
  if (picked.length >= tracks.length) {
    flash('Each level needs at least one track.', true)
    return
  }
  if (!window.confirm(picked.length > 1 ? `Delete ${picked.length} tracks?` : `Delete "${nameOf(tracks[picked[0]])}"?`)) return
  editList(picked.length > 1 ? `Delete ${picked.length} tracks` : 'Delete track', (levels) => {
    for (const i of [...picked].reverse()) levels[state.level].splice(i, 1)
    return { track: Math.min(picked[0], levels[state.level].length - 1) }
  })
}
$('trk-del').addEventListener('click', deleteTracks)

const moveTrack = (delta: number) => {
  const tracks = state.pack.levels[state.level]
  const j = state.track + delta
  if (j < 0 || j >= tracks.length) return
  editList(delta < 0 ? 'Move track up' : 'Move track down', (levels) => {
    const l = levels[state.level]
    ;[l[state.track], l[j]] = [l[j], l[state.track]]
    return { track: j }
  })
}
$('trk-up').addEventListener('click', () => moveTrack(-1))
$('trk-down').addEventListener('click', () => moveTrack(1))

$<HTMLSelectElement>('trk-move').addEventListener('change', (e) => {
  const sel = e.target as HTMLSelectElement
  const to = Number(sel.value)
  sel.value = ''
  if (!Number.isInteger(to) || to === state.level) return
  const picked = [...state.listSel].sort((a, b) => a - b)
  if (picked.length >= state.pack.levels[state.level].length) {
    flash('Each level needs at least one track: leave one behind.', true)
    return
  }
  editList(`Move ${picked.length} track(s) to ${LEVEL_NAMES[to]}`, (levels) => {
    const items = picked.map((i) => levels[state.level][i])
    for (const i of [...picked].reverse()) levels[state.level].splice(i, 1)
    const at = levels[to].length
    levels[to].push(...items)
    return { level: to, track: at, listSel: items.map((_, k) => at + k) }
  })
  render({ list: true })
})

// ---------------------------------------------------------------------------
// Inspector fields: each remembers which track and node it was editing when it got focus
// ---------------------------------------------------------------------------

interface FieldTarget {
  level: number
  index: number
  node: number
}

function bindField(id: string, apply: (t: Track, value: string, node: number) => Track | null, label: string): void {
  const el = $<HTMLInputElement>(id)
  let target: FieldTarget | null = null
  el.addEventListener('focus', () => (target = { level: state.level, index: state.track, node: state.selection[0] ?? -1 }))
  el.addEventListener('blur', () => {
    target = null
    render()
  })
  el.addEventListener('input', () => {
    const tg = target ?? { level: state.level, index: state.track, node: state.selection[0] ?? -1 }
    const t = state.pack.levels[tg.level]?.[tg.index]
    if (t === undefined) return
    const next = apply(t, el.value, tg.node)
    if (next === null) return
    replaceTrack(next, label, { level: tg.level, index: tg.index, mergeKey: `${id}:${tg.level}:${tg.index}:${tg.node}` })
  })
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') el.blur()
  })
}

const int = (v: string): number | null => {
  if (!/^-?\d+$/.test(v.trim())) return null
  return Number(v)
}

bindField('trk-name', (t, v) => withName(t, v, state.encoding), 'Rename track')
bindField(
  'node-x',
  (t, v, node) => {
    const x = int(v)
    if (x === null || t.points[node] === undefined) return null
    return { ...t, points: t.points.map((p, i) => (i === node ? [x, p[1]] : p)) }
  },
  'Set node X',
)
bindField(
  'node-y',
  (t, v, node) => {
    const y = int(v)
    if (y === null || t.points[node] === undefined) return null
    return { ...t, points: t.points.map((p, i) => (i === node ? [p[0], y] : p)) }
  },
  'Set node Y',
)
bindField('start-x', (t, v) => (int(v) === null ? null : { ...t, startX: (int(v) as number) * S }), 'Set start X')
bindField('start-y', (t, v) => (int(v) === null ? null : { ...t, startY: (int(v) as number) * S }), 'Set start Y')
bindField('finish-x', (t, v) => (int(v) === null ? null : { ...t, finishX: (int(v) as number) * S }), 'Set finish X')

$('trk-name').addEventListener('input', () => {
  $('name-warn').hidden = encodeName($<HTMLInputElement>('trk-name').value, state.encoding).exact
})

$<HTMLSelectElement>('name-enc').addEventListener('change', (e) => {
  state.encoding = (e.target as HTMLSelectElement).value as NameEncoding
  render({ list: true })
})

function fixTrack(kinds: FixKind[]): void {
  let t = track()
  for (const k of kinds) t = applyFix(t, k)
  replaceTrack(t, kinds.length > 1 ? 'Fix all' : fixLabel(kinds[0]), { selection: [] })
}

$('btn-fix-all').addEventListener('click', () => {
  const kinds = [...new Set(issuesFor(track()).flatMap((i) => (i.fix !== undefined ? [i.fix] : [])))]
  // Flags first: moving a start can change its height.
  kinds.sort((a, b) => ['drop-points', 'flags', 'start'].indexOf(a) - ['drop-points', 'flags', 'start'].indexOf(b))
  fixTrack(kinds)
})
$('btn-fix-start').addEventListener('click', () => fixTrack(['start']))

// ---------------------------------------------------------------------------
// Node editing helpers
// ---------------------------------------------------------------------------

function insertPoint(x: number, y: number): number {
  const pts = track().points
  let i = pts.findIndex(([px]) => px >= x)
  if (i === -1) i = pts.length
  if (pts[i]?.[0] === x) return -1
  const next = pts.slice()
  next.splice(i, 0, [x, y])
  editPoints('Add node', next, [i])
  return i
}

function deleteNodes(indices: number[]): void {
  const pts = track().points
  if (pts.length - indices.length < 2) {
    flash('A track needs at least 2 nodes.', true)
    return
  }
  const gone = new Set(indices)
  editPoints(indices.length > 1 ? `Delete ${indices.length} nodes` : 'Delete node', pts.filter((_, i) => !gone.has(i)), [])
}

/** Inserts relative points after the selected node (or at the end), moving what follows and the flags after it. */
function insertAfterSelection(run: Points, label: string): void {
  const t = track()
  const after = state.selection.length > 0 ? state.selection[state.selection.length - 1] : t.points.length - 1
  const r = insertRun(t.points, after, run)
  const anchorX = t.points[after]?.[0] ?? -Infinity
  const shiftX = (v: number) => (v > toEngine(anchorX) ? v + r.dx * S : v)
  const startAfter = t.startX > toEngine(anchorX)
  replaceTrack(
    { ...t, points: r.points, startX: shiftX(t.startX), startY: startAfter ? t.startY + r.dy * S : t.startY, finishX: shiftX(t.finishX) },
    label,
    { selection: r.inserted },
  )
}

function shapeSelection(kind: string): void {
  const t = track()
  const sel = state.selection
  if (sel.length < 2) return
  switch (kind) {
    case 'smooth':
      editPoints('Smooth', smooth(t.points, sel))
      break
    case 'simplify': {
      const before = t.points.length
      const pts = simplify(t.points, sel, 2)
      const removed = before - pts.length
      const a = sel[0]
      editPoints('Simplify', pts, Array.from({ length: sel.length - removed }, (_, k) => a + k))
      flash(`Removed ${removed} node(s).`)
      break
    }
    case 'subdivide': {
      const pts = subdivide(t.points, sel)
      const added = pts.length - t.points.length
      editPoints('Subdivide', pts, Array.from({ length: sel.length + added }, (_, k) => sel[0] + k))
      break
    }
    case 'straighten':
      editPoints('Straighten', straighten(t.points, sel))
      break
    case 'taller':
      editPoints('Make taller', scaleHeight(t.points, sel, 1.25))
      break
    case 'flatter':
      editPoints('Make flatter', scaleHeight(t.points, sel, 0.8))
      break
    case 'flip':
      editPoints('Flip', scaleHeight(t.points, sel, -1))
      break
    case 'delete':
      deleteNodes(sel)
      break
  }
}

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-shape]')) b.addEventListener('click', () => shapeSelection(b.dataset.shape as string))

const presetSel = $<HTMLSelectElement>('preset')
presetSel.replaceChildren(
  ...PRESETS.map((p) => {
    const o = document.createElement('option')
    o.value = p.id
    o.textContent = p.label
    return o
  }),
)
$('btn-insert').addEventListener('click', () => {
  const p = PRESETS.find((x) => x.id === presetSel.value)
  if (p !== undefined) insertAfterSelection(p.points, `Insert ${p.label.toLowerCase()}`)
})

function copyNodes(): void {
  if (state.selection.length === 0) return
  state.clipboard = toRun(track().points, state.selection)
  flash(`Copied ${state.clipboard.length} node(s).`)
  render()
}
function pasteNodes(): void {
  if (state.clipboard.length === 0) return
  insertAfterSelection(state.clipboard, `Paste ${state.clipboard.length} node(s)`)
}
$('btn-copy-nodes').addEventListener('click', copyNodes)
$('btn-paste-nodes').addEventListener('click', pasteNodes)

// ---------------------------------------------------------------------------
// Canvas: hit testing, dragging, box selection, touch
// ---------------------------------------------------------------------------

let hitPx = 8

function hitTest(sx: number, sy: number): Handle | null {
  const t = track()
  let best = -1
  let bestD = hitPx
  for (const [i, [x, y]] of t.points.entries()) {
    const [px, py] = toScreen(x, y)
    const d = Math.hypot(sx - px, sy - py)
    if (d <= bestD) {
      best = i
      bestD = d
    }
  }
  if (best >= 0) return { kind: 'node', index: best }
  const [ssx, ssy] = toScreen(t.startX / S, t.startY / S)
  const reach = settings.moto === 'bike' ? Math.max(hitPx + 2, 21 * state.view.scale) : hitPx + 2
  if (Math.abs(sx - ssx) <= reach && sy <= ssy + Math.max(hitPx, 7 * state.view.scale) && sy >= ssy - Math.max(hitPx + 2, 24 * state.view.scale)) {
    return { kind: 'start' }
  }
  const [fsx] = toScreen(t.finishX / S, 0)
  if (Math.abs(sx - fsx) <= Math.max(5, hitPx - 3)) return { kind: 'finish' }
  return null
}

/** The nearest point on a line to the cursor, as [segment index, x, y], or null. */
function hitSegment(sx: number, sy: number): [number, number, number] | null {
  const pts = track().points
  for (let i = 0; i + 1 < pts.length; ++i) {
    const [ax, ay] = toScreen(pts[i][0], pts[i][1])
    const [bx, by] = toScreen(pts[i + 1][0], pts[i + 1][1])
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const u = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / len2))
    if (Math.hypot(sx - (ax + u * dx), sy - (ay + u * dy)) <= hitPx) {
      const x = Math.round(pts[i][0] + u * (pts[i + 1][0] - pts[i][0]))
      const lineY = pts[i + 1][0] === pts[i][0] ? pts[i][1] : pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * (x - pts[i][0])) / (pts[i + 1][0] - pts[i][0])
      return [i, x, Math.round(lineY)]
    }
  }
  return null
}

type DragHandle = Handle | { kind: 'track' } | { kind: 'pan' } | { kind: 'box'; additive: boolean }

interface Drag {
  handle: DragHandle
  pointerId: number
  startSx: number
  startSy: number
  startWorld: [number, number]
  orig: Track
  origSelection: number[]
  view: { ox: number; oy: number }
  moved: boolean
  box: { x: number; y: number; w: number; h: number } | null
  label: string
}

let drag: Drag | null = null
let spaceDown = false
const touches = new Map<number, { x: number; y: number }>()
let pinch: { dist: number; mx: number; my: number } | null = null

function localPos(e: PointerEvent | MouseEvent | WheelEvent): [number, number] {
  const rect = canvas.getBoundingClientRect()
  return [e.clientX - rect.left, e.clientY - rect.top]
}

function beginDrag(e: PointerEvent, handle: DragHandle, label: string): void {
  const [sx, sy] = localPos(e)
  drag = {
    handle,
    pointerId: e.pointerId,
    startSx: sx,
    startSy: sy,
    startWorld: toWorld(sx, sy),
    orig: track(),
    origSelection: [...state.selection],
    view: { ...state.view },
    moved: false,
    box: null,
    label,
  }
}

/** Ends a drag; the change it made becomes one history step. */
function endDrag(): void {
  const d = drag
  drag = null
  $('drag-tip').hidden = true
  if (d === null) return
  const k = d.handle.kind
  if (k === 'pan' || k === 'box') {
    render()
    return
  }
  if (!d.moved || track() === d.orig) {
    render()
    return
  }
  let t = track()
  // Alt lets one node pass its neighbours: put it back in x order now.
  if (k === 'node' && state.selection.length === 1) {
    const i = state.selection[0]
    const order = t.points.map((p, j) => [p, j] as const).sort((a, b) => a[0][0] - b[0][0] || a[1] - b[1])
    if (order.some(([, j], k2) => j !== k2)) {
      t = { ...t, points: order.map(([p]) => p) }
      state.selection = [order.findIndex(([, j]) => j === i)]
      state.pack.levels[state.level][state.track] = t
    }
  }
  const vb: View = { level: state.level, track: state.track, selection: d.origSelection }
  history.recordTrack(d.label, state.level, state.track, d.orig, t, vb, view())
  changed()
}

function showTip(sx: number, sy: number, text: string, bad = false): void {
  const tip = $('drag-tip')
  tip.textContent = text
  tip.classList.toggle('bad', bad)
  tip.style.left = `${sx + 14}px`
  tip.style.top = `${sy + 14}px`
  tip.hidden = false
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault())

canvas.addEventListener('pointerdown', (e) => {
  // Commit and leave any inspector field first, so a typed value can't land on the node clicked next.
  if (document.activeElement instanceof HTMLElement && document.activeElement !== canvas) document.activeElement.blur()
  canvas.focus({ preventScroll: true })
  hitPx = e.pointerType === 'touch' ? 18 : 8
  const [sx, sy] = localPos(e)
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: sx, y: sy })
    if (touches.size === 2) {
      // Two fingers: pinch and pan; whatever the first finger started ends here.
      endDrag()
      const [a, b] = [...touches.values()]
      pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }
      return
    }
  }
  canvas.setPointerCapture(e.pointerId)
  const [wx, wy] = toWorld(sx, sy)

  if (e.button === 1 || (e.button === 0 && spaceDown)) {
    beginDrag(e, { kind: 'pan' }, '')
    return
  }
  if (e.button === 2) {
    setTool('select')
    return
  }
  if (e.button !== 0) return

  const hit = hitTest(sx, sy)
  switch (state.tool) {
    case 'select': {
      if (hit === null) {
        if (!e.shiftKey) state.selection = []
        beginDrag(e, { kind: 'box', additive: e.shiftKey }, '')
      } else if (hit.kind === 'node') {
        if (e.shiftKey) {
          const s = new Set(state.selection)
          if (s.has(hit.index)) s.delete(hit.index)
          else s.add(hit.index)
          state.selection = [...s].sort((a, b) => a - b)
        } else if (!state.selection.includes(hit.index)) {
          state.selection = [hit.index]
        }
        if (state.selection.includes(hit.index)) beginDrag(e, hit, state.selection.length > 1 ? `Move ${state.selection.length} nodes` : 'Move node')
      } else {
        beginDrag(e, hit, hit.kind === 'start' ? 'Move start' : 'Move finish')
      }
      render()
      return
    }
    case 'add': {
      const i = insertPoint(snap(wx), snap(wy))
      if (i < 0) flash('There is already a node at that X.', true)
      return
    }
    case 'draw': {
      const pts = track().points
      const x = snap(wx)
      const y = snap(wy)
      if (pts.length > 0 && x <= pts[pts.length - 1][0]) {
        flash('Draw adds to the right end of the track: click further right.', true)
        return
      }
      editPoints('Draw node', [...pts, [x, y]], [pts.length])
      return
    }
    case 'delete': {
      if (hit?.kind === 'node') deleteNodes([hit.index])
      return
    }
    case 'move': {
      beginDrag(e, { kind: 'track' }, 'Move track')
      return
    }
  }
})

canvas.addEventListener('pointermove', (e) => {
  const [sx, sy] = localPos(e)
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId, { x: sx, y: sy })
    if (pinch !== null && touches.size === 2) {
      const [a, b] = [...touches.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2
      state.view.ox += mx - pinch.mx
      state.view.oy += my - pinch.my
      zoomAt(mx, my, dist / Math.max(1, pinch.dist))
      pinch = { dist, mx, my }
      return
    }
  }
  const [wx, wy] = toWorld(sx, sy)
  state.mouse = { wx, wy, sx, sy }
  $('st-pos').textContent = `x ${Math.round(wx)}  y ${Math.round(wy)}`

  if (drag === null) {
    const hover = state.tool === 'select' || state.tool === 'delete' ? hitTest(sx, sy) : null
    state.hover = hover
    canvas.style.cursor = spaceDown ? 'grab' : hover !== null ? (hover.kind === 'finish' ? 'ew-resize' : 'pointer') : state.tool === 'move' ? 'move' : state.tool === 'select' ? 'default' : 'crosshair'
    draw()
    return
  }
  if (e.pointerId !== drag.pointerId) return
  if (!drag.moved && Math.hypot(sx - drag.startSx, sy - drag.startSy) < 3) return
  drag.moved = true
  const t = drag.orig
  const h = drag.handle
  const level = state.pack.levels[state.level]
  if (h.kind === 'pan') {
    state.view.ox = drag.view.ox + (sx - drag.startSx)
    state.view.oy = drag.view.oy + (sy - drag.startSy)
  } else if (h.kind === 'box') {
    const x = Math.min(sx, drag.startSx)
    const y = Math.min(sy, drag.startSy)
    drag.box = { x, y, w: Math.abs(sx - drag.startSx), h: Math.abs(sy - drag.startSy) }
    const inside: number[] = []
    for (const [i, [px, py]] of t.points.entries()) {
      const [qx, qy] = toScreen(px, py)
      if (qx >= x && qx <= x + drag.box.w && qy >= y && qy <= y + drag.box.h) inside.push(i)
    }
    state.selection = h.additive ? [...new Set([...drag.origSelection, ...inside])].sort((a, b) => a - b) : inside
  } else if (h.kind === 'track') {
    const dx = snap(wx - drag.startWorld[0])
    const dy = snap(wy - drag.startWorld[1])
    level[state.track] = {
      ...t,
      points: t.points.map(([x, y]) => [x + dx, y + dy]),
      startX: t.startX + dx * S,
      startY: t.startY + dy * S,
      finishX: t.finishX + dx * S,
      finishY: t.finishY + dy * S,
    }
    showTip(sx, sy, `move ${dx}, ${dy}`)
  } else if (h.kind === 'node') {
    const anchor = t.points[h.index]
    const tx = snap(anchor[0] + (wx - drag.startWorld[0]))
    const ty = snap(anchor[1] + (wy - drag.startWorld[1]))
    let pts: Points
    let dxUsed = tx - anchor[0]
    if (e.altKey && state.selection.length === 1) {
      pts = t.points.map((p, i) => (i === h.index ? [tx, ty] : p))
    } else {
      const r = moveSelection(t.points, state.selection, tx - anchor[0], ty - anchor[1])
      pts = r.points
      dxUsed = r.dx
    }
    level[state.track] = { ...t, points: pts }
    const [nx, ny] = pts[h.index]
    const prev = pts[h.index - 1]
    const ang = prev !== undefined ? Math.round((Math.atan2(ny - prev[1], nx - prev[0]) * 180) / Math.PI) : 0
    const len = prev !== undefined ? Math.round(Math.hypot(nx - prev[0], ny - prev[1])) : 0
    const passes = (prev !== undefined && nx <= prev[0]) || (pts[h.index + 1] !== undefined && nx >= pts[h.index + 1][0])
    showTip(
      sx,
      sy,
      `node ${h.index + 1} · ${nx}, ${ny}${prev !== undefined ? ` · ${ang}° · ${len} long` : ''}${dxUsed !== tx - anchor[0] && !e.altKey ? ' · held by a neighbour (Alt: pass it)' : ''}${passes ? ' · the game would drop it here; it is reordered when you let go' : ''}`,
      passes,
    )
  } else if (h.kind === 'start') {
    const x = snap(wx) * S
    const ground = groundUnderWheels(t, x)
    const free = e.altKey || !$<HTMLInputElement>('start-snap').checked
    const y = free ? snap(wy) * S : ground + SPAWN.fixClearance * S
    level[state.track] = { ...t, startX: x, startY: y }
    const over = Math.round((y - ground) / S)
    showTip(sx, sy, `start ${x / S}, ${Math.round(y / S)} · ${over} over the ground${free ? '' : ' (snapped; Alt: free)'}`, over < SPAWN.safeClearance)
  } else if (h.kind === 'finish') {
    if (e.altKey) {
      level[state.track] = { ...t, finishX: snap(wx) * S }
      showTip(sx, sy, `finish line ${snap(wx)} (free)`)
    } else {
      // Snap to the nearest node the game keeps: the flag then lands exactly on it.
      const kept = keptIndices(t.points)
      let best = kept[0]
      for (const i of kept) if (Math.abs(t.points[i][0] - wx) < Math.abs(t.points[best][0] - wx)) best = i
      level[state.track] = { ...t, finishX: finishOnPoint(t.points[best][0]) }
      showTip(sx, sy, `finish flag on node ${best + 1} (Alt: free)`)
    }
  }
  render()
})

const endPointer = (e: PointerEvent) => {
  if (e.pointerType === 'touch') {
    touches.delete(e.pointerId)
    if (touches.size < 2) pinch = null
  }
  if (drag !== null && e.pointerId === drag.pointerId) endDrag()
}
canvas.addEventListener('pointerup', endPointer)
canvas.addEventListener('pointercancel', endPointer)
canvas.addEventListener('lostpointercapture', endPointer)

canvas.addEventListener('pointerleave', () => {
  state.mouse = null
  state.hover = null
  draw()
})

canvas.addEventListener('dblclick', (e) => {
  if (state.tool !== 'select') return
  const [sx, sy] = localPos(e)
  if (hitTest(sx, sy)?.kind === 'node') return
  const seg = hitSegment(sx, sy)
  if (seg === null) return
  if (insertPoint(seg[1], seg[2]) < 0) flash('There is already a node at that X.', true)
})

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    const [sx, sy] = localPos(e)
    const mouseWheel = e.deltaMode !== 0 || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 40)
    const zoom = e.ctrlKey || e.metaKey || settings.wheel === 'zoom' || (settings.wheel === 'auto' && mouseWheel && !e.shiftKey)
    if (zoom) {
      zoomAt(sx, sy, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.01 : 0.0015)))
    } else {
      const k = e.deltaMode === 1 ? 16 : 1
      state.view.ox -= (e.shiftKey ? e.deltaY : e.deltaX) * k
      state.view.oy -= (e.shiftKey ? 0 : e.deltaY) * k
      render()
    }
  },
  { passive: false },
)

// Minimap: click or drag to move the view there.
function minimapJump(e: PointerEvent): void {
  const m = minimapTransform()
  if (m === null) return
  const rect = minimap.getBoundingClientRect()
  const wx = (e.clientX - rect.left - m.ox) / m.k
  const pts = track().points
  const i = Math.max(0, pts.findIndex(([x]) => x >= wx))
  const wy = pts[i]?.[1] ?? 0
  state.view.ox = canvas.clientWidth / 2 - wx * state.view.scale
  state.view.oy = canvas.clientHeight / 2 + wy * state.view.scale
  render()
}
minimap.addEventListener('pointerdown', (e) => {
  minimap.setPointerCapture(e.pointerId)
  minimapJump(e)
})
minimap.addEventListener('pointermove', (e) => {
  if (minimap.hasPointerCapture(e.pointerId)) minimapJump(e)
})

function setTool(tool: Tool): void {
  state.tool = tool
  render()
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool as Tool))

$<HTMLInputElement>('grid-on').addEventListener('change', (e) => {
  state.grid.on = (e.target as HTMLInputElement).checked
  render()
})
$<HTMLInputElement>('grid-snap').addEventListener('change', (e) => (state.grid.snap = (e.target as HTMLInputElement).checked))
$<HTMLInputElement>('grid-size').addEventListener('change', (e) => {
  state.grid.size = Math.max(1, Math.round(Number((e.target as HTMLInputElement).value)) || 20)
  render()
})
$<HTMLInputElement>('hints-on').addEventListener('change', (e) => {
  state.hints = (e.target as HTMLInputElement).checked
  render()
})
$('btn-fit').addEventListener('click', fit)
$('btn-undo').addEventListener('click', undo)
$('btn-redo').addEventListener('click', redo)

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

function confirmDiscard(): boolean {
  return !dirty() || window.confirm('This pack has unsaved changes. Discard them? (A draft is kept: File > Recover drafts.)')
}

function adopt(pack: Pack, label: string, source: DraftSource | null, opts: { warnings?: string[]; encoding?: NameEncoding; dirty?: boolean } = {}): void {
  state.pack = pack
  state.label = label
  state.source = source
  state.encoding = opts.encoding ?? guessEncoding(pack)
  state.loadWarnings = opts.warnings ?? []
  history.clear()
  state.level = 0
  state.track = 0
  state.trackByLevel = [0, 0, 0]
  state.listSel = new Set([0])
  state.selection = []
  state.ghost = null
  state.savedTracks = new WeakSet(opts.dirty ? [] : pack.levels.flat())
  state.savedSeq = ++state.changeSeq
  if (opts.dirty) ++state.changeSeq
  render({ list: true })
  requestAnimationFrame(fit)
  void writeDraft()
}

function loadBytes(bytes: Uint8Array, label: string, source: DraftSource | null): boolean {
  let result
  try {
    result = parsePack(bytes)
  } catch (error) {
    flash(`Could not open ${label}: ${error instanceof Error ? error.message : String(error)}`, true)
    return false
  }
  adopt(result.pack, label, source, { warnings: result.warnings })
  if (result.warnings.length > 0) {
    banner(`${label} opened with ${result.warnings.length} problem(s) in the file.`, [
      ['Show', openProblems],
      ['Repair…', openRepair],
    ])
  } else {
    flash(`Opened ${label}`)
  }
  if (source !== null) addRecent(source)
  return true
}

class ApiError extends Error {
  readonly status: number
  readonly body: Record<string, unknown>

  constructor(message: string, status: number, body: Record<string, unknown>) {
    super(message)
    this.status = status
    this.body = body
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    let body: Record<string, unknown> = {}
    try {
      body = (await res.json()) as Record<string, unknown>
    } catch {
      /* not JSON */
    }
    throw new ApiError(typeof body.error === 'string' ? body.error : `HTTP ${res.status}`, res.status, body)
  }
  return (res.headers.get('Content-Type') ?? '').includes('json') ? ((await res.json()) as T) : ((await res.arrayBuffer()) as T)
}

function putFile(root: string, path: string, bytes: Uint8Array, createOnly: boolean): Promise<{ path: string; size: number }> {
  return api(`${API}/file?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream', 'X-GD-Editor': '1', ...(createOnly ? { 'If-None-Match': '*' } : {}) },
    body: bytes as BodyInit,
  })
}

async function fetchPack(root: string, path: string): Promise<Uint8Array> {
  return new Uint8Array(await api<ArrayBuffer>(`${API}/file?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}`))
}

let roots: RootListing[] = []
async function loadRoots(): Promise<RootListing[]> {
  roots = await api<RootListing[]>(`${API}/roots`)
  return roots
}

function recent(): DraftSource[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as DraftSource[]
  } catch {
    return []
  }
}

function addRecent(s: DraftSource): void {
  const list = [s, ...recent().filter((r) => r.root !== s.root || r.path !== s.path)].slice(0, 8)
  localStorage.setItem(RECENT_KEY, JSON.stringify(list))
}

type OpenMode = { kind: 'open' } | { kind: 'pick' }
let openMode: OpenMode = { kind: 'open' }
let searchTimer = 0
let searchHits: { root: string; path: string; level: number; index: number; name: string }[] = []

async function openDialog(mode: OpenMode): Promise<void> {
  if (mode.kind === 'open' && !confirmDiscard()) return
  openMode = mode
  try {
    await loadRoots()
  } catch (error) {
    flash(`Could not list packs: ${error instanceof Error ? error.message : String(error)}`, true)
    return
  }
  $('open-title').textContent = mode.kind === 'open' ? 'Open a pack' : 'Add tracks from a pack'
  const filter = $<HTMLInputElement>('open-filter')
  filter.value = ''
  searchHits = []
  renderOpenList()
  closeMenus()
  $<HTMLDialogElement>('dlg-open').showModal()
  filter.focus()
}

function item(text: string, meta: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'item'
  const name = document.createElement('span')
  name.textContent = text
  const m = document.createElement('span')
  m.className = 'meta'
  m.textContent = meta
  b.append(name, m)
  b.addEventListener('click', onClick)
  return b
}

function heading(text: string): HTMLElement {
  const h = document.createElement('h3')
  h.textContent = text
  return h
}

function renderOpenList(): void {
  const q = $<HTMLInputElement>('open-filter').value.trim().toLowerCase()
  const byDate = $<HTMLSelectElement>('open-sort').value === 'date'
  const out: HTMLElement[] = []
  const choose = (root: string, path: string, level?: number, index?: number) => {
    $<HTMLDialogElement>('dlg-open').close()
    if (openMode.kind === 'pick') void pickFrom(root, path)
    else void openFile(root, path, level, index)
  }
  const rec = recent().filter((r) => q === '' || r.path.toLowerCase().includes(q))
  if (rec.length > 0) {
    out.push(heading('Recent'))
    for (const r of rec) out.push(item(r.path, roots.find((x) => x.id === r.root)?.label ?? r.root, () => choose(r.root, r.path)))
  }
  if (searchHits.length > 0) {
    out.push(heading(`Tracks named “${q}” · ${searchHits.length}${searchHits.length >= 300 ? '+' : ''}`))
    for (const hit of searchHits.slice(0, 120)) {
      out.push(item(hit.name, `${LEVEL_NAMES[hit.level]} #${hit.index + 1} · ${hit.path}`, () => choose(hit.root, hit.path, hit.level, hit.index)))
    }
  }
  for (const root of roots) {
    const files = root.files.filter((f) => f.path.toLowerCase().includes(q))
    if (byDate) files.sort((a, b) => b.mtime - a.mtime)
    out.push(heading(`${root.label}${root.writable ? '' : ' (read-only: Save as makes a copy)'} · ${files.length}`))
    for (const f of files.slice(0, 300)) {
      out.push(item(f.path, `${(f.size / 1024).toFixed(1)} KB · ${new Date(f.mtime).toLocaleDateString()}`, () => choose(root.id, f.path)))
    }
    if (files.length > 300) {
      const more = document.createElement('p')
      more.className = 'ed-muted'
      more.textContent = `${files.length - 300} more: type to narrow the list`
      out.push(more)
    }
  }
  $('open-list').replaceChildren(...out)
}

$<HTMLInputElement>('open-filter').addEventListener('input', (e) => {
  renderOpenList()
  const q = (e.target as HTMLInputElement).value.trim()
  window.clearTimeout(searchTimer)
  if (q.length < 3) {
    searchHits = []
    return
  }
  searchTimer = window.setTimeout(async () => {
    try {
      searchHits = await api(`${API}/search?q=${encodeURIComponent(q)}`)
    } catch {
      searchHits = []
    }
    renderOpenList()
  }, 300)
})
$('open-sort').addEventListener('change', renderOpenList)

async function openFile(root: string, path: string, level?: number, index?: number): Promise<void> {
  try {
    const bytes = await fetchPack(root, path)
    const writable = roots.find((r) => r.id === root)?.writable ?? false
    if (loadBytes(bytes, path.split('/').pop() ?? path, { root, path, writable }) && level !== undefined && index !== undefined) {
      selectTrack(level, index)
    }
  } catch (error) {
    flash(`Could not open ${path}: ${error instanceof Error ? error.message : String(error)}`, true)
  }
}

async function pickFrom(root: string, path: string): Promise<void> {
  let pack: Pack
  try {
    pack = parsePack(await fetchPack(root, path)).pack
  } catch (error) {
    flash(`Could not read ${path}: ${error instanceof Error ? error.message : String(error)}`, true)
    return
  }
  const enc = guessEncoding(pack)
  $('pick-title').textContent = `Add tracks from ${path.split('/').pop()} to ${LEVEL_NAMES[state.level]}`
  const out: HTMLElement[] = []
  const boxes: [HTMLInputElement, Track][] = []
  pack.levels.forEach((tracks, level) => {
    out.push(heading(`${LEVEL_NAMES[level]} · ${tracks.length}`))
    tracks.forEach((t, i) => {
      const label = document.createElement('label')
      const cb = document.createElement('input')
      cb.type = 'checkbox'
      boxes.push([cb, t])
      const w = worst(geoIssues(t))
      label.append(cb, `${i + 1}. ${trackName(t, enc) || '(no name)'}${w === 'error' ? ' ●' : ''}`)
      out.push(label)
    })
  })
  $('pick-list').replaceChildren(...out)
  const dlg = $<HTMLDialogElement>('dlg-pick')
  dlg.returnValue = ''
  dlg.showModal()
  await new Promise<void>((resolve) => dlg.addEventListener('close', () => resolve(), { once: true }))
  if (dlg.returnValue !== 'ok') return
  const chosen = boxes.filter(([cb]) => cb.checked).map(([, t]) => t)
  if (chosen.length === 0) return
  // Names keep their bytes; a pack using the other encoding shows them as written.
  editList(`Add ${chosen.length} track(s) from ${path.split('/').pop()}`, (levels) => {
    const at = levels[state.level].length
    levels[state.level].push(...chosen.map(cloneTrack))
    return { track: at, listSel: chosen.map((_, k) => at + k) }
  })
}
$('pick-all').addEventListener('click', () => {
  for (const cb of $('pick-list').querySelectorAll('input')) cb.checked = true
})
$('pick-none').addEventListener('click', () => {
  for (const cb of $('pick-list').querySelectorAll('input')) cb.checked = false
})

/** Serializes the pack after checking the game would take it; null if the user stops. */
function packForSaving(): Uint8Array | null {
  let bytes: Uint8Array
  try {
    bytes = serializePack(state.pack)
  } catch (error) {
    flash(`Not saved: ${error instanceof Error ? error.message : String(error)}`, true)
    return null
  }
  const refusal = packIssues(state.pack)[0] ?? validatePack(bytes)
  if (refusal !== null && refusal !== undefined && !window.confirm(`The game will refuse this pack:\n${refusal}\n\nSave anyway?`)) return null
  const standIns = state.pack.levels.flat().filter((t) => t.placeholder).length
  if (standIns > 0 && !window.confirm(`${standIns} track(s) could not be read from the original file and are stand-in starter tracks. Save them as they are?`)) return null
  return bytes
}

function markSaved(seq: number): void {
  state.savedSeq = seq
  state.savedTracks = new WeakSet(state.pack.levels.flat())
  if (!dirty()) void writeDraft()
  render({ list: true })
}

async function writeTo(source: DraftSource, createOnly = false): Promise<boolean> {
  const bytes = packForSaving()
  if (bytes === null) return false
  const seq = state.changeSeq
  try {
    const r = await putFile(source.root, source.path, bytes, createOnly)
    state.source = { ...source, path: r.path }
    state.label = r.path.split('/').pop() ?? r.path
    addRecent(state.source)
    markSaved(seq)
    flash(`Saved ${r.path} (${bytes.length} bytes)`)
    return true
  } catch (error) {
    if (error instanceof ApiError && error.status === 412) throw error
    flash(`Not saved: ${error instanceof Error ? error.message : String(error)}`, true)
    return false
  }
}

async function save(): Promise<void> {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  if (!state.apiAvailable) {
    download()
    return
  }
  if (state.source !== null && state.source.writable) await writeTo(state.source)
  else await saveAs()
}

async function saveAs(): Promise<void> {
  closeMenus()
  if (!state.apiAvailable) return
  try {
    await loadRoots()
  } catch (error) {
    flash(`Could not reach the file API: ${error instanceof Error ? error.message : String(error)}`, true)
    return
  }
  const ws = roots.find((r) => r.id === 'workspace')
  if (ws === undefined) return
  $('save-dir').textContent = ws.dir
  const name = $<HTMLInputElement>('save-name')
  const err = $('save-err')
  err.hidden = true
  name.value = state.label.toLowerCase().endsWith('.mrg') ? state.label : `${state.label}.mrg`
  const dlg = $<HTMLDialogElement>('dlg-save-as')
  for (;;) {
    dlg.returnValue = ''
    dlg.showModal()
    name.focus()
    name.setSelectionRange(0, Math.max(0, name.value.length - 4))
    await new Promise<void>((resolve) => dlg.addEventListener('close', () => resolve(), { once: true }))
    if (dlg.returnValue !== 'ok') return
    let file = name.value.trim()
    const bad = file === '' ? 'Type a file name.' : /[/\\:*?"<>|]/.test(file) || file.startsWith('.') ? 'A name can’t contain / \\ : * ? " < > | or start with a dot.' : null
    if (bad !== null) {
      err.textContent = bad
      err.hidden = false
      continue
    }
    if (!file.toLowerCase().endsWith('.mrg')) file += '.mrg'
    try {
      await writeTo({ root: ws.id, path: file, writable: true }, true)
      return
    } catch (error) {
      if (error instanceof ApiError && error.status === 412) {
        const existing = typeof error.body.path === 'string' ? error.body.path : file
        if (window.confirm(`${existing} already exists. Replace it? (The old one is kept in .backups.)`)) {
          await writeTo({ root: ws.id, path: existing, writable: true })
          return
        }
        continue
      }
      return
    }
  }
}

function downloadBytes(bytes: Uint8Array, name: string): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }))
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function download(): void {
  closeMenus()
  const bytes = packForSaving()
  if (bytes === null) return
  downloadBytes(bytes, state.label.toLowerCase().endsWith('.mrg') ? state.label : `${state.label}.mrg`)
  if (state.source === null) markSaved(state.changeSeq)
}

function exportTrack(): void {
  closeMenus()
  let bytes: Uint8Array
  try {
    bytes = singleTrackPack(track())
  } catch (error) {
    flash(`Not exported: ${error instanceof Error ? error.message : String(error)}`, true)
    return
  }
  downloadBytes(bytes, `${(nameOf(track()) || 'track').replace(/[^\w\- ]+/g, '_')}.mrg`)
}

function closeMenus(): void {
  $<HTMLDetailsElement>('file-menu').open = false
}

$('btn-new').addEventListener('click', () => {
  closeMenus()
  if (!confirmDiscard()) return
  adopt(emptyPack(), 'untitled.mrg', null)
  flash('New pack: one starter track in each level.')
})
$('btn-open').addEventListener('click', () => void openDialog({ kind: 'open' }))
$('btn-add-from').addEventListener('click', () => void openDialog({ kind: 'pick' }))
$('btn-save').addEventListener('click', () => void save())
$('btn-save-as').addEventListener('click', () => void saveAs())
$('btn-download').addEventListener('click', download)
$('btn-export-track').addEventListener('click', exportTrack)
$<HTMLInputElement>('file-import').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  closeMenus()
  if (file === undefined || !confirmDiscard()) return
  loadBytes(new Uint8Array(await file.arrayBuffer()), file.name, null)
})
document.addEventListener('click', (e) => {
  const menu = $<HTMLDetailsElement>('file-menu')
  if (menu.open && !menu.contains(e.target as Node)) menu.open = false
})

window.addEventListener('beforeunload', (e) => {
  if (dirty()) e.preventDefault()
})

// ---------------------------------------------------------------------------
// Problems, repair and recovery
// ---------------------------------------------------------------------------

let problemsRun = 0
function openProblems(): void {
  closeMenus()
  const dlg = $<HTMLDialogElement>('dlg-problems')
  const list = $('problems-list')
  const summary = $('problems-summary')
  const run = ++problemsRun
  const out: HTMLElement[] = []
  for (const w of [...state.loadWarnings, ...packIssues(state.pack).filter((x) => !x.includes('keeps fewer'))]) {
    const p = document.createElement('p')
    p.className = 'ed-warn'
    p.textContent = w
    out.push(p)
  }
  list.replaceChildren(...out)
  if (!dlg.open) dlg.showModal()
  // Check every track with the physics, a slice at a time so the page stays responsive.
  const all = state.pack.levels.flatMap((tracks, level) => tracks.map((t, index) => ({ t, level, index })))
  let i = 0
  let errors = 0
  let warnings = 0
  let shown = 0
  const step = () => {
    if (run !== problemsRun || !dlg.open) return
    const end = Math.min(all.length, i + 40)
    for (; i < end; ++i) {
      const { t, level, index } = all[i]
      const issues = checkedIssues(t)
      if (issues.length === 0) continue
      errors += issues.filter((x) => x.severity === 'error').length
      warnings += issues.filter((x) => x.severity === 'warning').length
      if (shown++ > 600) continue
      list.append(
        item(`${LEVEL_NAMES[level]} #${index + 1} ${nameOf(t) || '(no name)'}`, issues.map((x) => x.message).join(' · '), () => {
          dlg.close()
          selectTrack(level, index)
        }),
      )
    }
    summary.textContent = `${i < all.length ? `Checking ${i} of ${all.length} tracks with the game's physics… ` : `${all.length} tracks checked. `}${errors} error(s), ${warnings} warning(s).${shown > 600 ? ' The first 600 tracks with problems are listed.' : ''}`
    if (i < all.length) window.setTimeout(step, 0)
  }
  step()
}
$('btn-problems').addEventListener('click', openProblems)
$('problems-repair').addEventListener('click', () => {
  $<HTMLDialogElement>('dlg-problems').close()
  openRepair()
})

function describeFix(before: Track, after: Track): string[] {
  const out: string[] = []
  if (after.points.length < before.points.length) out.push(`removed ${before.points.length - after.points.length} point(s) the game drops`)
  if (after.finishX !== before.finishX) out.push('finish moved to the last point')
  if (after.startX !== before.startX) out.push('start moved into the track')
  if (after.startY !== before.startY) out.push(`start lifted to ${Math.round((after.startY - groundUnderWheels(after, after.startX)) / S)} over the ground`)
  return out
}

function openRepair(): void {
  closeMenus()
  const plan: { level: number; index: number; after: Track | null; text: string }[] = []
  state.pack.levels.forEach((tracks, level) => {
    tracks.forEach((t, index) => {
      const where = `${LEVEL_NAMES[level]} #${index + 1} “${nameOf(t) || '(no name)'}”`
      if (t.placeholder) {
        plan.push({ level, index, after: null, text: `${where}: remove (the file's data for it was unreadable)` })
        return
      }
      const issues = checkedIssues(t)
      const fixes = [...new Set(issues.filter((i) => i.fix !== undefined && (i.severity === 'error' || i.kind === 'dropped-points')).map((i) => i.fix as FixKind))]
      if (fixes.length === 0) return
      fixes.sort((a, b) => ['drop-points', 'flags', 'start'].indexOf(a) - ['drop-points', 'flags', 'start'].indexOf(b))
      let next = t
      for (const f of fixes) next = applyFix(next, f)
      const left = checkedIssues(next).filter((i) => i.severity === 'error')
      const what = describeFix(t, next)
      if (what.length === 0) return
      plan.push({ level, index, after: next, text: `${where}: ${what.join(', ')}${left.length > 0 ? ` (still: ${left[0].message})` : ''}` })
    })
  })
  const empty = [0, 1, 2].filter((l) => state.pack.levels[l].filter((t) => !t.placeholder).length === 0)
  const ul = $('repair-list')
  const items = [...plan.map((p) => p.text), ...empty.map((l) => `${LEVEL_NAMES[l]}: add a starter track (a level needs at least one)`)]
  ul.replaceChildren(
    ...(items.length === 0 ? ['Nothing to repair: every track loads, starts safely and can be finished.'] : items.slice(0, 1000)).map((text) => {
      const li = document.createElement('li')
      li.textContent = text
      return li
    }),
  )
  $<HTMLButtonElement>('repair-ok').disabled = items.length === 0
  const dlg = $<HTMLDialogElement>('dlg-repair')
  dlg.returnValue = ''
  dlg.showModal()
  dlg.addEventListener(
    'close',
    () => {
      if (dlg.returnValue !== 'ok' || items.length === 0) return
      editList(`Repair pack (${items.length})`, (levels) => {
        for (const p of plan) if (p.after !== null) levels[p.level][p.index] = p.after
        for (const p of [...plan].reverse()) if (p.after === null) levels[p.level].splice(p.index, 1)
        for (const l of [0, 1, 2]) if (levels[l].length === 0) levels[l].push(newTrack('Track 1'))
        return { track: Math.min(state.track, levels[state.level].length - 1) }
      })
      state.loadWarnings = []
      flash(`Repaired: ${items.length} change(s). One Undo takes them back.`)
    },
    { once: true },
  )
}
$('btn-repair').addEventListener('click', openRepair)

async function openRecover(): Promise<void> {
  closeMenus()
  let drafts: Draft[] = []
  try {
    drafts = await listDrafts()
  } catch (error) {
    flash(`Drafts are unavailable: ${error instanceof Error ? error.message : String(error)}`, true)
    return
  }
  const list = $('recover-list')
  const dlg = $<HTMLDialogElement>('dlg-recover')
  const render2 = () => {
    list.replaceChildren(
      ...(drafts.length === 0
        ? [heading('No unsaved drafts.')]
        : drafts.map((d) => {
            const row = document.createElement('div')
            row.className = 'ed-row'
            const tracks = d.pack.levels.reduce((n, l) => n + l.length, 0)
            const open = item(`${d.label}${d.id === sid ? ' (this tab)' : ''}`, `${tracks} tracks · ${new Date(d.at).toLocaleString()}`, () => {
              if (!confirmDiscard()) return
              dlg.close()
              restoreDraft(d)
            })
            const del = document.createElement('button')
            del.type = 'button'
            del.textContent = 'Discard'
            del.addEventListener('click', async () => {
              await deleteDraft(d.id)
              drafts = drafts.filter((x) => x.id !== d.id)
              render2()
            })
            row.append(open, del)
            return row
          })),
    )
  }
  render2()
  dlg.showModal()
}
$('btn-recover').addEventListener('click', () => void openRecover())

function restoreDraft(d: Draft): void {
  adopt(d.pack, d.label, d.source, { encoding: d.encoding, dirty: true })
  if (d.id !== sid) void deleteDraft(d.id)
  selectTrack(d.level, d.track)
  flash(`Restored unsaved work from ${new Date(d.at).toLocaleString()}. Earlier undo steps are not kept.`)
}

// ---------------------------------------------------------------------------
// Settings and help
// ---------------------------------------------------------------------------

function saveSettings(): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

$('btn-settings').addEventListener('click', () => {
  closeMenus()
  $<HTMLInputElement>('set-autosave').value = String(settings.autosaveMin)
  $<HTMLSelectElement>('set-newpos').value = settings.newPos
  $<HTMLSelectElement>('set-wheel').value = settings.wheel
  $<HTMLSelectElement>('set-moto').value = settings.moto
  refreshPalette()
  const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#808080')
  $<HTMLInputElement>('set-c-bg').value = hex(settings.colors.bg || palette.stage)
  $<HTMLInputElement>('set-c-line').value = hex(settings.colors.line || palette.track)
  $<HTMLInputElement>('set-c-node').value = hex(settings.colors.node || palette.node)
  $<HTMLDialogElement>('dlg-settings').showModal()
})
$('dlg-settings').addEventListener('change', () => {
  settings.autosaveMin = Math.max(0, Math.min(120, Math.round(Number($<HTMLInputElement>('set-autosave').value)) || 0))
  settings.newPos = $<HTMLSelectElement>('set-newpos').value as Settings['newPos']
  settings.wheel = $<HTMLSelectElement>('set-wheel').value as Settings['wheel']
  settings.moto = $<HTMLSelectElement>('set-moto').value as Settings['moto']
  settings.colors = { bg: $<HTMLInputElement>('set-c-bg').value, line: $<HTMLInputElement>('set-c-line').value, node: $<HTMLInputElement>('set-c-node').value }
  saveSettings()
  scheduleAutosave()
  refreshPalette()
  render({ list: true })
})
$('set-c-reset').addEventListener('click', () => {
  settings.colors = { bg: '', line: '', node: '' }
  saveSettings()
  refreshPalette()
  render({ list: true })
})
$('btn-help').addEventListener('click', () => {
  closeMenus()
  $<HTMLDialogElement>('dlg-help').showModal()
})

// ---------------------------------------------------------------------------
// Test ride: the game runs in an iframe and gets a pack built from the track(s) under test.
// ---------------------------------------------------------------------------

let gameFrame: HTMLIFrameElement | null = null
let gameReady = false
let pending: { pack: ArrayBuffer; track: number } | null = null
let testTarget: { level: number; index: number } | null = null

function sendTest(): void {
  if (gameFrame?.contentWindow == null || pending === null) return
  gameFrame.contentWindow.postMessage(
    { type: 'gd-editor-test', pack: pending.pack, track: pending.track, league: Number($<HTMLSelectElement>('bike').value), perspective: $<HTMLInputElement>('test-3d').checked },
    window.location.origin,
  )
  pending = null
  gameFrame.contentWindow.focus()
}

function testRide(opts: { level?: boolean; fromX?: number } = {}): void {
  let t = track()
  if (opts.fromX !== undefined) t = fixStart({ ...t, startX: Math.round(opts.fromX) * S })
  const tracks = opts.level === true ? state.pack.levels[state.level].map((x, i) => (i === state.track ? t : x)) : [t]
  let bytes: Uint8Array
  try {
    bytes = serializePack({ levels: [tracks, [t], [t]] })
  } catch (error) {
    flash(`Can't test: ${error instanceof Error ? error.message : String(error)}`, true)
    return
  }
  const refusal = validatePack(bytes)
  if (refusal !== null) {
    banner(`The game would refuse this ${opts.level === true ? 'level' : 'track'}: ${refusal}`, [['Problems', openProblems]], true)
    return
  }
  pending = { pack: bytes.slice().buffer, track: opts.level === true ? state.track : 0 }
  testTarget = { level: state.level, index: state.track }
  $('test-title').textContent = `${opts.level === true ? 'Test level' : 'Test ride'}: ${nameOf(t) || '(no name)'}${opts.fromX !== undefined ? ` from x ${Math.round(opts.fromX)}` : ''}`
  $('test-error').hidden = true
  const dlg = $<HTMLDialogElement>('dlg-test')
  if (!dlg.open) dlg.showModal()
  if (gameFrame === null) {
    gameFrame = document.createElement('iframe')
    gameFrame.src = `${BASE}?editor-test`
    gameFrame.title = 'Gravity Defied test ride'
    $('test-frame').append(gameFrame)
  } else if (gameReady) {
    sendTest()
  }
}

window.addEventListener('message', (e: MessageEvent) => {
  if (e.origin !== window.location.origin || gameFrame === null || e.source !== gameFrame.contentWindow) return
  const data = e.data as { type?: string; error?: string | null; outcome?: 'crash' | 'finish'; points?: number[]; timeMs?: number }
  if (data.type === 'gd-editor-ready') {
    gameReady = true
    sendTest()
  } else if (data.type === 'gd-editor-test-result' && data.error) {
    const err = $('test-error')
    err.textContent = `The game refused the track: ${data.error}`
    err.hidden = false
    gameFrame.contentWindow?.postMessage({ type: 'gd-editor-pause' }, window.location.origin)
  } else if (data.type === 'gd-editor-trace' && testTarget !== null && Array.isArray(data.points) && (data.outcome === 'crash' || data.outcome === 'finish')) {
    state.ghost = { ...testTarget, points: data.points, outcome: data.outcome, timeMs: data.timeMs ?? 0 }
    render()
  }
})

$('btn-test').addEventListener('click', () => testRide())
$('btn-test-level').addEventListener('click', () => testRide({ level: true }))
$('test-restart').addEventListener('click', () => testRide())
$('test-close').addEventListener('click', () => $<HTMLDialogElement>('dlg-test').close())
$('dlg-test').addEventListener('close', () => {
  gameFrame?.contentWindow?.postMessage({ type: 'gd-editor-pause' }, window.location.origin)
  canvas.focus()
  const g = state.ghost
  if (g !== null && g.level === state.level && g.index === state.track) {
    flash(g.outcome === 'finish' ? `Finished in ${(g.timeMs / 1000).toFixed(2)} s.` : `Crashed at x ${g.points[g.points.length - 2]}: the dotted line shows the ride.`)
  }
})
$('btn-ghost-clear').addEventListener('click', () => {
  state.ghost = null
  render()
})

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------

function isTextField(el: Element | null): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  if (el instanceof HTMLInputElement) return !['checkbox', 'radio', 'button', 'submit', 'color', 'file'].includes(el.type)
  return el instanceof HTMLElement && el.isContentEditable
}

window.addEventListener('keydown', (e) => {
  const dialogOpen = document.querySelector('dialog[open]') !== null
  const mod = e.ctrlKey || e.metaKey
  const k = e.key.toLowerCase()
  if (mod && k === 's') {
    e.preventDefault()
    if (!dialogOpen) void save()
    return
  }
  if (mod && k === 'o') {
    e.preventDefault()
    if (!dialogOpen && state.apiAvailable) void openDialog({ kind: 'open' })
    return
  }
  const target = e.target instanceof Element ? e.target : null
  if (dialogOpen || isTextField(target)) return
  if (target?.closest('#track-list') != null && ['arrowup', 'arrowdown', 'enter', 'delete', 'backspace'].includes(k)) return
  if (mod && k === 'z') {
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
    return
  }
  if (mod && k === 'y') {
    e.preventDefault()
    redo()
    return
  }
  if (mod && k === 'a') {
    e.preventDefault()
    state.selection = track().points.map((_, i) => i)
    render()
    return
  }
  if (mod && k === 'c') {
    copyNodes()
    return
  }
  if (mod && k === 'v') {
    pasteNodes()
    return
  }
  if (mod) return
  if (e.key === ' ') {
    if (target === null || target === document.body || target === canvas) {
      spaceDown = true
      canvas.style.cursor = 'grab'
      e.preventDefault()
    }
    return
  }
  const tools: Record<string, Tool> = { v: 'select', a: 'add', d: 'draw', x: 'delete', m: 'move' }
  if (tools[k] !== undefined) setTool(tools[k])
  else if (k === 'f') fit()
  else if (k === 't') testRide(e.shiftKey && state.mouse !== null ? { fromX: state.mouse.wx } : {})
  else if (k === 'g') {
    const cb = $<HTMLInputElement>('grid-on')
    cb.checked = !cb.checked
    state.grid.on = cb.checked
    render()
  } else if (k === 's') {
    const cb = $<HTMLInputElement>('grid-snap')
    cb.checked = !cb.checked
    state.grid.snap = cb.checked
    flash(`Snap ${cb.checked ? 'on' : 'off'}`)
  } else if (k === 'h') {
    const cb = $<HTMLInputElement>('hints-on')
    cb.checked = !cb.checked
    state.hints = cb.checked
    render()
  } else if (e.key === '?') {
    $<HTMLDialogElement>('dlg-help').showModal()
  } else if (e.key === 'Escape') {
    state.selection = []
    setTool('select')
  } else if (e.key === '[' || e.key === ']') {
    const n = track().points.length
    const cur = state.selection.length > 0 ? state.selection[e.key === ']' ? state.selection.length - 1 : 0] : e.key === ']' ? -1 : n
    const j = Math.max(0, Math.min(n - 1, cur + (e.key === ']' ? 1 : -1)))
    state.selection = [j]
    const [sx] = toScreen(track().points[j][0], 0)
    if (sx < 40 || sx > canvas.clientWidth - 40) centerOn(track().points[j])
    render()
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selection.length > 0) {
    e.preventDefault()
    deleteNodes(state.selection)
  } else if (e.key.startsWith('Arrow') && state.selection.length > 0) {
    e.preventDefault()
    const step = e.shiftKey ? 10 : 1
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
    const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0
    const t = track()
    const r = e.altKey ? { points: t.points.map((p, i) => (state.selection.includes(i) ? [p[0] + dx, p[1] + dy] : p)) as Points } : moveSelection(t.points, state.selection, dx, dy)
    replaceTrack({ ...t, points: r.points }, state.selection.length > 1 ? `Nudge ${state.selection.length} nodes` : 'Nudge node', { mergeKey: `nudge:${state.selection.join(',')}` })
  } else if (e.key === 'PageDown' || e.key === 'PageUp') {
    e.preventDefault()
    selectTrack(state.level, state.track + (e.key === 'PageDown' ? 1 : -1))
  }
})

window.addEventListener('keyup', (e) => {
  if (e.key === ' ') {
    spaceDown = false
    canvas.style.cursor = ''
  }
})
window.addEventListener('blur', () => {
  spaceDown = false
  if (drag !== null) endDrag()
})

new ResizeObserver(() => render()).observe(canvas)
canvas.tabIndex = 0

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function start(): Promise<void> {
  refreshPalette()
  scheduleAutosave()
  try {
    await loadRoots()
    state.apiAvailable = true
  } catch {
    state.apiAvailable = false
    flash('No file API here (run ./builder.sh): Import and Download still work.')
  }

  let own: Draft | undefined
  let others: Draft[] = []
  try {
    own = await getDraft(sid)
    others = (await listDrafts()).filter((d) => d.id !== sid)
  } catch {
    setDraftState('⚠ drafts unavailable in this browser')
  }
  if (own !== undefined) {
    restoreDraft(own)
  } else {
    // The last pack opened here, else the game's own pack.
    const last = recent().find((r) => roots.find((x) => x.id === r.root)?.files.some((f) => f.path === r.path))
    const builtin = roots.find((r) => r.id === 'builtin')
    if (last !== undefined) await openFile(last.root, last.path)
    else if (builtin?.files.some((f) => f.path === 'levels.mrg')) await openFile('builtin', 'levels.mrg')
    else adopt(emptyPack(), 'untitled.mrg', null)
  }
  if (others.length > 0) {
    banner(`${others.length} unsaved draft(s) from other tabs or earlier sessions.`, [['Recover…', () => void openRecover()]])
  }
}

void start()
