import './editor.css'
import {
  ENGINE_SCALE,
  LEVEL_NAMES,
  type Pack,
  type Track,
  cloneTrack,
  clonePack,
  emptyPack,
  engineFlags,
  fixFlags,
  newTrack,
  parsePack,
  serializePack,
  singleTrackPack,
  trackIssues,
  withName,
} from './mrg.ts'

type Tool = 'select' | 'add' | 'draw' | 'delete' | 'move'
type Handle = { kind: 'node'; index: number } | { kind: 'start' } | { kind: 'finish' }

interface Source {
  root: string
  path: string
  writable: boolean
}

interface RootListing {
  id: string
  label: string
  dir: string
  writable: boolean
  files: { path: string; size: number; mtime: number }[]
}

interface Snapshot {
  pack: Pack
  level: number
  track: number
}

const DRAFT_KEY = 'gd-track-builder-draft'
const HIT_PX = 8

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (el === null) throw new Error(`Missing #${id}`)
  return el as T
}

const canvas = $<HTMLCanvasElement>('stage')
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D

const state = {
  pack: emptyPack(),
  label: 'untitled.mrg',
  source: null as Source | null,
  dirty: false,
  level: 0,
  track: 0,
  tool: 'select' as Tool,
  selected: null as number | null,
  hover: null as Handle | null,
  grid: { on: true, snap: false, size: 20 },
  view: { scale: 1.5, ox: 80, oy: 300 },
  undo: [] as Snapshot[],
  redo: [] as Snapshot[],
  apiAvailable: false,
  mouse: null as { wx: number; wy: number } | null,
}

function track(): Track {
  return state.pack.levels[state.level][state.track]
}

// ---------------------------------------------------------------------------
// Undo, dirty state and drafts
// ---------------------------------------------------------------------------

function snapshot(): Snapshot {
  return { pack: clonePack(state.pack), level: state.level, track: state.track }
}

/** Call before every change. */
function checkpoint(): void {
  state.undo.push(snapshot())
  if (state.undo.length > 200) state.undo.shift()
  state.redo = []
}

function changed(): void {
  state.dirty = true
  saveDraft()
  refresh()
}

function restore(s: Snapshot): void {
  state.pack = s.pack
  state.level = s.level
  state.track = Math.min(s.track, state.pack.levels[s.level].length - 1)
  state.selected = null
}

function undo(): void {
  const s = state.undo.pop()
  if (s === undefined) return
  state.redo.push(snapshot())
  restore(s)
  changed()
}

function redo(): void {
  const s = state.redo.pop()
  if (s === undefined) return
  state.undo.push(snapshot())
  restore(s)
  changed()
}

let draftTimer = 0
function saveDraft(): void {
  window.clearTimeout(draftTimer)
  draftTimer = window.setTimeout(() => {
    try {
      const bytes = serializePack(state.pack)
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ label: state.label, source: state.source, level: state.level, track: state.track, dirty: state.dirty, b64: toBase64(bytes), at: Date.now() }),
      )
    } catch {
      // A pack the game can't take yet (an empty level) or a full localStorage: skip this draft.
    }
  }, 400)
}

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

// ---------------------------------------------------------------------------
// Coordinates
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

function fit(): void {
  const pts = track().points
  if (pts.length === 0) return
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
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  const margin = 60
  const scale = Math.min((w - 2 * margin) / Math.max(1, maxX - minX), (h - 2 * margin) / Math.max(1, maxY - minY), 8)
  state.view.scale = Math.max(0.05, scale)
  state.view.ox = w / 2 - ((minX + maxX) / 2) * state.view.scale
  state.view.oy = h / 2 + ((minY + maxY) / 2) * state.view.scale
  draw()
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function css(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function draw(): void {
  const dpr = window.devicePixelRatio || 1
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = css('--stage')
  ctx.fillRect(0, 0, w, h)
  const text = css('--text')
  const muted = css('--muted')
  const accent = css('--accent')
  const danger = css('--danger')

  if (state.grid.on) {
    let step = state.grid.size
    while (step * state.view.scale < 8) step *= 5
    const [x0, y1] = toWorld(0, 0)
    const [x1, y0] = toWorld(w, h)
    ctx.strokeStyle = css('--line')
    ctx.lineWidth = 1
    ctx.globalAlpha = 0.5
    ctx.beginPath()
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      const [sx] = toScreen(x, 0)
      ctx.moveTo(Math.round(sx) + 0.5, 0)
      ctx.lineTo(Math.round(sx) + 0.5, h)
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      const [, sy] = toScreen(0, y)
      ctx.moveTo(0, Math.round(sy) + 0.5)
      ctx.lineTo(w, Math.round(sy) + 0.5)
    }
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  const t = track()
  const pts = t.points
  const issues = trackIssues(t)
  const bad = new Set(issues.flatMap((i) => i.points ?? []))

  // Ground fill under the line, then the line.
  if (pts.length > 1) {
    ctx.beginPath()
    const [fx] = toScreen(pts[0][0], pts[0][1])
    ctx.moveTo(fx, h)
    for (const [x, y] of pts) ctx.lineTo(...toScreen(x, y))
    ctx.lineTo(toScreen(pts[pts.length - 1][0], 0)[0], h)
    ctx.closePath()
    ctx.fillStyle = 'rgba(70, 160, 70, 0.10)'
    ctx.fill()
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(...toScreen(x, y)) : ctx.lineTo(...toScreen(x, y))))
    ctx.strokeStyle = '#3d9a3d'
    ctx.lineWidth = 2
    ctx.stroke()
  }

  // Engine flags, where the game will really draw them.
  if (pts.length > 1) {
    const { startFlag, finishFlag, finishK } = engineFlags(t)
    drawFlag(pts[startFlag], '#2c9c4a', 'start')
    if (finishK > 0) drawFlag(pts[finishFlag], text, 'finish')
  }

  // Nodes.
  const r = state.view.scale > 0.6 ? 4 : 2.5
  for (const [i, [x, y]] of pts.entries()) {
    const [sx, sy] = toScreen(x, y)
    const hovered = state.hover?.kind === 'node' && state.hover.index === i
    ctx.beginPath()
    ctx.arc(sx, sy, i === state.selected || hovered ? r + 2 : r, 0, Math.PI * 2)
    ctx.fillStyle = bad.has(i) ? danger : i === state.selected ? accent : '#d2412f'
    ctx.fill()
    if (i === state.selected) {
      ctx.strokeStyle = text
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
  }

  // Rider start marker and finish line handles.
  const [ssx, ssy] = toScreen(t.startX / ENGINE_SCALE, t.startY / ENGINE_SCALE)
  ctx.beginPath()
  ctx.arc(ssx, ssy, state.hover?.kind === 'start' ? 9 : 7, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(44, 156, 74, 0.85)'
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 10px system-ui'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('S', ssx, ssy + 0.5)

  const [fsx] = toScreen(t.finishX / ENGINE_SCALE, 0)
  ctx.setLineDash([6, 4])
  ctx.strokeStyle = state.hover?.kind === 'finish' ? accent : muted
  ctx.lineWidth = state.hover?.kind === 'finish' ? 2 : 1
  ctx.beginPath()
  ctx.moveTo(fsx, 0)
  ctx.lineTo(fsx, h)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = muted
  ctx.textAlign = 'left'
  ctx.fillText('finish line', fsx + 4, 12)

  // Draw tool preview: the segment the next click would add.
  if (state.tool === 'draw' && state.mouse !== null && pts.length > 0) {
    const last = pts[pts.length - 1]
    const nx = snap(state.mouse.wx)
    const ny = snap(state.mouse.wy)
    ctx.setLineDash([4, 4])
    ctx.strokeStyle = nx > last[0] ? accent : danger
    ctx.beginPath()
    ctx.moveTo(...toScreen(last[0], last[1]))
    ctx.lineTo(...toScreen(nx, ny))
    ctx.stroke()
    ctx.setLineDash([])
  }
}

function drawFlag(p: [number, number] | undefined, color: string, kind: 'start' | 'finish'): void {
  if (p === undefined) return
  const [sx, sy] = toScreen(p[0], p[1])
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
        ctx.fillStyle = (r + c) % 2 === 0 ? color : css('--stage')
        ctx.fillRect(sx + c * 4, sy - 26 + r * 4, 4, 4)
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Hit testing and editing
// ---------------------------------------------------------------------------

function hitTest(sx: number, sy: number): Handle | null {
  const t = track()
  const [ssx, ssy] = toScreen(t.startX / ENGINE_SCALE, t.startY / ENGINE_SCALE)
  if (Math.hypot(sx - ssx, sy - ssy) <= HIT_PX + 2) return { kind: 'start' }
  let best = -1
  let bestD = HIT_PX
  for (const [i, [x, y]] of t.points.entries()) {
    const [px, py] = toScreen(x, y)
    const d = Math.hypot(sx - px, sy - py)
    if (d <= bestD) {
      best = i
      bestD = d
    }
  }
  if (best >= 0) return { kind: 'node', index: best }
  const [fsx] = toScreen(t.finishX / ENGINE_SCALE, 0)
  if (Math.abs(sx - fsx) <= 5) return { kind: 'finish' }
  return null
}

/** Index of the segment under the cursor (points i and i+1), or -1. */
function hitSegment(sx: number, sy: number): number {
  const pts = track().points
  for (let i = 0; i + 1 < pts.length; ++i) {
    const [ax, ay] = toScreen(pts[i][0], pts[i][1])
    const [bx, by] = toScreen(pts[i + 1][0], pts[i + 1][1])
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const u = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / len2))
    if (Math.hypot(sx - (ax + u * dx), sy - (ay + u * dy)) <= HIT_PX) return i
  }
  return -1
}

/** Inserts a point keeping x sorted; returns its index, or -1 if that x is taken. */
function insertPoint(x: number, y: number): number {
  const pts = track().points
  let i = pts.findIndex(([px]) => px >= x)
  if (i === -1) i = pts.length
  if (pts[i]?.[0] === x) return -1
  checkpoint()
  pts.splice(i, 0, [x, y])
  return i
}

function deletePoint(i: number): void {
  const pts = track().points
  if (pts.length <= 2) {
    flash('A track needs at least 2 points.')
    return
  }
  checkpoint()
  pts.splice(i, 1)
  state.selected = null
  changed()
}

interface Drag {
  handle: Handle | { kind: 'track' } | { kind: 'pan' }
  startSx: number
  startSy: number
  startWorld: [number, number]
  orig: Track
  view: { ox: number; oy: number }
  moved: boolean
}

let drag: Drag | null = null
let spaceDown = false

canvas.addEventListener('contextmenu', (e) => e.preventDefault())

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId)
  const rect = canvas.getBoundingClientRect()
  const sx = e.clientX - rect.left
  const sy = e.clientY - rect.top
  const [wx, wy] = toWorld(sx, sy)
  const base = { startSx: sx, startSy: sy, startWorld: [wx, wy] as [number, number], orig: cloneTrack(track()), view: { ...state.view }, moved: false }

  if (e.button === 1 || (e.button === 0 && spaceDown)) {
    drag = { handle: { kind: 'pan' }, ...base }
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
        state.selected = null
        drag = { handle: { kind: 'pan' }, ...base }
      } else {
        if (hit.kind === 'node') state.selected = hit.index
        checkpoint()
        drag = { handle: hit, ...base }
      }
      refresh()
      return
    }
    case 'add': {
      const i = insertPoint(snap(wx), snap(wy))
      if (i < 0) flash('There is already a node at that X.')
      else {
        state.selected = i
        changed()
      }
      return
    }
    case 'draw': {
      const pts = track().points
      const x = snap(wx)
      const y = snap(wy)
      if (pts.length > 0 && x <= pts[pts.length - 1][0]) {
        flash('Draw adds to the right end of the track: click further right.')
        return
      }
      checkpoint()
      pts.push([x, y])
      state.selected = pts.length - 1
      changed()
      return
    }
    case 'delete': {
      if (hit?.kind === 'node') deletePoint(hit.index)
      return
    }
    case 'move': {
      checkpoint()
      drag = { handle: { kind: 'track' }, ...base }
      return
    }
  }
})

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect()
  const sx = e.clientX - rect.left
  const sy = e.clientY - rect.top
  const [wx, wy] = toWorld(sx, sy)
  state.mouse = { wx, wy }
  $('st-pos').textContent = `x ${Math.round(wx)}  y ${Math.round(wy)}`

  if (drag === null) {
    const hover = state.tool === 'select' || state.tool === 'delete' ? hitTest(sx, sy) : null
    state.hover = hover
    canvas.style.cursor = spaceDown ? 'grab' : hover !== null ? 'pointer' : state.tool === 'move' ? 'move' : state.tool === 'select' ? 'default' : 'crosshair'
    draw()
    return
  }

  if (!drag.moved && Math.hypot(sx - drag.startSx, sy - drag.startSy) < 3) return
  drag.moved = true
  const t = track()
  const h = drag.handle
  if (h.kind === 'pan') {
    state.view.ox = drag.view.ox + (sx - drag.startSx)
    state.view.oy = drag.view.oy + (sy - drag.startSy)
  } else if (h.kind === 'track') {
    const dx = snap(wx - drag.startWorld[0])
    const dy = snap(wy - drag.startWorld[1])
    t.points = drag.orig.points.map(([x, y]) => [x + dx, y + dy])
    t.startX = drag.orig.startX + dx * ENGINE_SCALE
    t.startY = drag.orig.startY + dy * ENGINE_SCALE
    t.finishX = drag.orig.finishX + dx * ENGINE_SCALE
    t.finishY = drag.orig.finishY + dy * ENGINE_SCALE
    state.dirty = true
  } else if (h.kind === 'node') {
    let x = snap(wx)
    const y = snap(wy)
    if (!e.altKey) {
      // Keep x strictly increasing: the game drops a point that isn't right of the one before.
      const prev = t.points[h.index - 1]
      const next = t.points[h.index + 1]
      if (prev !== undefined) x = Math.max(x, prev[0] + 1)
      if (next !== undefined) x = Math.min(x, next[0] - 1)
    }
    t.points[h.index] = [x, y]
    state.dirty = true
  } else if (h.kind === 'start') {
    t.startX = snap(wx) * ENGINE_SCALE
    t.startY = snap(wy) * ENGINE_SCALE
    state.dirty = true
  } else if (h.kind === 'finish') {
    t.finishX = snap(wx) * ENGINE_SCALE
    state.dirty = true
  }
  refresh()
})

canvas.addEventListener('pointerup', () => {
  if (drag === null) return
  const d = drag
  drag = null
  if (d.handle.kind === 'pan') return
  if (!d.moved) {
    state.undo.pop() // a click without a drag changed nothing
    return
  }
  changed()
})

canvas.addEventListener('pointerleave', () => {
  state.mouse = null
  state.hover = null
  draw()
})

canvas.addEventListener('dblclick', (e) => {
  if (state.tool !== 'select') return
  const rect = canvas.getBoundingClientRect()
  const sx = e.clientX - rect.left
  const sy = e.clientY - rect.top
  if (hitTest(sx, sy)?.kind === 'node') return
  const seg = hitSegment(sx, sy)
  if (seg < 0) return
  const [wx, wy] = toWorld(sx, sy)
  const i = insertPoint(snap(wx), snap(wy))
  if (i >= 0) {
    state.selected = i
    changed()
  }
})

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    const rect = canvas.getBoundingClientRect()
    const sx = e.clientX - rect.left
    const sy = e.clientY - rect.top
    const [wx, wy] = toWorld(sx, sy)
    const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015))
    state.view.scale = Math.max(0.02, Math.min(40, state.view.scale * factor))
    state.view.ox = sx - wx * state.view.scale
    state.view.oy = sy + wy * state.view.scale
    refreshStatus()
    draw()
  },
  { passive: false },
)

// ---------------------------------------------------------------------------
// Panels
// ---------------------------------------------------------------------------

function setTool(tool: Tool): void {
  state.tool = tool
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool))
  refreshStatus()
  draw()
}

let flashTimer = 0
function flash(msg: string): void {
  const el = $('st-msg')
  el.textContent = msg
  window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => (el.textContent = ''), 4000)
}

function refreshStatus(): void {
  const names: Record<Tool, string> = { select: 'Select', add: 'Add node', draw: 'Draw', delete: 'Delete node', move: 'Move track' }
  $('st-tool').textContent = `Tool: ${names[state.tool]}${state.tool === 'select' ? '' : ' (right click: back to Select)'}`
  $('st-zoom').textContent = `Zoom ${Math.round(state.view.scale * 100)}%`
}

function setValue(id: string, v: number | string): void {
  const el = $<HTMLInputElement>(id)
  if (document.activeElement !== el) el.value = String(v)
}

function refresh(): void {
  const t = track()
  $('pack-label').textContent = state.label + (state.source !== null && !state.source.writable ? ' (read-only)' : '')
  $('dirty').hidden = !state.dirty
  $<HTMLButtonElement>('btn-undo').disabled = state.undo.length === 0
  $<HTMLButtonElement>('btn-redo').disabled = state.redo.length === 0
  $<HTMLButtonElement>('btn-save').disabled = !state.apiAvailable
  $<HTMLButtonElement>('btn-save-as').disabled = !state.apiAvailable
  $<HTMLButtonElement>('btn-open').disabled = !state.apiAvailable

  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-level]')) {
    b.setAttribute('aria-selected', String(Number(b.dataset.level) === state.level))
    b.textContent = `${LEVEL_NAMES[Number(b.dataset.level)]} (${state.pack.levels[Number(b.dataset.level)].length})`
  }

  const list = $('track-list')
  const tracks = state.pack.levels[state.level]
  list.replaceChildren(
    ...tracks.map((tr, i) => {
      const li = document.createElement('li')
      li.setAttribute('aria-selected', String(i === state.track))
      const n = document.createElement('span')
      n.className = 'n'
      n.textContent = `${i + 1}`
      const name = document.createElement('span')
      name.textContent = tr.name
      li.append(n, name)
      if (trackIssues(tr).length > 0) {
        const w = document.createElement('span')
        w.className = 'warn'
        w.textContent = '!'
        w.title = trackIssues(tr)
          .map((x) => x.message)
          .join('\n')
        li.append(w)
      }
      li.addEventListener('click', () => selectTrack(state.level, i))
      li.addEventListener('dblclick', () => {
        selectTrack(state.level, i)
        $('trk-name').focus()
      })
      return li
    }),
  )
  list.children[state.track]?.scrollIntoView({ block: 'nearest' })

  setValue('trk-name', t.name)
  const last = t.points[t.points.length - 1]
  const first = t.points[0]
  $('trk-stats').textContent = `${t.points.length} nodes · ${first !== undefined && last !== undefined ? last[0] - first[0] : 0} units long`

  const sel = state.selected !== null ? t.points[state.selected] : undefined
  $('node-empty').hidden = sel !== undefined
  $('node-fields').hidden = sel === undefined
  if (sel !== undefined) {
    setValue('node-x', sel[0])
    setValue('node-y', sel[1])
  }
  setValue('start-x', Math.round(t.startX / ENGINE_SCALE))
  setValue('start-y', Math.round(t.startY / ENGINE_SCALE))
  setValue('finish-x', Math.round(t.finishX / ENGINE_SCALE))

  const issues = trackIssues(t)
  const ul = $('issues')
  if (issues.length === 0) {
    const li = document.createElement('li')
    li.className = 'ok'
    li.textContent = 'None: the track can be finished.'
    ul.replaceChildren(li)
  } else {
    ul.replaceChildren(
      ...issues.map((i) => {
        const li = document.createElement('li')
        li.textContent = i.message
        return li
      }),
    )
  }
  $('btn-fix').hidden = !issues.some((i) => i.kind === 'start-past-end' || i.kind === 'finish-past-end' || i.kind === 'finish-behind-start')

  refreshStatus()
  draw()
}

function selectTrack(level: number, index: number): void {
  const firstView = state.level !== level || state.track !== index
  state.level = level
  state.track = Math.max(0, Math.min(index, state.pack.levels[level].length - 1))
  state.selected = null
  refresh()
  if (firstView) fit()
}

function bindNumber(id: string, apply: (t: Track, v: number) => void): void {
  $<HTMLInputElement>(id).addEventListener('change', (e) => {
    const v = Math.round(Number((e.target as HTMLInputElement).value))
    if (!Number.isFinite(v)) return
    checkpoint()
    apply(track(), v)
    changed()
  })
}

bindNumber('node-x', (t, v) => {
  if (state.selected !== null) t.points[state.selected][0] = v
})
bindNumber('node-y', (t, v) => {
  if (state.selected !== null) t.points[state.selected][1] = v
})
bindNumber('start-x', (t, v) => (t.startX = v * ENGINE_SCALE))
bindNumber('start-y', (t, v) => (t.startY = v * ENGINE_SCALE))
bindNumber('finish-x', (t, v) => (t.finishX = v * ENGINE_SCALE))

$<HTMLInputElement>('trk-name').addEventListener('change', (e) => {
  checkpoint()
  state.pack.levels[state.level][state.track] = withName(track(), (e.target as HTMLInputElement).value)
  changed()
})

$('btn-fix').addEventListener('click', () => {
  checkpoint()
  state.pack.levels[state.level][state.track] = fixFlags(track())
  changed()
})

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-level]')) {
  b.addEventListener('click', () => selectTrack(Number(b.dataset.level), 0))
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
  b.addEventListener('click', () => setTool(b.dataset.tool as Tool))
}

$('trk-add').addEventListener('click', () => {
  checkpoint()
  const tracks = state.pack.levels[state.level]
  tracks.splice(state.track + 1, 0, newTrack(`Track ${tracks.length + 1}`))
  changed()
  selectTrack(state.level, state.track + 1)
})
$('trk-copy').addEventListener('click', () => {
  checkpoint()
  const copy = withName(cloneTrack(track()), `${track().name} copy`.slice(0, 40))
  state.pack.levels[state.level].splice(state.track + 1, 0, copy)
  changed()
  selectTrack(state.level, state.track + 1)
})
$('trk-del').addEventListener('click', () => {
  const tracks = state.pack.levels[state.level]
  if (tracks.length <= 1) {
    flash('Each level needs at least one track.')
    return
  }
  checkpoint()
  tracks.splice(state.track, 1)
  changed()
  selectTrack(state.level, Math.min(state.track, tracks.length - 1))
})
const moveTrack = (delta: number) => {
  const tracks = state.pack.levels[state.level]
  const j = state.track + delta
  if (j < 0 || j >= tracks.length) return
  checkpoint()
  ;[tracks[state.track], tracks[j]] = [tracks[j], tracks[state.track]]
  state.track = j
  changed()
}
$('trk-up').addEventListener('click', () => moveTrack(-1))
$('trk-down').addEventListener('click', () => moveTrack(1))

$<HTMLInputElement>('grid-on').addEventListener('change', (e) => {
  state.grid.on = (e.target as HTMLInputElement).checked
  draw()
})
$<HTMLInputElement>('grid-snap').addEventListener('change', (e) => (state.grid.snap = (e.target as HTMLInputElement).checked))
$<HTMLInputElement>('grid-size').addEventListener('change', (e) => {
  state.grid.size = Math.max(1, Math.round(Number((e.target as HTMLInputElement).value)) || 20)
  draw()
})
$('btn-fit').addEventListener('click', fit)
$('btn-undo').addEventListener('click', undo)
$('btn-redo').addEventListener('click', redo)

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

function confirmDiscard(): boolean {
  return !state.dirty || window.confirm('This pack has unsaved changes. Discard them?')
}

function loadBytes(bytes: Uint8Array, label: string, source: Source | null): void {
  let result
  try {
    result = parsePack(bytes)
  } catch (error) {
    flash(`Could not open ${label}: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  state.pack = result.pack
  state.label = label
  state.source = source
  state.dirty = false
  state.undo = []
  state.redo = []
  state.level = 0
  state.track = 0
  state.selected = null
  if (result.warnings.length > 0) {
    flash(`Opened with ${result.warnings.length} problem(s); see the console`)
    console.warn(result.warnings.join('\n'))
  } else {
    flash(`Opened ${label}`)
  }
  saveDraft()
  refresh()
  fit()
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg
    } catch {
      /* not JSON */
    }
    throw new Error(msg)
  }
  return (res.headers.get('Content-Type') ?? '').includes('json') ? ((await res.json()) as T) : ((await res.arrayBuffer()) as T)
}

let roots: RootListing[] = []

async function openDialog(): Promise<void> {
  if (!confirmDiscard()) return
  try {
    roots = await api<RootListing[]>('/__editor/roots')
  } catch (error) {
    flash(`Could not list packs: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  const filter = $<HTMLInputElement>('open-filter')
  filter.value = ''
  renderOpenList('')
  $<HTMLDialogElement>('dlg-open').showModal()
  filter.focus()
}

function renderOpenList(q: string): void {
  const list = $('open-list')
  const query = q.toLowerCase()
  const out: HTMLElement[] = []
  for (const root of roots) {
    const files = root.files.filter((f) => f.path.toLowerCase().includes(query))
    const h = document.createElement('h3')
    h.textContent = `${root.label}${root.writable ? '' : ' (read-only)'} · ${files.length}`
    out.push(h)
    for (const f of files.slice(0, 300)) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = `${f.path}  ·  ${(f.size / 1024).toFixed(1)} KB`
      b.addEventListener('click', () => {
        $<HTMLDialogElement>('dlg-open').close()
        void openFile(root, f.path)
      })
      out.push(b)
    }
    if (files.length > 300) {
      const more = document.createElement('p')
      more.className = 'ed-muted'
      more.textContent = `${files.length - 300} more: type to narrow the list`
      out.push(more)
    }
  }
  list.replaceChildren(...out)
}

$<HTMLInputElement>('open-filter').addEventListener('input', (e) => renderOpenList((e.target as HTMLInputElement).value))

async function openFile(root: RootListing, path: string): Promise<void> {
  try {
    const buf = await api<ArrayBuffer>(`/__editor/file?root=${encodeURIComponent(root.id)}&path=${encodeURIComponent(path)}`)
    loadBytes(new Uint8Array(buf), path.split('/').pop() ?? path, { root: root.id, path, writable: root.writable })
  } catch (error) {
    flash(`Could not open ${path}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

async function writeTo(source: Source): Promise<void> {
  let bytes: Uint8Array
  try {
    bytes = serializePack(state.pack)
  } catch (error) {
    flash(`Not saved: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  try {
    await api(`/__editor/file?root=${encodeURIComponent(source.root)}&path=${encodeURIComponent(source.path)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream', 'X-GD-Editor': '1' },
      body: bytes as BodyInit,
    })
    state.source = source
    state.label = source.path.split('/').pop() ?? source.path
    state.dirty = false
    saveDraft()
    flash(`Saved ${source.path} (${bytes.length} bytes)`)
    refresh()
  } catch (error) {
    flash(`Not saved: ${error instanceof Error ? error.message : String(error)}`)
  }
}

async function save(): Promise<void> {
  if (state.source !== null && state.source.writable) await writeTo(state.source)
  else await saveAs()
}

async function saveAs(): Promise<void> {
  if (roots.length === 0) {
    try {
      roots = await api<RootListing[]>('/__editor/roots')
    } catch (error) {
      flash(`Could not reach the file API: ${error instanceof Error ? error.message : String(error)}`)
      return
    }
  }
  const ws = roots.find((r) => r.writable)
  if (ws === undefined) return
  $('save-dir').textContent = ws.dir
  const name = $<HTMLInputElement>('save-name')
  name.value = state.label.toLowerCase().endsWith('.mrg') ? state.label : `${state.label}.mrg`
  const dlg = $<HTMLDialogElement>('dlg-save-as')
  dlg.returnValue = ''
  dlg.showModal()
  name.select()
  await new Promise<void>((resolve) => dlg.addEventListener('close', () => resolve(), { once: true }))
  if (dlg.returnValue !== 'ok') return
  let file = name.value.trim()
  if (file === '') return
  if (!file.toLowerCase().endsWith('.mrg')) file += '.mrg'
  if (ws.files.some((f) => f.path === file) && !window.confirm(`${file} exists. Replace it? (The old one is kept as ${file}.old)`)) return
  await writeTo({ root: ws.id, path: file, writable: true })
  roots = []
}

function download(): void {
  let bytes: Uint8Array
  try {
    bytes = serializePack(state.pack)
  } catch (error) {
    flash(`Not exported: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }))
  a.download = state.label.toLowerCase().endsWith('.mrg') ? state.label : `${state.label}.mrg`
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

$('btn-new').addEventListener('click', () => {
  if (!confirmDiscard()) return
  loadBytes(serializePack(emptyPack()), 'untitled.mrg', null)
  state.dirty = true
  refresh()
})
$('btn-open').addEventListener('click', () => void openDialog())
$('btn-save').addEventListener('click', () => void save())
$('btn-save-as').addEventListener('click', () => void saveAs())
$('btn-download').addEventListener('click', download)
$<HTMLInputElement>('file-import').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file === undefined || !confirmDiscard()) return
  loadBytes(new Uint8Array(await file.arrayBuffer()), file.name, null)
})

window.addEventListener('beforeunload', (e) => {
  if (state.dirty) e.preventDefault()
})

// ---------------------------------------------------------------------------
// Test ride: the game runs in an iframe and gets a pack holding only this track.
// ---------------------------------------------------------------------------

let gameFrame: HTMLIFrameElement | null = null
let gameReady = false
let pendingTest: ArrayBuffer | null = null

function sendTest(): void {
  if (gameFrame?.contentWindow == null || pendingTest === null) return
  const league = Number($<HTMLSelectElement>('bike').value)
  gameFrame.contentWindow.postMessage({ type: 'gd-editor-test', pack: pendingTest, league }, window.location.origin)
  pendingTest = null
  gameFrame.contentWindow.focus()
}

function testRide(): void {
  const t = track()
  const blocking = trackIssues(t).filter((i) => i.kind === 'too-few-points')
  if (blocking.length > 0) {
    flash(blocking[0].message)
    return
  }
  let bytes: Uint8Array
  try {
    bytes = singleTrackPack(t)
  } catch (error) {
    flash(`Can't test: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  pendingTest = bytes.slice().buffer
  $('test-title').textContent = `Test ride: ${t.name}`
  const dlg = $<HTMLDialogElement>('dlg-test')
  if (!dlg.open) dlg.showModal()
  if (gameFrame === null) {
    gameFrame = document.createElement('iframe')
    gameFrame.src = '/?editor-test'
    gameFrame.title = 'Gravity Defied test ride'
    $('test-frame').append(gameFrame)
  } else if (gameReady) {
    sendTest()
  }
}

window.addEventListener('message', (e: MessageEvent) => {
  if (e.origin !== window.location.origin || gameFrame === null || e.source !== gameFrame.contentWindow) return
  const data = e.data as { type?: string; error?: string | null }
  if (data.type === 'gd-editor-ready') {
    gameReady = true
    sendTest()
  } else if (data.type === 'gd-editor-test-result' && data.error) {
    flash(`The game refused the track: ${data.error}`)
  }
})

$('btn-test').addEventListener('click', testRide)
$('test-restart').addEventListener('click', testRide)
$('test-close').addEventListener('click', () => $<HTMLDialogElement>('dlg-test').close())

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement
  const typing = target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault()
    void save()
    return
  }
  if (mod && e.key.toLowerCase() === 'o') {
    e.preventDefault()
    if (state.apiAvailable) void openDialog()
    return
  }
  if (typing || $<HTMLDialogElement>('dlg-test').open) return
  if (mod && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
    return
  }
  if (mod && e.key.toLowerCase() === 'y') {
    e.preventDefault()
    redo()
    return
  }
  if (mod) return
  if (e.key === ' ') {
    spaceDown = true
    canvas.style.cursor = 'grab'
    e.preventDefault()
    return
  }
  const tools: Record<string, Tool> = { v: 'select', a: 'add', d: 'draw', x: 'delete', m: 'move' }
  const k = e.key.toLowerCase()
  if (tools[k] !== undefined) setTool(tools[k])
  else if (k === 'f') fit()
  else if (k === 't') testRide()
  else if (k === 'g') {
    const cb = $<HTMLInputElement>('grid-on')
    cb.checked = !cb.checked
    state.grid.on = cb.checked
    draw()
  } else if (k === 's') {
    const cb = $<HTMLInputElement>('grid-snap')
    cb.checked = !cb.checked
    state.grid.snap = cb.checked
  } else if (e.key === 'Escape') {
    state.selected = null
    setTool('select')
    refresh()
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected !== null) {
    deletePoint(state.selected)
  } else if (e.key.startsWith('Arrow') && state.selected !== null) {
    e.preventDefault()
    const step = e.shiftKey ? 10 : 1
    const p = track().points[state.selected]
    checkpoint()
    if (e.key === 'ArrowLeft') p[0] -= step
    if (e.key === 'ArrowRight') p[0] += step
    if (e.key === 'ArrowUp') p[1] += step
    if (e.key === 'ArrowDown') p[1] -= step
    changed()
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

new ResizeObserver(() => draw()).observe(canvas)

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function start(): Promise<void> {
  setTool('select')
  try {
    roots = await api<RootListing[]>('/__editor/roots')
    state.apiAvailable = true
  } catch {
    state.apiAvailable = false
    flash('No file API here (run ./builder.sh): use Import and Download.')
  }

  const draft = (() => {
    try {
      return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as { label: string; source: Source | null; level: number; track: number; dirty: boolean; b64: string; at: number } | null
    } catch {
      return null
    }
  })()

  if (draft !== null && draft.dirty) {
    loadBytes(fromBase64(draft.b64), draft.label, draft.source)
    state.dirty = true
    selectTrack(draft.level, draft.track)
    flash(`Restored unsaved work from ${new Date(draft.at).toLocaleString()}`)
    return
  }

  const builtin = roots.find((r) => r.id === 'builtin')
  if (builtin?.files.some((f) => f.path === 'levels.mrg')) {
    await openFile(builtin, 'levels.mrg')
  } else {
    loadBytes(serializePack(emptyPack()), 'untitled.mrg', null)
  }
}

void start()
