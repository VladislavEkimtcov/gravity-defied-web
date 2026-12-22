// Rainbow Road's sense of variety: what kind of section a piece of road is, whether it repeats road the
// riders have just been over, and a plan that asks for different kinds and builds up to a peak. The critic and the
// bots say whether road can be ridden and how hard it is; judged on that alone, a builder ends up
// laying one safe hill over and over (docs/neural-track-builder.md §11.2).
import { mulberry32 } from './RoadJudge.ts'
import type { RainbowDelta } from '../../src/mp/rainbowAi.ts'

/** Kinds of section, as track authors talk about them; 'flat' is never asked for. */
export const ROAD_THEMES = ['hills', 'drop', 'climb', 'stairs', 'pits', 'bumps', 'jagged', 'flat'] as const
export type RoadTheme = (typeof ROAD_THEMES)[number]

/** File units between height samples (the bike's wheels are 28 apart). */
const STEP = 5
const SLOPE_CAP = 3

/** Height every STEP units, from 0 at the start of the piece. */
function heights(piece: readonly RainbowDelta[]): number[] {
  const out = [0]
  let x = 0
  let y = 0
  for (const [dx, dy] of piece) {
    for (let at = out.length * STEP; at <= x + dx; at += STEP) out.push(y + (dy * (at - x)) / dx)
    x += dx
    y += dy
  }
  return out
}

/** What kind of section this is: the most telling feature wins, checked from rare to common. */
export function roadTheme(piece: readonly RainbowDelta[]): RoadTheme {
  const h = heights(piece)
  const length = Math.max(STEP, (h.length - 1) * STEP)
  const range = Math.max(...h) - Math.min(...h)
  if (range < 12) return 'flat'

  // Edges: steep runs of road, merged, as signed heights with where they are.
  const edges: { x: number; dy: number }[] = []
  let x = 0
  let run = 0
  let runAt = 0
  const close = () => {
    if (Math.abs(run) >= 6) edges.push({ x: runAt, dy: run })
    run = 0
  }
  for (const [dx, dy] of piece) {
    const steep = Math.abs(dy) > 1.5 * dx
    if (!steep || Math.sign(dy) !== Math.sign(run)) close()
    if (steep) {
      if (run === 0) runAt = x
      run += dy
    }
    x += dx
  }
  close()

  // Pits: a steep way down with a steep way up soon after it.
  let pits = 0
  for (let i = 0; i + 1 < edges.length; i++) {
    if (edges[i].dy <= -15 && edges[i + 1].dy >= 12 && edges[i + 1].x - edges[i].x <= 90) pits++
  }
  // Stairs: at least three edges in a row the same way, of a bike's height or so, with room to stand between.
  let steps = 0
  let longest = 0
  for (let i = 0; i < edges.length; i++) {
    const near = i > 0 && Math.sign(edges[i].dy) === Math.sign(edges[i - 1].dy) && edges[i].x - edges[i - 1].x >= 8
    steps = Math.abs(edges[i].dy) > 70 ? 0 : near ? steps + 1 : 1
    longest = Math.max(longest, steps)
  }
  if (longest >= 3 && longest * 2 >= edges.length) return 'stairs'
  if (edges.length >= 5 && (edges.length / length) * 400 >= 5) return 'jagged'
  if (pits > 0) return 'pits'

  // Falls and climbs over 60 units.
  let fall = 0
  const span = 60 / STEP
  for (let i = span; i < h.length; i++) fall = Math.max(fall, h[i - span] - h[i])
  if (fall >= 80) return 'drop'

  // Bumps: turns up and down of at least 6 units, close together.
  let turns = 0
  let dir = 0
  let extreme = h[0]
  for (const v of h) {
    if (dir >= 0 && v < extreme - 6) {
      turns++
      dir = -1
      extreme = v
    } else if (dir <= 0 && v > extreme + 6) {
      turns++
      dir = 1
      extreme = v
    } else if (dir === 0 ? Math.abs(v) > Math.abs(extreme) : v * dir > extreme * dir) {
      extreme = v
    }
  }
  if (turns >= 5 && (turns / length) * 400 >= 4) return 'bumps'
  if (h[h.length - 1] >= 0.75 * range && range >= 60) return 'climb'
  return 'hills'
}

/** Slopes of the road every 10 units, walls capped. */
function slopes(road: readonly RainbowDelta[]): number[] {
  const h = heights(road)
  const out: number[] = []
  for (let i = 2; i < h.length; i += 2) out.push(Math.max(-SLOPE_CAP, Math.min(SLOPE_CAP, (h[i] - h[i - 2]) / 10)))
  return out
}

/**
 * How much a piece repeats road from `past`: 1 = the same shape was there before, around 0.3 = nothing like
 * it. The best match over every offset, so a hill is recognised wherever it was. Flat road matches flat road.
 */
export function sameness(piece: readonly RainbowDelta[], past: readonly RainbowDelta[]): number {
  const a = slopes(piece).slice(0, 40)
  const b = slopes(past)
  if (a.length < 8 || b.length < a.length) return 0
  const size = a.reduce((s, v) => s + Math.abs(v), 0)
  const floor = 0.05 * a.length
  let best = 0
  for (let at = 0; at + a.length <= b.length; at++) {
    let miss = 0
    let other = 0
    for (let i = 0; i < a.length; i++) {
      miss += Math.abs(a[i] - b[at + i])
      other += Math.abs(b[at + i])
    }
    best = Math.max(best, 1 - miss / (size + other + floor))
  }
  return best
}

/** What a section is for in the road's story. */
export type SectionRole = 'warm-up' | 'build' | 'peak' | 'breather'
/** One section of the plan; `lift` is added to the map's difficulty. */
export type RoadSection = { theme: RoadTheme; role: SectionRole; lift: number }

/** The story, told again and again with other kinds of section: it builds up to a peak, then lets the riders breathe. */
const STORY: readonly { role: SectionRole; lift: number; themes: readonly RoadTheme[] }[] = [
  { role: 'warm-up', lift: -0.05, themes: ['hills', 'climb', 'bumps', 'stairs'] },
  { role: 'build', lift: 0.03, themes: ['bumps', 'stairs', 'pits', 'jagged', 'drop'] },
  { role: 'build', lift: 0.09, themes: ['stairs', 'pits', 'jagged', 'bumps', 'drop'] },
  { role: 'peak', lift: 0.15, themes: ['drop', 'pits', 'jagged'] },
  { role: 'breather', lift: -0.15, themes: ['hills', 'climb'] },
]

/**
 * The section to build at each chunk of a road. Of the kinds that suit its place in the story, one of the
 * least used so far, and not one of the last two where that can be helped.
 */
export function plannedSection(seed: number, index: number): RoadSection {
  const rand = mulberry32(seed)
  const plan: RoadTheme[] = []
  for (;;) {
    const { role, lift, themes } = STORY[plan.length % STORY.length]
    const fresh = themes.filter((t) => !plan.slice(-2).includes(t))
    const from = fresh.length > 0 ? fresh : themes
    const uses = (t: RoadTheme) => plan.filter((p) => p === t).length
    const least = Math.min(...from.map(uses))
    const pool = from.filter((t) => uses(t) === least)
    const theme = pool[Math.floor(rand() * pool.length)]
    if (plan.length === index) return { theme, role, lift }
    plan.push(theme)
  }
}

/** Height between the lowest and the highest point of a piece. */
export function roadRange(piece: readonly RainbowDelta[]): number {
  let y = 0
  let lo = 0
  let hi = 0
  for (const [, dy] of piece) {
    y += dy
    lo = Math.min(lo, y)
    hi = Math.max(hi, y)
  }
  return hi - lo
}
