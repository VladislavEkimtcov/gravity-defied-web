/**
 * Reading and writing .mrg level packs for the track editor.
 *
 * Layout (all integers big-endian), as the game reads it in LevelLoader/GameLevel:
 *   directory, three times (one per level: Easy, Medium, Pro):
 *     int32 trackCount, then per track: int32 offset, name bytes (at most 40, 0-terminated when shorter)
 *   track data at each offset:
 *     int8 marker (50 means 20 extra header bytes follow; the original packs write '3')
 *     int32 startX, startY, finishX, finishY  (engine units: point units * 8192)
 *     int16 pointCount, int32 x0, y0
 *     then pointCount - 1 deltas: int8 dx, int8 dy, or int8 -1 followed by absolute int32 x, y
 *
 * Point units are file integers; Y grows upward. The engine keeps only points whose x is strictly
 * greater than the previous kept point's x.
 */

export const ENGINE_SCALE = 8192
export const NAME_MAX_BYTES = 40
export const LEVEL_NAMES = ['Easy', 'Medium', 'Pro'] as const

export interface Track {
  name: string
  /** Rider start, engine units. */
  startX: number
  startY: number
  /** Finish line, engine units. finishY is stored but the game ignores it. */
  finishX: number
  finishY: number
  /** Points in file units, [x, y]. */
  points: [number, number][]
}

export interface Pack {
  levels: [Track[], Track[], Track[]]
}

export interface ParseResult {
  pack: Pack
  /** Problems found while reading: the pack still opens, with what could be read. */
  warnings: string[]
}

const decoder = new TextDecoder('latin1')

export function emptyPack(): Pack {
  return { levels: [[newTrack('Track 1')], [newTrack('Track 1')], [newTrack('Track 1')]] }
}

/** A flat starter track: 12 points 40 units apart, start on the 2nd point, finish on the 11th. */
export function newTrack(name: string): Track {
  const points: [number, number][] = []
  for (let i = 0; i < 12; ++i) points.push([i * 40, 0])
  return {
    name,
    startX: 40 * ENGINE_SCALE,
    startY: 0,
    finishX: 400 * ENGINE_SCALE - 1,
    finishY: 0,
    points,
  }
}

export function cloneTrack(t: Track): Track {
  return { ...t, points: t.points.map(([x, y]) => [x, y]) }
}

export function clonePack(p: Pack): Pack {
  return { levels: [p.levels[0].map(cloneTrack), p.levels[1].map(cloneTrack), p.levels[2].map(cloneTrack)] }
}

export function parsePack(bytes: Uint8Array): ParseResult {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const warnings: string[] = []
  const levels: [Track[], Track[], Track[]] = [[], [], []]
  let p = 0

  const dir: { offset: number; name: string }[][] = [[], [], []]
  for (let level = 0; level < 3; ++level) {
    if (p + 4 > bytes.length) {
      throw new Error(`Directory ends early in level ${level + 1}`)
    }
    const count = view.getInt32(p)
    p += 4
    if (count < 0 || count > 10000) {
      throw new Error(`Level ${level + 1} has an impossible track count (${count})`)
    }
    for (let i = 0; i < count; ++i) {
      if (p + 4 > bytes.length) {
        throw new Error(`Directory ends early in level ${level + 1}`)
      }
      const offset = view.getInt32(p)
      p += 4
      const start = p
      while (p < bytes.length && p - start < NAME_MAX_BYTES && bytes[p] !== 0) ++p
      const name = decoder.decode(bytes.subarray(start, p)).replaceAll('_', ' ')
      if (p - start < NAME_MAX_BYTES && p < bytes.length) ++p
      dir[level].push({ offset, name })
    }
  }

  for (let level = 0; level < 3; ++level) {
    for (const [i, entry] of dir[level].entries()) {
      const where = `${LEVEL_NAMES[level]} #${i + 1} "${entry.name}"`
      try {
        const { track, warning } = parseTrack(view, entry.offset, entry.name)
        if (warning !== null) warnings.push(`${where}: ${warning}`)
        levels[level].push(track)
      } catch (error) {
        warnings.push(`${where}: ${error instanceof Error ? error.message : String(error)}; replaced with a starter track`)
        levels[level].push(newTrack(entry.name))
      }
    }
  }

  return { pack: { levels }, warnings }
}

function parseTrack(view: DataView, offset: number, name: string): { track: Track; warning: string | null } {
  const len = view.byteLength
  let p = offset
  const need = (k: number) => {
    if (p < 0 || p + k > len) throw new Error(`track data at ${offset} runs past the end of the file`)
  }
  need(1)
  p += view.getInt8(p) === 50 ? 21 : 1
  need(26)
  const startX = view.getInt32(p)
  const startY = view.getInt32(p + 4)
  const finishX = view.getInt32(p + 8)
  const finishY = view.getInt32(p + 12)
  const storedCount = view.getInt16(p + 16)
  let x = view.getInt32(p + 18)
  let y = view.getInt32(p + 22)
  p += 26
  const points: [number, number][] = [[x, y]]
  let warning: string | null = null
  for (let i = 1; i < storedCount; ++i) {
    if (p >= len) {
      warning = `file ends after ${points.length} of ${storedCount} points`
      break
    }
    const dx = view.getInt8(p++)
    if (dx === -1) {
      if (p + 8 > len) {
        warning = `file ends after ${points.length} of ${storedCount} points`
        break
      }
      x = view.getInt32(p)
      y = view.getInt32(p + 4)
      p += 8
    } else {
      if (p >= len) {
        warning = `file ends after ${points.length} of ${storedCount} points`
        break
      }
      x += dx
      y += view.getInt8(p++)
    }
    points.push([x, y])
  }
  if (storedCount < 1) warning = `stored point count is ${storedCount}`
  return { track: { name, startX, startY, finishX, finishY, points }, warning }
}

/** Name bytes as the game will read them: Latin-1, spaces as '_', at most 40 bytes. */
export function encodeName(name: string): Uint8Array {
  const out: number[] = []
  for (const ch of name.replaceAll(' ', '_')) {
    const code = ch.codePointAt(0) ?? 63
    out.push(code > 0 && code < 256 ? code : 63)
    if (out.length === NAME_MAX_BYTES) break
  }
  return Uint8Array.from(out)
}

export function encodeTrack(t: Track): Uint8Array {
  if (t.points.length < 1 || t.points.length > 32767) {
    throw new Error(`"${t.name}" has ${t.points.length} points; a track needs 1 to 32767`)
  }
  const bytes: number[] = []
  const i32 = (v: number) => bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255)
  const i8 = (v: number) => bytes.push(v & 255)
  i8(0x33)
  i32(t.startX)
  i32(t.startY)
  i32(t.finishX)
  i32(t.finishY)
  bytes.push((t.points.length >>> 8) & 255, t.points.length & 255)
  let [px, py] = t.points[0]
  i32(px)
  i32(py)
  for (let i = 1; i < t.points.length; ++i) {
    const [x, y] = t.points[i]
    const dx = x - px
    const dy = y - py
    // A dx of -1 would read as the escape marker, so it goes out as an absolute point.
    if (dx >= -128 && dx <= 127 && dx !== -1 && dy >= -128 && dy <= 127) {
      i8(dx)
      i8(dy)
    } else {
      i8(-1)
      i32(x)
      i32(y)
    }
    px = x
    py = y
  }
  return Uint8Array.from(bytes)
}

export function serializePack(pack: Pack): Uint8Array {
  for (let level = 0; level < 3; ++level) {
    if (pack.levels[level].length < 1) {
      throw new Error(`${LEVEL_NAMES[level]} has no tracks; the game needs at least one in each level`)
    }
  }
  const names = pack.levels.map((tracks) => tracks.map((t) => encodeName(t.name)))
  const data = pack.levels.map((tracks) => tracks.map(encodeTrack))
  let dirSize = 0
  for (let level = 0; level < 3; ++level) {
    dirSize += 4
    for (const n of names[level]) dirSize += 4 + n.length + (n.length < NAME_MAX_BYTES ? 1 : 0)
  }
  let total = dirSize
  for (const tracks of data) for (const d of tracks) total += d.length
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  let dp = 0
  let tp = dirSize
  for (let level = 0; level < 3; ++level) {
    view.setInt32(dp, names[level].length)
    dp += 4
    for (let i = 0; i < names[level].length; ++i) {
      view.setInt32(dp, tp)
      dp += 4
      out.set(names[level][i], dp)
      dp += names[level][i].length
      if (names[level][i].length < NAME_MAX_BYTES) out[dp++] = 0
      out.set(data[level][i], tp)
      tp += data[level][i].length
    }
  }
  return out
}

/** A pack holding only this track, in every level, for a test ride. */
export function singleTrackPack(t: Track): Uint8Array {
  return serializePack({ levels: [[t], [t], [t]] })
}

/** Where the game puts the flags: indexes into the points it keeps (see LevelLoader.prepareLevelGeometry). */
export function engineFlags(t: Track): { startFlag: number; finishFlag: number; startK: number; finishK: number; kept: number[] } {
  const kept: number[] = []
  let lastX = -Infinity
  for (const [i, [x]] of t.points.entries()) {
    const fx = x * ENGINE_SCALE
    if (fx > lastX) {
      kept.push(i)
      lastX = fx
    }
  }
  let startFlag = 0
  let finishFlag = 0
  for (let k = 0; k < kept.length; ++k) {
    const x = t.points[kept[k]][0] * ENGINE_SCALE
    if (startFlag === 0 && x > t.startX) startFlag = k + 1
    if (finishFlag === 0 && x > t.finishX) finishFlag = k
  }
  startFlag = Math.min(startFlag, kept.length - 1)
  return { startFlag: kept[startFlag] ?? 0, finishFlag: kept[finishFlag] ?? 0, startK: startFlag, finishK: finishFlag, kept }
}

export type IssueKind = 'too-few-points' | 'x-not-increasing' | 'start-past-end' | 'finish-past-end' | 'finish-behind-start' | 'name'

export interface Issue {
  kind: IssueKind
  message: string
  /** The point the issue is about, when there is one. */
  point?: number
}

export function trackIssues(t: Track): Issue[] {
  const issues: Issue[] = []
  if (t.points.length < 2) {
    issues.push({ kind: 'too-few-points', message: 'A track needs at least 2 points.' })
    return issues
  }
  for (let i = 1; i < t.points.length; ++i) {
    if (t.points[i][0] <= t.points[i - 1][0]) {
      issues.push({ kind: 'x-not-increasing', point: i, message: `Point ${i + 1} is not to the right of point ${i}: the game drops it.` })
    }
  }
  const lastX = t.points[t.points.length - 1][0] * ENGINE_SCALE
  const { startK, finishK } = engineFlags(t)
  if (t.startX >= lastX) {
    issues.push({ kind: 'start-past-end', message: 'The start is past the end of the track.' })
  } else if (finishK === 0) {
    issues.push({ kind: 'finish-past-end', message: 'The finish is past the last point: it can never trigger.' })
  } else if (finishK <= startK) {
    issues.push({ kind: 'finish-behind-start', message: 'The finish flag is at or behind the start flag.' })
  }
  const enc = encodeName(t.name)
  if (t.name.trim() === '') {
    issues.push({ kind: 'name', message: 'The track has no name.' })
  } else if (decoder.decode(enc).replaceAll('_', ' ') !== t.name) {
    issues.push({ kind: 'name', message: 'The name is longer than 40 bytes or has characters the game cannot show; it will be cut or changed.' })
  }
  return issues
}

/** Flag positions that make the track finishable, as the game's "Fix track" does. */
export function fixFlags(t: Track): Track {
  const n = t.points.length
  if (n < 2) return t
  const first = t.points[0]
  const lastX = t.points[n - 1][0] * ENGINE_SCALE
  const out = cloneTrack(t)
  if (out.startX >= lastX) {
    out.startX = first[0] * ENGINE_SCALE
    out.startY = first[1] * ENGINE_SCALE
  }
  out.finishX = lastX - 1
  return out
}
