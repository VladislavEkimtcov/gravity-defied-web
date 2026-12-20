/**
 * Shape tools for runs of track points. Every function takes the points and a sorted list of selected
 * indices, returns new points, and keeps x strictly increasing.
 */

export type Points = [number, number][]

/** Contiguous runs [first, last] in a sorted index list. */
export function runs(indices: number[]): [number, number][] {
  const out: [number, number][] = []
  for (const i of indices) {
    const last = out[out.length - 1]
    if (last !== undefined && i === last[1] + 1) last[1] = i
    else out.push([i, i])
  }
  return out
}

/** The span from the first to the last selected point, as one run. */
function span(indices: number[]): [number, number] | null {
  return indices.length < 2 ? null : [indices[0], indices[indices.length - 1]]
}

function copy(points: Points): Points {
  return points.map(([x, y]) => [x, y])
}

/** Moves the selected points by dx, dy, limited so none passes an unselected neighbour. Returns the dx used. */
export function moveSelection(points: Points, indices: number[], dx: number, dy: number): { points: Points; dx: number } {
  let lo = -Infinity
  let hi = Infinity
  for (const [a, b] of runs(indices)) {
    if (a > 0) lo = Math.max(lo, points[a - 1][0] + 1 - points[a][0])
    if (b < points.length - 1) hi = Math.min(hi, points[b + 1][0] - 1 - points[b][0])
  }
  const used = Math.max(lo, Math.min(hi, dx))
  const out = copy(points)
  for (const i of indices) out[i] = [points[i][0] + used, points[i][1] + dy]
  return { points: out, dx: used }
}

/** Averages each selected inner point's height with its neighbours (x stays). */
export function smooth(points: Points, indices: number[], strength = 0.5): Points {
  const out = copy(points)
  for (const i of indices) {
    if (i === 0 || i === points.length - 1) continue
    const [x0, y0] = points[i - 1]
    const [x1, y1] = points[i]
    const [x2, y2] = points[i + 1]
    const lineY = x2 === x0 ? y1 : y0 + ((y2 - y0) * (x1 - x0)) / (x2 - x0)
    out[i] = [x1, Math.round(y1 + (lineY - y1) * strength)]
  }
  return out
}

/** Removes selected points that lie within `tolerance` of the line through their kept neighbours (Ramer-Douglas-Peucker). */
export function simplify(points: Points, indices: number[], tolerance = 2): Points {
  const s = span(indices)
  if (s === null) return copy(points)
  const [a, b] = s
  const keep = new Set<number>([a, b])
  const rdp = (i: number, j: number) => {
    let best = -1
    let bestD = tolerance
    const [x0, y0] = points[i]
    const [x1, y1] = points[j]
    const len = Math.hypot(x1 - x0, y1 - y0) || 1
    for (let k = i + 1; k < j; ++k) {
      const d = Math.abs((y1 - y0) * points[k][0] - (x1 - x0) * points[k][1] + x1 * y0 - y1 * x0) / len
      if (d > bestD) {
        best = k
        bestD = d
      }
    }
    if (best >= 0) {
      keep.add(best)
      rdp(i, best)
      rdp(best, j)
    }
  }
  rdp(a, b)
  const selected = new Set(indices)
  return points.filter((_, i) => i < a || i > b || keep.has(i) || !selected.has(i)).map(([x, y]) => [x, y])
}

/** Puts a point halfway between each pair of neighbouring selected points (where there is room). */
export function subdivide(points: Points, indices: number[]): Points {
  const selected = new Set(indices)
  const out: Points = []
  for (let i = 0; i < points.length; ++i) {
    out.push([points[i][0], points[i][1]])
    const next = points[i + 1]
    if (next !== undefined && selected.has(i) && selected.has(i + 1) && next[0] - points[i][0] >= 2) {
      out.push([Math.round((points[i][0] + next[0]) / 2), Math.round((points[i][1] + next[1]) / 2)])
    }
  }
  return out
}

/** Lines the selected points up on the straight line from the first selected point to the last. */
export function straighten(points: Points, indices: number[]): Points {
  const s = span(indices)
  if (s === null) return copy(points)
  const [a, b] = s
  const out = copy(points)
  const [x0, y0] = points[a]
  const [x1, y1] = points[b]
  for (let i = a + 1; i < b; ++i) out[i] = [points[i][0], Math.round(y0 + ((y1 - y0) * (points[i][0] - x0)) / (x1 - x0 || 1))]
  return out
}

/** Scales the selected points' height over the line from the first selected point to the last (-1 flips it). */
export function scaleHeight(points: Points, indices: number[], factor: number): Points {
  const s = span(indices)
  if (s === null) return copy(points)
  const [a, b] = s
  const out = copy(points)
  const [x0, y0] = points[a]
  const [x1, y1] = points[b]
  for (let i = a + 1; i < b; ++i) {
    const lineY = y0 + ((y1 - y0) * (points[i][0] - x0)) / (x1 - x0 || 1)
    out[i] = [points[i][0], Math.round(lineY + (points[i][1] - lineY) * factor)]
  }
  return out
}

export interface Preset {
  id: string
  label: string
  /** Points relative to the insertion point, x > 0 and increasing. The last point's y is the height change. */
  points: Points
}

function wave(width: number, height: number, cycles: number, steps: number): Points {
  const out: Points = []
  for (let i = 1; i <= steps; ++i) out.push([Math.round((width * i) / steps), Math.round(height * Math.sin((2 * Math.PI * cycles * i) / steps))])
  return out
}

function hill(width: number, height: number, steps: number): Points {
  const out: Points = []
  for (let i = 1; i <= steps; ++i) out.push([Math.round((width * i) / steps), Math.round((height * (1 - Math.cos((2 * Math.PI * i) / steps))) / 2)])
  return out
}

export const PRESETS: Preset[] = [
  { id: 'kicker', label: 'Kicker ramp', points: [[40, 6], [70, 18], [95, 34], [105, 40], [106, 0], [140, 0]] },
  { id: 'gap', label: 'Gap jump', points: [[40, 12], [70, 28], [80, 30], [82, -90], [150, -90], [152, -4], [200, 0], [240, 0]] },
  { id: 'hill', label: 'Hill', points: hill(200, 60, 10) },
  { id: 'valley', label: 'Valley', points: hill(200, -60, 10) },
  { id: 'stairs', label: 'Stairs up', points: [[1, 16], [40, 16], [41, 32], [80, 32], [81, 48], [120, 48], [121, 64], [160, 64]] },
  { id: 'drop', label: 'Drop', points: [[20, 0], [21, -60], [60, -60]] },
  { id: 'wave', label: 'Waves', points: wave(300, 20, 3, 18) },
  { id: 'loop-hump', label: 'Wheelie bumps', points: [[20, 8], [30, 8], [40, 0], [60, 0], [70, 8], [80, 8], [90, 0], [110, 0]] },
]

/**
 * Inserts relative points after point `after` (or before the first point when -1): the points after the
 * insertion shift right by the run's width and up by its height change. Returns the new points and the
 * indices of the inserted ones.
 */
export function insertRun(points: Points, after: number, run: Points): { points: Points; inserted: number[]; dx: number; dy: number } {
  if (run.length === 0) return { points: copy(points), inserted: [], dx: 0, dy: 0 }
  const base = after >= 0 ? points[after] : [points[0][0] - run[run.length - 1][0] - 1, points[0][1]]
  const dx = run[run.length - 1][0]
  const dy = run[run.length - 1][1]
  const out: Points = []
  for (let i = 0; i <= after; ++i) out.push([points[i][0], points[i][1]])
  const inserted: number[] = []
  for (const [rx, ry] of run) {
    inserted.push(out.length)
    out.push([base[0] + rx, base[1] + ry])
  }
  for (let i = after + 1; i < points.length; ++i) out.push([points[i][0] + (after >= 0 ? dx : 0), points[i][1] + (after >= 0 ? dy : 0)])
  return { points: out, inserted, dx: after >= 0 ? dx : 0, dy: after >= 0 ? dy : 0 }
}

/** The selected points as a run relative to the point before the first one (for copy and paste). */
export function toRun(points: Points, indices: number[]): Points {
  if (indices.length === 0) return []
  const first = indices[0]
  const origin = first > 0 ? points[first - 1] : [points[first][0] - 1, points[first][1]]
  return indices.map((i) => [points[i][0] - origin[0], points[i][1] - origin[1]])
}
