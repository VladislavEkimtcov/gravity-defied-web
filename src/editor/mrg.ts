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
 * Point units are file integers; Y grows upward. The engine stores each point as (v << 16) >> 3, so
 * values outside -32768..32767 wrap, and it keeps only points whose x is strictly greater than the last
 * point it kept. Everything below that judges a track works on those engine values.
 */

export const ENGINE_SCALE = 8192
export const NAME_MAX_BYTES = 40
export const COORD_MIN = -32768
export const COORD_MAX = 32767
export const LEVEL_NAMES = ['Easy', 'Medium', 'Pro'] as const

/** Start-height rules, measured with the game's physics (see docs/track-builder-review.md, fault 1). */
export const SPAWN = {
  /** Half the wheelbase: the wheels sit 14 units either side of the start, plus their radius. */
  halfWheelbase: 21,
  /** Below this height over the ground at the start, the rider crashes with either 3D setting. */
  minHeight: 6,
  /** Below this clearance over the highest ground under the wheels, the default 3D view can crash. */
  safeClearance: 14,
  /** Where Fix start puts the rider: this far above the highest ground under the wheels. */
  fixClearance: 16,
  /** A longer drop from the start to the ground can crash on landing. */
  maxDrop: 150,
} as const

export type NameEncoding = 'cp1252' | 'cp1251'

export interface Track {
  /** The name exactly as stored: at most 40 bytes, spaces stored as '_'. */
  nameBytes: Uint8Array
  /** The name decoded as windows-1252 with '_' as spaces, kept in step with nameBytes (change names with withName). */
  readonly name: string
  /** The 20 extra header bytes of the marker-50 header variant, kept as found. */
  extHeader: Uint8Array | null
  /** Rider start, engine units. */
  startX: number
  startY: number
  /** Finish line, engine units. finishY is stored but the game ignores it. */
  finishX: number
  finishY: number
  /** Points in file units, [x, y]. */
  points: [number, number][]
  /** What was wrong with this track's data when the pack was read, if anything. */
  damage?: string
  /** True when the data could not be read at all and this is a stand-in. */
  placeholder?: boolean
}

export interface Pack {
  levels: [Track[], Track[], Track[]]
}

export interface ParseResult {
  pack: Pack
  /** Problems found while reading: the pack still opens, with what could be read or recovered. */
  warnings: string[]
}

// ---------------------------------------------------------------------------
// Names: explicit byte tables, so browsers and Node agree (TextDecoder('latin1') is windows-1252 in
// browsers and ISO-8859-1 in Node).
// ---------------------------------------------------------------------------

// prettier-ignore
const CP1252_80_9F = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
]
// prettier-ignore
const CP1251_80_BF = [
  0x402, 0x403, 0x201a, 0x453, 0x201e, 0x2026, 0x2020, 0x2021, 0x20ac, 0x2030, 0x409, 0x2039, 0x40a, 0x40c, 0x40b, 0x40f,
  0x452, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x98, 0x2122, 0x459, 0x203a, 0x45a, 0x45c, 0x45b, 0x45f,
  0xa0, 0x40e, 0x45e, 0x408, 0xa4, 0x490, 0xa6, 0xa7, 0x401, 0xa9, 0x404, 0xab, 0xac, 0xad, 0xae, 0x407,
  0xb0, 0xb1, 0x406, 0x456, 0x491, 0xb5, 0xb6, 0xb7, 0x451, 0x2116, 0x454, 0xbb, 0x458, 0x405, 0x455, 0x457,
]

function table(enc: NameEncoding): number[] {
  const t: number[] = []
  for (let b = 0; b < 256; ++b) {
    if (b < 0x80) t.push(b)
    else if (enc === 'cp1252') t.push(b < 0xa0 ? CP1252_80_9F[b - 0x80] : b)
    else t.push(b < 0xc0 ? CP1251_80_BF[b - 0x80] : 0x410 + (b - 0xc0))
  }
  return t
}

const DECODE: Record<NameEncoding, number[]> = { cp1252: table('cp1252'), cp1251: table('cp1251') }
const ENCODE: Record<NameEncoding, Map<number, number>> = {
  cp1252: new Map(DECODE.cp1252.map((cp, b) => [cp, b])),
  cp1251: new Map(DECODE.cp1251.map((cp, b) => [cp, b])),
}

export function decodeBytes(bytes: Uint8Array, enc: NameEncoding): string {
  let s = ''
  for (const b of bytes) s += String.fromCodePoint(DECODE[enc][b])
  return s
}

/** The name as the editor shows it ('_' read as a space, as the game does). */
export function trackName(t: Track, enc: NameEncoding = 'cp1252'): string {
  return decodeBytes(t.nameBytes, enc).replaceAll('_', ' ')
}

/** Name bytes for `name`, and whether it fit: characters outside the encoding become '?', and the name is cut at 40 bytes. */
export function encodeName(name: string, enc: NameEncoding = 'cp1252'): { bytes: Uint8Array; exact: boolean } {
  const out: number[] = []
  let exact = true
  for (const ch of name.replaceAll(' ', '_')) {
    const b = ENCODE[enc].get(ch.codePointAt(0) ?? 63)
    if (b === undefined || b === 0) exact = false
    out.push(b === undefined || b === 0 ? 63 : b)
    if (out.length === NAME_MAX_BYTES) {
      if ([...name.replaceAll(' ', '_')].length > NAME_MAX_BYTES) exact = false
      break
    }
  }
  return { bytes: Uint8Array.from(out), exact }
}

export function withName(t: Track, name: string, enc: NameEncoding = 'cp1252'): Track {
  return withNameBytes(t, encodeName(name, enc).bytes)
}

export function withNameBytes(t: Track, nameBytes: Uint8Array): Track {
  return { ...t, nameBytes, name: decodeBytes(nameBytes, 'cp1252').replaceAll('_', ' ') }
}

/** A guess at a pack's name encoding: mostly Cyrillic-range bytes means cp1251. */
export function guessEncoding(pack: Pack): NameEncoding {
  let high = 0
  let cyr = 0
  for (const level of pack.levels) {
    for (const t of level) {
      for (const b of t.nameBytes) {
        if (b >= 0x80) ++high
        if (b >= 0xc0) ++cyr
      }
    }
  }
  return high > 0 && cyr / high > 0.6 ? 'cp1251' : 'cp1252'
}

// ---------------------------------------------------------------------------
// Tracks and packs
// ---------------------------------------------------------------------------

export function emptyPack(): Pack {
  return { levels: [[newTrack('Track 1')], [newTrack('Track 1')], [newTrack('Track 1')]] }
}

/** A flat starter track: 12 points 40 units apart, the rider 16 units above the 2nd point, the finish on the 11th. */
export function newTrack(name: string): Track {
  const points: [number, number][] = []
  for (let i = 0; i < 12; ++i) points.push([i * 40, 0])
  const nameBytes = encodeName(name).bytes
  return {
    nameBytes,
    name: decodeBytes(nameBytes, 'cp1252').replaceAll('_', ' '),
    extHeader: null,
    startX: 40 * ENGINE_SCALE,
    startY: SPAWN.fixClearance * ENGINE_SCALE,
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

// ---------------------------------------------------------------------------
// Parsing, with the repair script's recovery (archive/scripts/repair_mrg_corpus.mjs)
// ---------------------------------------------------------------------------

interface DirEntry {
  offset: number
  nameBytes: Uint8Array
}

function parseDirectory(bytes: Uint8Array, extraNul: boolean): { dir: DirEntry[][]; headerEnd: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const dir: DirEntry[][] = [[], [], []]
  let p = 0
  for (let level = 0; level < 3; ++level) {
    if (p + 4 > bytes.length) throw new Error(`Directory ends early in level ${level + 1}`)
    const count = view.getInt32(p)
    p += 4
    if (count < 0 || count > 10000) throw new Error(`Level ${level + 1} has an impossible track count (${count})`)
    for (let i = 0; i < count; ++i) {
      if (p + 4 > bytes.length) throw new Error(`Directory ends early in level ${level + 1}`)
      const offset = view.getInt32(p)
      p += 4
      const start = p
      while (p < bytes.length && p - start < NAME_MAX_BYTES && bytes[p] !== 0) ++p
      const nameBytes = bytes.slice(start, p)
      // The engine reads at most 40 bytes, stopping after a 0; a 40-byte name has no terminator.
      // Some editors still wrote a 0 after a 40-byte name (the extraNul reading).
      if ((extraNul || p - start < NAME_MAX_BYTES) && p < bytes.length && bytes[p] === 0) ++p
      dir[level].push({ offset, nameBytes })
    }
  }
  return { dir, headerEnd: p }
}

interface RawTrack {
  extHeader: Uint8Array | null
  startX: number
  startY: number
  finishX: number
  finishY: number
  storedCount: number
  points: [number, number][]
  end: number
}

/** Reads one track. With `walk`, reads points until `limit` instead of trusting the stored count. */
function readTrack(bytes: Uint8Array, offset: number, limit: number, walk: boolean): RawTrack {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let p = offset
  const need = (k: number) => {
    if (p < 0 || p + k > limit) throw new Error(`track data at ${offset} runs past ${limit}`)
  }
  need(1)
  let extHeader: Uint8Array | null = null
  if (bytes[p] === 50) {
    need(21)
    extHeader = bytes.slice(p + 1, p + 21)
    p += 21
  } else {
    p += 1
  }
  need(26)
  const t: RawTrack = {
    extHeader,
    startX: view.getInt32(p),
    startY: view.getInt32(p + 4),
    finishX: view.getInt32(p + 8),
    finishY: view.getInt32(p + 12),
    storedCount: view.getInt16(p + 16),
    points: [],
    end: 0,
  }
  let x = view.getInt32(p + 18)
  let y = view.getInt32(p + 22)
  p += 26
  t.points.push([x, y])
  const step = () => {
    need(1)
    const dx = view.getInt8(p++)
    if (dx === -1) {
      need(8)
      x = view.getInt32(p)
      y = view.getInt32(p + 4)
      p += 8
    } else {
      need(1)
      x += dx
      y += view.getInt8(p++)
    }
    t.points.push([x, y])
  }
  if (walk) {
    // Editor-written tracks often end with one 0 padding byte before the next track.
    while (limit - p >= 2) step()
    if (p === limit - 1 && bytes[p] === 0) p = limit
  } else {
    for (let i = 1; i < t.storedCount; ++i) step()
  }
  t.end = p
  return t
}

function fromRaw(raw: RawTrack, nameBytes: Uint8Array, damage?: string): Track {
  const t: Track = {
    nameBytes,
    name: decodeBytes(nameBytes, 'cp1252').replaceAll('_', ' '),
    extHeader: raw.extHeader,
    startX: raw.startX,
    startY: raw.startY,
    finishX: raw.finishX,
    finishY: raw.finishY,
    points: raw.points,
  }
  if (damage !== undefined) t.damage = damage
  return t
}

function placeholder(nameBytes: Uint8Array, why: string): Track {
  return { ...withNameBytes(newTrack(''), nameBytes), placeholder: true, damage: `${why}; this is a stand-in starter track` }
}

function readTracks(bytes: Uint8Array, dir: DirEntry[][], headerEnd: number): { levels: [Track[], Track[], Track[]]; damaged: number } {
  const boundaries = [...new Set([...dir.flat().map((e) => e.offset), bytes.length])].sort((a, b) => a - b)
  const nextBoundary = (off: number) => boundaries.find((b) => b > off) ?? bytes.length
  const levels: [Track[], Track[], Track[]] = [[], [], []]
  let damaged = 0
  for (let level = 0; level < 3; ++level) {
    for (const entry of dir[level]) {
      const inDirectory = entry.offset < headerEnd && bytes[entry.offset] !== 0x33 && bytes[entry.offset] !== 0x32
      if (entry.offset < 0 || entry.offset >= bytes.length || inDirectory) {
        ++damaged
        levels[level].push(placeholder(entry.nameBytes, `offset ${entry.offset} points ${inDirectory ? 'into the directory' : 'past the end of the file'}`))
        continue
      }
      const limit = nextBoundary(entry.offset)
      let walked: RawTrack | null = null
      try {
        walked = readTrack(bytes, entry.offset, limit, true)
        if (walked.end !== limit) walked = null
      } catch {
        walked = null
      }
      let raw: RawTrack | null = null
      try {
        raw = readTrack(bytes, entry.offset, bytes.length, false)
        if (raw.storedCount < 1 || keptIndices(raw.points).length < 2) throw new Error('bad count')
      } catch {
        raw = null
      }
      if (raw !== null) {
        const n = walked?.points.length ?? 0
        // A count that wrapped past 255 or 65535 still parses but silently loses the end of the track.
        if (walked !== null && n > raw.storedCount && raw.end < limit && (n - raw.storedCount) % 256 === 0 && n <= 32767) {
          ++damaged
          levels[level].push(fromRaw(walked, entry.nameBytes, `point count ${raw.storedCount} in the header, ${n} points in the data: recovered`))
        } else {
          levels[level].push(fromRaw(raw, entry.nameBytes))
        }
        continue
      }
      if (walked !== null && keptIndices(walked.points).length >= 2 && walked.points.length <= 32767) {
        ++damaged
        levels[level].push(fromRaw(walked, entry.nameBytes, `point count ${walked.storedCount} in the header, ${walked.points.length} points in the data: recovered`))
        continue
      }
      ++damaged
      levels[level].push(placeholder(entry.nameBytes, 'track data is truncated or unreadable'))
    }
  }
  return { levels, damaged }
}

export function parsePack(bytes: Uint8Array): ParseResult {
  // Read the directory as the engine does and as the writer meant it; keep whichever loses fewer tracks.
  let best: { levels: [Track[], Track[], Track[]]; damaged: number; shifted: boolean } | null = null
  let lastError: unknown = null
  for (const extraNul of [false, true]) {
    try {
      const { dir, headerEnd } = parseDirectory(bytes, extraNul)
      const shifted = extraNul && dir.flat().some((e) => e.nameBytes.length >= NAME_MAX_BYTES)
      if (extraNul && !shifted) continue
      const r = readTracks(bytes, dir, headerEnd)
      if (best === null || r.damaged < best.damaged) best = { ...r, shifted }
    } catch (error) {
      lastError = error
    }
  }
  if (best === null) throw lastError instanceof Error ? lastError : new Error(String(lastError))
  const warnings: string[] = []
  if (best.shifted) warnings.push("The directory has an extra 0 byte after a 40-byte name, which shifts the game's reading. Saving rewrites it.")
  for (let level = 0; level < 3; ++level) {
    for (const [i, t] of best.levels[level].entries()) {
      if (t.damage !== undefined) warnings.push(`${LEVEL_NAMES[level]} #${i + 1} "${trackName(t)}": ${t.damage}`)
    }
    if (best.levels[level].length === 0) warnings.push(`${LEVEL_NAMES[level]} has no tracks; the game needs at least one.`)
  }
  return { pack: { levels: best.levels }, warnings }
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

export function encodeTrack(t: Track): Uint8Array {
  if (t.points.length < 1 || t.points.length > 32767) {
    throw new Error(`"${trackName(t)}" has ${t.points.length} points; a track needs 1 to 32767`)
  }
  for (const v of [t.startX, t.startY, t.finishX, t.finishY]) {
    if (!Number.isInteger(v) || v < -0x80000000 || v > 0x7fffffff) throw new Error(`"${trackName(t)}" has a start or finish out of range`)
  }
  const bytes: number[] = []
  const i32 = (v: number) => bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255)
  const i8 = (v: number) => bytes.push(v & 255)
  if (t.extHeader !== null) {
    i8(50)
    for (const b of t.extHeader) bytes.push(b)
  } else {
    i8(0x33)
  }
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
  const names = pack.levels.map((tracks) => tracks.map((t) => t.nameBytes.subarray(0, NAME_MAX_BYTES)))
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

/** A pack holding only this track, in every level, for a test ride or a physics check. */
export function singleTrackPack(t: Track): Uint8Array {
  return serializePack({ levels: [[t], [t], [t]] })
}

// ---------------------------------------------------------------------------
// The track as the engine sees it
// ---------------------------------------------------------------------------

/** A file coordinate as the engine stores it: (v << 16) >> 3, which wraps outside -32768..32767. */
export function toEngine(v: number): number {
  return (v << 16) >> 3
}

/** Indices of the points the engine keeps: each x (as stored) strictly greater than the last kept one. */
export function keptIndices(points: [number, number][]): number[] {
  const kept: number[] = []
  let last = -Infinity
  for (const [i, [x]] of points.entries()) {
    const ex = toEngine(x)
    if (ex > last) {
      kept.push(i)
      last = ex
    }
  }
  return kept
}

/** Where the game puts the flags (LevelLoader.prepareLevelGeometry), as point indices and as positions in `kept`. */
export function engineFlags(t: Track): { startFlag: number; finishFlag: number; startK: number; finishK: number; kept: number[] } {
  const kept = keptIndices(t.points)
  let startK = 0
  let finishK = 0
  for (let k = 0; k < kept.length; ++k) {
    const x = toEngine(t.points[kept[k]][0])
    if (startK === 0 && x > t.startX) startK = k + 1
    if (finishK === 0 && x > t.finishX) finishK = k
  }
  startK = Math.min(startK, kept.length - 1)
  return { startFlag: kept[startK] ?? 0, finishFlag: kept[finishK] ?? 0, startK, finishK, kept }
}

/** Ground height (engine units) at engine x, over the kept points, as GameLevel.surfaceYAtLevelX. */
export function surfaceAt(t: Track, x: number, kept = keptIndices(t.points)): number {
  const n = kept.length
  if (n === 0) return 0
  const px = (k: number) => toEngine(t.points[kept[k]][0])
  const py = (k: number) => toEngine(t.points[kept[k]][1])
  if (x <= px(0)) return py(0)
  if (x >= px(n - 1)) return py(n - 1)
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (px(mid) <= x) lo = mid
    else hi = mid
  }
  const dx = px(hi) - px(lo)
  return dx <= 0 ? py(lo) : Math.round(py(lo) + ((py(hi) - py(lo)) * (x - px(lo))) / dx)
}

/** The highest ground under the bike's wheels for a start at engine x. */
export function groundUnderWheels(t: Track, x: number, kept = keptIndices(t.points)): number {
  let max = -Infinity
  for (let dx = -SPAWN.halfWheelbase; dx <= SPAWN.halfWheelbase; ++dx) max = Math.max(max, surfaceAt(t, x + dx * ENGINE_SCALE, kept))
  return max
}

/** Heights of the start over the ground, in file units. */
export function startClearance(t: Track): { height: number; clearance: number } {
  const kept = keptIndices(t.points)
  return {
    height: (t.startY - surfaceAt(t, t.startX, kept)) / ENGINE_SCALE,
    clearance: (t.startY - groundUnderWheels(t, t.startX, kept)) / ENGINE_SCALE,
  }
}

// ---------------------------------------------------------------------------
// Problems
// ---------------------------------------------------------------------------

export type IssueKind =
  | 'damaged'
  | 'too-few-points'
  | 'out-of-range'
  | 'dropped-points'
  | 'start-past-end'
  | 'finish-past-end'
  | 'finish-behind-start'
  | 'start-in-ground'
  | 'start-low'
  | 'start-high'
  | 'spawn-crash'
  | 'name'

export type FixKind = 'flags' | 'start' | 'drop-points'

export interface Issue {
  kind: IssueKind
  /** 'error': the track (or, with `breaksPack`, the whole pack) won't work in the game. */
  severity: 'error' | 'warning'
  message: string
  /** The game refuses the whole pack while this is there. */
  breaksPack?: boolean
  /** Points the issue is about. */
  points?: number[]
  /** The one-click fix for it, if there is one. */
  fix?: FixKind
}

export function trackIssues(t: Track): Issue[] {
  const issues: Issue[] = []
  if (t.damage !== undefined) {
    issues.push({ kind: 'damaged', severity: t.placeholder ? 'error' : 'warning', message: `Damaged in the file: ${t.damage}.` })
  }
  const outside = (v: number) => v < COORD_MIN || v > COORD_MAX
  const far = t.points.flatMap(([x, y], i) => (outside(x) || outside(y) ? [i] : []))
  if (far.length > 0) {
    issues.push({ kind: 'out-of-range', severity: 'error', points: far, message: `${far.length} point(s) are outside ${COORD_MIN}..${COORD_MAX}, where the game's coordinates wrap around.` })
  }
  if ([t.startX, t.startY, t.finishX].some((v) => outside(Math.round(v / ENGINE_SCALE)))) {
    issues.push({ kind: 'out-of-range', severity: 'error', message: `The start or finish is outside ${COORD_MIN}..${COORD_MAX}.` })
  }
  const kept = keptIndices(t.points)
  if (kept.length < 2) {
    issues.push({ kind: 'too-few-points', severity: 'error', breaksPack: true, message: 'The game keeps fewer than 2 points of this track, so it refuses the whole pack.' })
    return issues
  }
  if (kept.length < t.points.length) {
    const keptSet = new Set(kept)
    const dropped = t.points.flatMap((_, i) => (keptSet.has(i) ? [] : [i]))
    issues.push({
      kind: 'dropped-points',
      severity: 'warning',
      points: dropped,
      fix: 'drop-points',
      message: `The game drops ${dropped.length} point(s) that are not right of the point before (${dropped
        .slice(0, 5)
        .map((i) => i + 1)
        .join(', ')}${dropped.length > 5 ? ', …' : ''}).`,
    })
  }
  const lastX = toEngine(t.points[kept[kept.length - 1]][0])
  const { startK, finishK } = engineFlags(t)
  let flagsOk = false
  if (t.startX >= lastX) {
    issues.push({ kind: 'start-past-end', severity: 'error', fix: 'flags', message: 'The start is past the end of the track.' })
  } else if (finishK === 0) {
    issues.push({ kind: 'finish-past-end', severity: 'error', fix: 'flags', message: 'The finish is past the last point: it can never trigger.' })
  } else if (finishK <= startK) {
    issues.push({ kind: 'finish-behind-start', severity: 'error', fix: 'flags', message: 'The finish flag is at or behind the start flag.' })
  } else {
    flagsOk = true
  }
  if (flagsOk) {
    const { height, clearance } = startClearance(t)
    if (height < SPAWN.minHeight) {
      issues.push({
        kind: 'start-in-ground',
        severity: 'error',
        fix: 'start',
        message: height < -16 ? 'The rider starts under the ground and falls through it.' : `The rider starts in the ground (${Math.round(height)} units over it) and crashes at once.`,
      })
    } else if (clearance < SPAWN.safeClearance) {
      issues.push({ kind: 'start-low', severity: 'warning', fix: 'start', message: `The rider starts only ${Math.round(clearance)} units over the ground under the wheels; with the 3D view on it may crash at once.` })
    } else if (clearance > SPAWN.maxDrop) {
      issues.push({ kind: 'start-high', severity: 'warning', fix: 'start', message: `The rider drops ${Math.round(clearance)} units at the start and may crash on landing.` })
    }
  }
  if (t.nameBytes.length === 0) issues.push({ kind: 'name', severity: 'warning', message: 'The track has no name.' })
  return issues
}

/** Problems that make the game refuse the whole pack (beyond any single track). */
export function packIssues(pack: Pack): string[] {
  const out: string[] = []
  for (let level = 0; level < 3; ++level) {
    if (pack.levels[level].length === 0) out.push(`${LEVEL_NAMES[level]} has no tracks; the game needs at least one in each level.`)
    for (const [i, t] of pack.levels[level].entries()) {
      if (trackIssues(t).some((x) => x.breaksPack)) out.push(`${LEVEL_NAMES[level]} #${i + 1} "${trackName(t)}" keeps fewer than 2 points.`)
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Fixes
// ---------------------------------------------------------------------------

/** Start X for a start that must move: a little into the track, so both wheels have ground. */
function safeStartX(t: Track, kept: number[]): number {
  const firstX = toEngine(t.points[kept[0]][0])
  const lastX = toEngine(t.points[kept[kept.length - 1]][0])
  const want = firstX + 30 * ENGINE_SCALE
  return want < lastX ? want : Math.floor((firstX + lastX) / 2)
}

/** Puts the rider SPAWN.fixClearance above the highest ground under the wheels (moving it onto the track first if it is off it). */
export function fixStart(t: Track): Track {
  const kept = keptIndices(t.points)
  if (kept.length < 2) return t
  const out = cloneTrack(t)
  const lastX = toEngine(t.points[kept[kept.length - 1]][0])
  if (out.startX >= lastX) out.startX = safeStartX(t, kept)
  out.startY = groundUnderWheels(out, out.startX, kept) + SPAWN.fixClearance * ENGINE_SCALE
  return out
}

/** Flag positions that make the track finishable, as the game's "Fix track" does, with a safe start height. */
export function fixFlags(t: Track): Track {
  const kept = keptIndices(t.points)
  if (kept.length < 2) return t
  const lastX = toEngine(t.points[kept[kept.length - 1]][0])
  let out = cloneTrack(t)
  let movedStart = false
  if (out.startX >= lastX) {
    out.startX = safeStartX(t, kept)
    movedStart = true
  }
  // Just below the last point puts the finish flag on the last point.
  out.finishX = lastX - 1
  let f = engineFlags(out)
  if (f.finishK <= f.startK) {
    // The start is in the last segment: move it to the beginning.
    out.startX = safeStartX(t, kept)
    movedStart = true
    f = engineFlags(out)
  }
  if (f.finishK <= f.startK) {
    // Too short to start inside the track: start just before the first point.
    out.startX = toEngine(t.points[kept[0]][0]) - 1
  }
  if (movedStart || startClearance(out).height < SPAWN.minHeight) out = fixStart(out)
  return out
}

/** Removes the points the engine would drop. */
export function dropIgnoredPoints(t: Track): Track {
  const kept = keptIndices(t.points)
  return { ...t, points: kept.map((i) => [t.points[i][0], t.points[i][1]] as [number, number]) }
}

export function applyFix(t: Track, fix: FixKind): Track {
  return fix === 'flags' ? fixFlags(t) : fix === 'start' ? fixStart(t) : dropIgnoredPoints(t)
}

/** The finish value that puts the finish flag exactly on the point at file x. */
export function finishOnPoint(x: number): number {
  return toEngine(x) - 1
}
