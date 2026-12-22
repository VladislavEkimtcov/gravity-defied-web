// LAN multiplayer protocol shared by the browser and the Node launcher (multi.md §5).
// Everything here is pure (no DOM, no Node APIs) so both sides can import it.
import { CAREER_MAX_SEGMENTS, type SegmentBest } from './career.ts'
import { isRainbowDelta, RAINBOW_AI_MAX_FILE_X, type RainbowDelta } from './rainbowAi.ts'

export const PROTOCOL_VERSION = 1
export const DISCOVERY_PORT = 47999
export const GAME_PORT_RANGE = [47900, 47909] as const
export const AGENT_WS_PATH = '/gdmp/agent'
export const SHARE_INFO_PATH = '/gdmp/share'
export const SOURCE_ZIP_PATH = '/gdmp/source.zip'
/** Sent to browsers on other machines: hosting stays with the launcher's own machine. */
export const REMOTE_HOST_ERROR = 'Host from your own launcher'

/** What the launcher reports for the Sharing menu. */
export type ShareInfo = { lan: string[]; internet: string[]; port: number }

export function parseShareInfo(x: unknown): ShareInfo | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const urls = (v: unknown) => (Array.isArray(v) && v.every((u) => typeof u === 'string' && u.length <= 200) ? (v as string[]).slice(0, 16) : null)
  const lan = urls(o.lan)
  const internet = urls(o.internet)
  if (lan === null || internet === null || typeof o.port !== 'number') return null
  return { lan, internet, port: o.port }
}

/** True for addresses that only reach the machine itself. */
export function isLoopbackHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase()
  return h === 'localhost' || h === '::1' || h.startsWith('127.') || h === '::ffff:127.0.0.1'
}
export const BEACON_INTERVAL_MS = 1000
export const BEACON_TTL_MS = 4000
export const TICK_MS = 30
export const PHYSICS_STEPS_PER_TICK = 2
export const RUN_MS_PER_STEP = 20
export const SNAPSHOT_INTERVAL_MS = 50
export const GHOST_INTERP_DELAY_MS = 100
export const GHOST_STALE_MS = 2000
export const COUNTDOWN_MS = 3000
export const RESULTS_MS = 10000
export const TIME_LIMIT_OPTIONS_S = [5, 10, 15, 30, 45, 60, 120, 180, 240, 300, 420, 600] as const
export const DEFAULT_TIME_LIMIT_INDEX = 6
export const MAX_HUMANS = 8
export const MAX_BOTS = 7
export const PLAYER_NAME_MAX = 12
export const SERVER_NAME_MAX = 20
export const CHAT_MESSAGE_MAX = 160
export const CHAT_HISTORY_LIMIT = 20
export const FINISH_GRACE_MS = 250
export const IDLE_SHUTDOWN_MS = 600000
export const RECONNECT_HOLD_MS = 60000
export const PERSPECTIVE_Y_OFFSET_F16 = 131072
export const MAX_PACK_BYTES = 1048576
/** Upper sanity bound on progressF16: Rainbow Road goes on past 100%, and Career Runner counts 100% per segment. */
export const MAX_PROGRESS_F16 = 65536 * CAREER_MAX_SEGMENTS
export const LEAGUE_NAMES = ['100cc', '175cc', '220cc', '325cc'] as const
export const LEVEL_NAMES = ['Easy', 'Medium', 'Pro'] as const

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

/** Render-state snapshot of one rider, perspective-free (multi.md §4.3, §4.5). */
export type GhostSnap = {
  /** 12 ints: x0,y0..x5,y5 F16 */
  p: number[]
  /** wheel angleF16 front, rear */
  w: [number, number]
  /** riderPoseBlendF16 */
  r: number
  c: 0 | 1
}
/** Ghost effect: 'rainbow' cycles the ghost's colour (the stunt-minded neural bot). */
export type GhostFx = 'rainbow'
export type RosterEntry = { id: string; name: string; hue: number; isBot: boolean; connected: boolean; fx?: GhostFx }
/** All times are server ms. */
export type MapInfo = { mapSeq: number; level: number; track: number; trackName: string; league: number; startsAt: number; endsAt: number; resultsUntil: number }
export type StandingRow = { id: string; name: string; isBot: boolean; bestTimeCs: number | null; bestProgressF16: number; achievedAt: number; progressAt?: number; /** Battle Royale: knocked out, riding on unseen. */ out?: true }
export type Leader = { kind: 'time'; id: string; name: string; timeCs: number } | { kind: 'distance'; id: string; name: string; progressF16: number }
export type Standings = { leader: Leader | null; rows: StandingRow[] }
export type SplitStandings = { completers: StandingRow[]; speed: StandingRow[] }

/** Splits standings into completion order (progress desc, earliest reached) and speed order (fastest finish first). */
export function splitStandings(rows: readonly StandingRow[]): SplitStandings {
  const completers = [...rows].sort((a, b) => {
    if (a.out !== b.out) return a.out ? 1 : -1
    if (a.bestProgressF16 !== b.bestProgressF16) return b.bestProgressF16 - a.bestProgressF16
    const aAt = a.progressAt ?? a.achievedAt
    const bAt = b.progressAt ?? b.achievedAt
    if (a.bestProgressF16 > 0 && aAt !== bAt) return aAt - bAt
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  })
  const speed = rows
    .filter((r) => r.bestTimeCs !== null)
    .sort((a, b) => {
      if (a.bestTimeCs !== b.bestTimeCs) return a.bestTimeCs! - b.bestTimeCs!
      if (a.achievedAt !== b.achievedAt) return a.achievedAt - b.achievedAt
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    })
  return { completers, speed }
}
export type BotMode = 'classic' | 'neural'
/**
 * What happens past the finish: nothing, or Rainbow Road made of the pack's next tracks (every client
 * appends them itself), of chunks of archived tracks, or by the AI builder's model (both sent by the server).
 * 'career-runner' is a mode of its own, shown as Battle Royale: the whole career as one road, every flag a
 * checkpoint, and a knockout at every new track (career.ts). It keeps its old id so saved settings still work.
 */
export const AFTER_FINISH_MODES = ['vanilla', 'rainbow-next', 'rainbow-markov', 'career-runner', 'rainbow-ai'] as const
export type AfterFinishMode = (typeof AFTER_FINISH_MODES)[number]

export function isAfterFinishMode(x: unknown): x is AfterFinishMode {
  return (AFTER_FINISH_MODES as readonly unknown[]).includes(x)
}

/** Rainbow Road, whoever builds it. */
export function isRainbowMode(mode: AfterFinishMode | undefined): boolean {
  return mode !== undefined && mode.startsWith('rainbow-')
}

export function isCareerMode(mode: AfterFinishMode | undefined): boolean {
  return mode === 'career-runner'
}

/** Rainbow Road that the server builds and sends out in rainbowChunk messages. */
export function isServerRoadMode(mode: AfterFinishMode | undefined): boolean {
  return mode === 'rainbow-markov' || mode === 'rainbow-ai'
}

/** The afterFinish field as it goes in configs and messages: left out for vanilla (or anything unknown). */
export function afterFinishField(mode: unknown): { afterFinish?: AfterFinishMode } {
  return isAfterFinishMode(mode) && mode !== 'vanilla' ? { afterFinish: mode } : {}
}
/** Whether the bots chat, and in which language. */
export type BotTalk = 'off' | 'ru' | 'en'
export type ServerInfo = { serverId: string; name: string; timeLimitS: number; maxHumans: number; bots: number; botMode?: BotMode; afterFinish?: AfterFinishMode }
export type HostConfig = {
  serverName: string
  timeLimitS: number
  bots: number
  level: number
  track: number
  league: number
  botMode?: BotMode
  afterFinish?: AfterFinishMode
  /** Bots chat in this language (absent = off). */
  botTalk?: BotTalk
  /** Chatting bots may swear. */
  botSwear?: boolean
}
export type Beacon = {
  proto: 'gdmp'
  v: 1
  serverId: string
  name: string
  port: number
  humans: number
  bots: number
  botMode?: BotMode
  afterFinish?: AfterFinishMode
  maxHumans: number
  trackName: string
  level: number
  league: number
  timeLimitS: number
}
export type DiscoveredServer = Beacon & { address: string; firstSeenAt: number; lastSeenAt: number; isLocal: boolean }
export type PackPayload = { hash: string; b64: string }
export type ChatMessage = { id: string; name: string; hue: number; text: string; at: number }

// ---------------------------------------------------------------------------
// Stunts: detected by each client while riding, tallied by the server, announced in chat
// ---------------------------------------------------------------------------

export type StuntKind = 'flip' | 'wheelie' | 'stoppy' | 'air'

/** A completed stunt, reported by the rider that performed it. */
export type StuntReport = {
  kind: StuntKind
  /** Flips: whole turns landed. Others: duration in ms. */
  count: number
  /** Flip airtime in ms; 0 for the others. */
  airMs: number
}

/** Server tally of one player's stunt points on the current map. */
export type StuntRow = { id: string; name: string; isBot: boolean; points: number }

/** A broadcast stunt award. `text` is the chat announcement. */
export type StuntEvent = {
  id: string
  playerId: string
  name: string
  kind: StuntKind
  points: number
  /** Whole turns (flip) or duration in ms (the others). */
  count: number
  airMs: number
  at: number
  text: string
}

/** The map's most-stunt-points winner, shown with the results. */
export type StuntWinner = { id: string; name: string; points: number } | null

/** Points for a stunt at its minimum qualifying value, before bonuses. */
export const STUNT_BASE_POINTS: Record<StuntKind, number> = {
  flip: 40,
  wheelie: 10,
  stoppy: 15,
  air: 10,
}

/** Minimum value for a stunt to count. Flip: whole turns; the others: ms. */
export const STUNT_MIN: Record<StuntKind, number> = {
  flip: 1,
  wheelie: 400,
  stoppy: 300,
  air: 1000,
}

/** Bonus points per full extra second past the minimum. */
export const STUNT_PER_SECOND_POINTS: Record<StuntKind, number> = {
  flip: 0,
  wheelie: 2,
  stoppy: 3,
  air: 1,
}

/** Bonus points per flip beyond the first. */
export const STUNT_FLIP_EXTRA = 20

export function isStuntKind(x: unknown): x is StuntKind {
  return x === 'flip' || x === 'wheelie' || x === 'stoppy' || x === 'air'
}

/** `1.2s` (whole seconds without decimals). */
export function formatStuntMs(ms: number): string {
  const s = Math.max(0, ms) / 1000
  return Number.isInteger(s) ? `${s}s` : `${s.toFixed(1)}s`
}

/** "full", "double", "triple", "quad", "5"... */
export function flipWord(count: number): string {
  const n = Math.max(1, Math.trunc(count))
  if (n === 1) return 'full'
  if (n === 2) return 'double'
  if (n === 3) return 'triple'
  if (n === 4) return 'quad'
  return String(n)
}

/** Stunt points for a report, including duration and flip-count bonuses. */
export function stuntPoints(kind: StuntKind, count: number): number {
  if (kind === 'flip') return STUNT_BASE_POINTS.flip + (Math.max(1, Math.trunc(count)) - 1) * STUNT_FLIP_EXTRA
  return STUNT_BASE_POINTS[kind] + Math.floor(Math.max(0, Math.trunc(count) - STUNT_MIN[kind]) / 1000) * STUNT_PER_SECOND_POINTS[kind]
}

/** English chat announcement for a stunt. */
export function stuntText(name: string, kind: StuntKind, count: number, points: number): string {
  const pts = `+${points} pts`
  switch (kind) {
    case 'flip':
      return `${name} landed a ${flipWord(count)} flip! ${pts}`
    case 'wheelie':
      return `${name} pulled a wheelie for ${formatStuntMs(count)}! ${pts}`
    case 'stoppy':
      return `${name} held a stoppy for ${formatStuntMs(count)}! ${pts}`
    case 'air':
      return `${name} flew for ${formatStuntMs(count)}! ${pts}`
  }
}

/** A stunt that starts within this many ms of the rider's previous stunt ending continues its combo. */
export const STUNT_COMBO_GAP_MS = 2000

/** Chat author for the per-minute best combo announcement. */
export const STUNT_OF_MINUTE_AUTHOR = 'Stunt of the Minute'

/**
 * One stunt kind's running total within a combo: turns (flip) or ms (the others), summed over
 * `times` separate pieces.
 */
export type StuntComboPart = { kind: StuntKind; count: number; times: number }

function comboPartText(p: StuntComboPart): string {
  if (p.kind === 'flip') return p.times === 1 ? `${flipWord(p.count)} flip` : `${p.times} flips (${p.count} turns)`
  return `${p.kind} ${formatStuntMs(p.count)}`
}

/** A combo's stunts, each kind's total in the order first landed: "wheelie 3.1s + air 6.4s + double flip, 85 pts". */
export function stuntComboText(parts: StuntComboPart[], points: number): string {
  return `${parts.map(comboPartText).join(' + ')}, ${points} pts`
}

export type C2S =
  | { t: 'hello'; v: number; name: string; clientId: string; hostToken?: string }
  | { t: 'ping'; id: number; clientSentAt: number }
  /** persp: the rider's perspective setting, which the physics depends on (1 = on). */
  | { t: 'runStart'; runId: number; persp?: 0 | 1 }
  /** in: input bits (GamePhysics.getInputBits, one hex digit per physics step) since the last message of this run. */
  | { t: 'state'; runId: number; runCs: number; progressF16: number; s: GhostSnap; in?: string }
  | { t: 'crash'; runId: number; progressF16: number; in?: string }
  | { t: 'finish'; runId: number; timeCs: number; in?: string }
  /** Career Runner: reached the flag that ends segment `seg`, `timeCs` after the one that starts it. */
  | { t: 'segment'; runId: number; seg: number; timeCs: number }
  | { t: 'stunt'; runId: number; s: StuntReport }
  | { t: 'spectate'; on: boolean }
  | { t: 'chat'; text: string }
  | { t: 'admin'; op: 'stop' }
  | { t: 'bye' }

export type GhostFrame = { id: string; runId: number; at: number; s: GhostSnap }
export type ClosedReason = 'stopped' | 'idle' | 'error'
export type ErrorCode = 'version' | 'full' | 'badHello' | 'rejected'

export type Welcome = {
  t: 'welcome'
  v: number
  playerId: string
  isHost: boolean
  server: ServerInfo
  pack: PackPayload
  roster: RosterEntry[]
  map: MapInfo
  standings: Standings
  /** Stunt points this map, per player (sorted, most first). */
  stunts?: StuntRow[]
  chat?: ChatMessage[]
  /** Career Runner: the fastest rider of each segment ridden so far on this map. */
  segments?: SegmentBest[]
  /** Career Runner: the segment this player had reached (they were here before and came back). */
  careerSeg?: number
  serverNow: number
}
export type ResultsMsg = {
  t: 'results'
  mapSeq: number
  winner: Leader | null
  rows: StandingRow[]
  nextAt: number
  /** Most stunt points on this map (null when nobody scored). */
  stuntWinner: StuntWinner
  /** Career Runner: the fastest rider of each segment. */
  segments?: SegmentBest[]
}

export type S2C =
  | Welcome
  | { t: 'pong'; id: number; clientSentAt: number; serverNow: number }
  | { t: 'roster'; roster: RosterEntry[] }
  | { t: 'map'; map: MapInfo }
  | { t: 'ghosts'; serverNow: number; g: GhostFrame[] }
  | { t: 'standings'; standings: Standings }
  | { t: 'stunt'; stunt: StuntEvent }
  | { t: 'stunts'; stunts: StuntRow[] }
  /** Career Runner: the fastest rider of each segment so far, in road order. */
  | { t: 'segments'; mapSeq: number; best: SegmentBest[] }
  | ResultsMsg
  | { t: 'chat'; msg: ChatMessage }
  /**
   * Rainbow Road built by the server (AI or Markov-style builder): segments added on map `mapSeq`, in track-file
   * units, starting at AI segment index `from` (late joiners get everything so far with from = 0),
   * with each segment's difficulty `d` (0..100) as judged by the bots.
   */
  | { t: 'rainbowChunk'; mapSeq: number; from: number; deltas: RainbowDelta[]; d: number[] }
  | { t: 'closed'; reason: ClosedReason }
  | { t: 'error'; code: ErrorCode; message: string }

export type HostingInfo = { serverId: string; port: number; hostToken: string; name: string }

/** Browser → local agent (/gdmp/agent). */
export type B2A = { t: 'discover'; on: boolean } | { t: 'host'; config: HostConfig; pack: PackPayload } | { t: 'stopHost' }

/** Local agent → browser. */
export type A2B =
  | { t: 'agent'; v: number; hosting: HostingInfo | null; ane?: boolean; trackAi?: boolean }
  | { t: 'servers'; list: DiscoveredServer[] }
  | { t: 'hosted'; serverId: string; port: number; hostToken: string }
  | { t: 'hostError'; message: string }

// ---------------------------------------------------------------------------
// Pure helpers shared by both sides
// ---------------------------------------------------------------------------

/** Strips control characters, trims, cuts to `max` characters; falls back when empty. */
export function sanitizeName(raw: unknown, max: number, fallback: string): string {
  if (typeof raw !== 'string') {
    return fallback
  }
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '').trim()
  const cut = Array.from(cleaned).slice(0, max).join('').trim()
  return cut.length > 0 ? cut : fallback
}

const graphemeSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

/**
 * Sanitizes a Unicode chat message: replaces lone surrogates, normalizes line breaks/tabs to spaces,
 * strips remaining control characters, and truncates safely by grapheme cluster without splitting emoji.
 */
export function sanitizeChatText(raw: unknown, max = CHAT_MESSAGE_MAX): string | null {
  if (typeof raw !== 'string') return null
  const wellFormed = raw.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD')
  const cleaned = wellFormed
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .trim()
  if (cleaned.length === 0) return null
  let out = ''
  if (graphemeSegmenter !== null) {
    let count = 0
    for (const seg of graphemeSegmenter.segment(cleaned)) {
      if (count >= max || out.length + seg.segment.length > max * 12) break
      out += seg.segment
      count++
    }
  } else {
    out = Array.from(cleaned).slice(0, max).join('')
  }
  out = out.trim()
  return out.length > 0 ? out : null
}

/** Career order (multi.md §0): next track in the level, then next level's first, wrapping Pro → Easy. */
export function nextTrack(level: number, track: number, trackCounts: readonly number[]): { level: number; track: number } {
  const count = trackCounts[level] ?? 0
  if (track + 1 < count) {
    return { level, track: track + 1 }
  }
  return { level: (level + 1) % 3, track: 0 }
}

export function timeLimitIndexOf(timeLimitS: number): number {
  const i = (TIME_LIMIT_OPTIONS_S as readonly number[]).indexOf(timeLimitS)
  return i === -1 ? DEFAULT_TIME_LIMIT_INDEX : i
}

/** Validates and clamps a host configuration against the active pack's track counts. */
export function clampHostConfig(raw: unknown, trackCounts: readonly number[], fallbackName = 'LAN game'): HostConfig {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const level = isInt(o.level, 0, 2) ? (o.level as number) : 0
  const count = Math.max(1, trackCounts[level] ?? 1)
  const track = isInt(o.track, 0, count - 1) ? (o.track as number) : 0
  const timeLimitS = (TIME_LIMIT_OPTIONS_S as readonly number[]).includes(o.timeLimitS as number)
    ? (o.timeLimitS as number)
    : TIME_LIMIT_OPTIONS_S[DEFAULT_TIME_LIMIT_INDEX]
  return {
    serverName: sanitizeName(o.serverName, SERVER_NAME_MAX, fallbackName),
    timeLimitS,
    bots: isInt(o.bots, 0, MAX_BOTS) ? (o.bots as number) : 0,
    level,
    track,
    league: isInt(o.league, 0, 3) ? (o.league as number) : 0,
    ...(o.botMode === 'neural' ? { botMode: 'neural' as const } : {}),
    ...afterFinishField(o.afterFinish),
    ...(o.botTalk === 'ru' || o.botTalk === 'en' ? { botTalk: o.botTalk } : {}),
    ...(o.botSwear === true ? { botSwear: true } : {}),
  }
}

// ---------------------------------------------------------------------------
// Validators: both sides run every inbound frame through these.
// ---------------------------------------------------------------------------

const INT32_MIN = -2147483648
const INT32_MAX = 2147483647
const ID_MAX = 64
const MAX_C2S_BYTES = 65536
const MAX_S2C_BYTES = 4 * 1024 * 1024
const MAX_ROSTER = MAX_HUMANS + MAX_BOTS + 16

type Obj = Record<string, unknown>

function isObj(x: unknown): x is Obj {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

function isInt(x: unknown, min = INT32_MIN, max = INT32_MAX): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max
}

function isNum(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x)
}

function isStr(x: unknown, max: number): x is string {
  return typeof x === 'string' && x.length <= max
}

function isBool(x: unknown): x is boolean {
  return typeof x === 'boolean'
}

function isId(x: unknown): x is string {
  return typeof x === 'string' && x.length > 0 && x.length <= ID_MAX && /^[A-Za-z0-9_-]+$/.test(x)
}

function parseJson(raw: string, max: number): Obj | null {
  if (typeof raw !== 'string' || raw.length > max) {
    return null
  }
  try {
    const v: unknown = JSON.parse(raw)
    return isObj(v) && typeof v.t === 'string' ? v : null
  } catch {
    return null
  }
}

export function parseGhostSnap(x: unknown): GhostSnap | null {
  if (!isObj(x) || !Array.isArray(x.p) || x.p.length !== 12 || !Array.isArray(x.w) || x.w.length !== 2) {
    return null
  }
  for (const v of x.p) {
    if (!isInt(v)) return null
  }
  if (!isInt(x.w[0]) || !isInt(x.w[1]) || !isInt(x.r, 0, 65536) || (x.c !== 0 && x.c !== 1)) {
    return null
  }
  return { p: (x.p as number[]).slice(), w: [x.w[0], x.w[1]], r: x.r, c: x.c }
}

const TIME_CS_MAX = 100 * 60 * 60 * 24
const RUN_ID_MAX = 1e9
/** Flip turns per stunt report (sanity bound). */
const STUNT_TURNS_MAX = 10
const STUNT_MS_MAX = 1000 * 60 * 10

export function parseStuntReport(x: unknown): StuntReport | null {
  if (!isObj(x) || !isStuntKind(x.kind) || !isInt(x.count, 0, x.kind === 'flip' ? STUNT_TURNS_MAX : STUNT_MS_MAX) || !isInt(x.airMs, 0, STUNT_MS_MAX)) {
    return null
  }
  return { kind: x.kind, count: x.count, airMs: x.airMs }
}

/** Input chunks: hex digits, bounded so a frame stays well inside MAX_C2S_BYTES. */
export const MAX_INPUT_CHUNK = 4096
function isInputs(x: unknown): x is string | undefined {
  return x === undefined || (typeof x === 'string' && x.length <= MAX_INPUT_CHUNK && /^[0-9a-f]*$/.test(x))
}
function inputsField(x: string | undefined): { in?: string } {
  return x === undefined ? {} : { in: x }
}

export function parseC2S(raw: string): C2S | null {
  const o = parseJson(raw, MAX_C2S_BYTES)
  if (o === null) return null
  switch (o.t) {
    case 'hello':
      if (!isInt(o.v, 0, 1e6) || typeof o.name !== 'string' || !isId(o.clientId)) return null
      if (o.hostToken !== undefined && !isId(o.hostToken)) return null
      return {
        t: 'hello',
        v: o.v,
        name: sanitizeName(o.name.slice(0, 256), PLAYER_NAME_MAX, 'Rider'),
        clientId: o.clientId,
        ...(o.hostToken !== undefined ? { hostToken: o.hostToken as string } : {}),
      }
    case 'ping':
      if (!isInt(o.id, 0, 1e9) || !isNum(o.clientSentAt)) return null
      return { t: 'ping', id: o.id, clientSentAt: o.clientSentAt }
    case 'runStart':
      if (!isInt(o.runId, 0, RUN_ID_MAX)) return null
      if (o.persp !== undefined && o.persp !== 0 && o.persp !== 1) return null
      return { t: 'runStart', runId: o.runId, ...(o.persp !== undefined ? { persp: o.persp } : {}) }
    case 'state': {
      if (!isInt(o.runId, 0, RUN_ID_MAX) || !isInt(o.runCs, -1000, TIME_CS_MAX) || !isInt(o.progressF16, 0, MAX_PROGRESS_F16) || !isInputs(o.in)) return null
      const s = parseGhostSnap(o.s)
      if (s === null) return null
      return { t: 'state', runId: o.runId, runCs: o.runCs, progressF16: o.progressF16, s, ...inputsField(o.in) }
    }
    case 'crash':
      if (!isInt(o.runId, 0, RUN_ID_MAX) || !isInt(o.progressF16, 0, MAX_PROGRESS_F16) || !isInputs(o.in)) return null
      return { t: 'crash', runId: o.runId, progressF16: o.progressF16, ...inputsField(o.in) }
    case 'finish':
      if (!isInt(o.runId, 0, RUN_ID_MAX) || !isInt(o.timeCs, 0, TIME_CS_MAX) || !isInputs(o.in)) return null
      return { t: 'finish', runId: o.runId, timeCs: o.timeCs, ...inputsField(o.in) }
    case 'segment':
      if (!isInt(o.runId, 0, RUN_ID_MAX) || !isInt(o.seg, 0, CAREER_MAX_SEGMENTS - 1) || !isInt(o.timeCs, 0, TIME_CS_MAX)) return null
      return { t: 'segment', runId: o.runId, seg: o.seg, timeCs: o.timeCs }
    case 'stunt': {
      if (!isInt(o.runId, 0, RUN_ID_MAX)) return null
      const s = parseStuntReport(o.s)
      if (s === null) return null
      return { t: 'stunt', runId: o.runId, s }
    }
    case 'spectate':
      return isBool(o.on) ? { t: 'spectate', on: o.on } : null
    case 'chat': {
      if (!isStr(o.text, CHAT_MESSAGE_MAX * 12)) return null
      const text = sanitizeChatText(o.text)
      return text === null ? null : { t: 'chat', text }
    }
    case 'admin':
      return o.op === 'stop' ? { t: 'admin', op: 'stop' } : null
    case 'bye':
      return { t: 'bye' }
    default:
      return null
  }
}

function parseRosterEntry(x: unknown): RosterEntry | null {
  if (!isObj(x) || !isId(x.id) || !isStr(x.name, 64) || !isInt(x.hue, 0, 359) || !isBool(x.isBot) || !isBool(x.connected)) return null
  const entry: RosterEntry = { id: x.id, name: sanitizeName(x.name, PLAYER_NAME_MAX + 8, 'Rider'), hue: x.hue, isBot: x.isBot, connected: x.connected }
  if (x.fx === 'rainbow') entry.fx = 'rainbow'
  return entry
}

function parseList<T>(x: unknown, max: number, item: (v: unknown) => T | null): T[] | null {
  if (!Array.isArray(x) || x.length > max) return null
  const out: T[] = []
  for (const v of x) {
    const parsed = item(v)
    if (parsed === null) return null
    out.push(parsed)
  }
  return out
}

export function parseMapInfo(x: unknown): MapInfo | null {
  if (
    !isObj(x) ||
    !isInt(x.mapSeq, 0, 1e9) ||
    !isInt(x.level, 0, 2) ||
    !isInt(x.track, 0, 10000) ||
    !isStr(x.trackName, 64) ||
    !isInt(x.league, 0, 3) ||
    !isNum(x.startsAt) ||
    !isNum(x.endsAt) ||
    !isNum(x.resultsUntil)
  ) {
    return null
  }
  return {
    mapSeq: x.mapSeq,
    level: x.level,
    track: x.track,
    trackName: sanitizeName(x.trackName, 40, '---'),
    league: x.league,
    startsAt: x.startsAt,
    endsAt: x.endsAt,
    resultsUntil: x.resultsUntil,
  }
}

function parseStandingRow(x: unknown): StandingRow | null {
  if (!isObj(x) || !isId(x.id) || !isStr(x.name, 64) || !isBool(x.isBot) || !isInt(x.bestProgressF16, 0, MAX_PROGRESS_F16) || !isNum(x.achievedAt)) return null
  if (x.bestTimeCs !== null && !isInt(x.bestTimeCs, 0, TIME_CS_MAX)) return null
  if (x.progressAt !== undefined && !isNum(x.progressAt)) return null
  if (x.out !== undefined && x.out !== true) return null
  return {
    id: x.id,
    name: sanitizeName(x.name, PLAYER_NAME_MAX + 8, 'Rider'),
    isBot: x.isBot,
    bestTimeCs: x.bestTimeCs as number | null,
    bestProgressF16: x.bestProgressF16,
    achievedAt: x.achievedAt,
    ...(x.progressAt !== undefined ? { progressAt: x.progressAt } : {}),
    ...(x.out === true ? { out: true as const } : {}),
  }
}

function parseLeader(x: unknown): Leader | null | undefined {
  if (x === null) return null
  if (!isObj(x) || !isId(x.id) || !isStr(x.name, 64)) return undefined
  const name = sanitizeName(x.name, PLAYER_NAME_MAX + 8, 'Rider')
  if (x.kind === 'time' && isInt(x.timeCs, 0, TIME_CS_MAX)) return { kind: 'time', id: x.id, name, timeCs: x.timeCs }
  if (x.kind === 'distance' && isInt(x.progressF16, 0, MAX_PROGRESS_F16)) return { kind: 'distance', id: x.id, name, progressF16: x.progressF16 }
  return undefined
}

function parseStandings(x: unknown): Standings | null {
  if (!isObj(x)) return null
  const leader = parseLeader(x.leader)
  const rows = parseList(x.rows, MAX_ROSTER, parseStandingRow)
  if (leader === undefined || rows === null) return null
  return { leader, rows }
}

function parseServerInfo(x: unknown): ServerInfo | null {
  if (!isObj(x) || !isId(x.serverId) || !isStr(x.name, 64) || !isInt(x.timeLimitS, 1, 3600) || !isInt(x.maxHumans, 1, 64) || !isInt(x.bots, 0, MAX_BOTS)) return null
  if (x.botMode !== undefined && x.botMode !== 'classic' && x.botMode !== 'neural') return null
  if (x.afterFinish !== undefined && !isAfterFinishMode(x.afterFinish)) return null
  return {
    serverId: x.serverId,
    name: sanitizeName(x.name, SERVER_NAME_MAX, 'LAN game'),
    timeLimitS: x.timeLimitS,
    maxHumans: x.maxHumans,
    bots: x.bots,
    ...(x.botMode === 'neural' ? { botMode: 'neural' as const } : {}),
    ...afterFinishField(x.afterFinish),
  }
}

function parsePack(x: unknown): PackPayload | null {
  const maxB64 = Math.ceil(MAX_PACK_BYTES / 3) * 4
  if (!isObj(x) || !isStr(x.hash, 16) || !/^[0-9a-f]{1,8}$/.test(x.hash) || !isStr(x.b64, maxB64) || !/^[A-Za-z0-9+/]*={0,2}$/.test(x.b64)) return null
  return { hash: x.hash, b64: x.b64 }
}

function parseGhostFrame(x: unknown): GhostFrame | null {
  if (!isObj(x) || !isId(x.id) || !isInt(x.runId, 0, RUN_ID_MAX) || !isNum(x.at)) return null
  const s = parseGhostSnap(x.s)
  return s === null ? null : { id: x.id, runId: x.runId, at: x.at, s }
}

function parseChatMessage(x: unknown): ChatMessage | null {
  if (!isObj(x) || !isId(x.id) || !isStr(x.name, 64) || !isInt(x.hue, 0, 359) || !isStr(x.text, CHAT_MESSAGE_MAX * 12) || !isNum(x.at)) return null
  const text = sanitizeChatText(x.text)
  if (text === null) return null
  return { id: x.id, name: sanitizeName(x.name, PLAYER_NAME_MAX + 8, 'Rider'), hue: x.hue, text, at: x.at }
}

function parseStuntRow(x: unknown): StuntRow | null {
  if (!isObj(x) || !isId(x.id) || !isStr(x.name, 64) || !isBool(x.isBot) || !isInt(x.points, 0, 1e7)) return null
  return { id: x.id, name: sanitizeName(x.name, PLAYER_NAME_MAX + 8, 'Rider'), isBot: x.isBot, points: x.points }
}

function parseSegmentBest(x: unknown): SegmentBest | null {
  if (!isObj(x) || !isInt(x.seg, 0, CAREER_MAX_SEGMENTS - 1) || !isId(x.id) || !isStr(x.name, 64) || !isInt(x.timeCs, 0, TIME_CS_MAX)) return null
  return { seg: x.seg, id: x.id, name: sanitizeName(x.name, PLAYER_NAME_MAX + 8, 'Rider'), timeCs: x.timeCs }
}

function parseStuntEvent(x: unknown): StuntEvent | null {
  if (
    !isObj(x) ||
    !isId(x.id) ||
    !isId(x.playerId) ||
    !isStr(x.name, 64) ||
    !isStuntKind(x.kind) ||
    !isInt(x.points, 1, 1e7) ||
    !isInt(x.count, 0, x.kind === 'flip' ? STUNT_TURNS_MAX : STUNT_MS_MAX) ||
    !isInt(x.airMs, 0, STUNT_MS_MAX) ||
    !isNum(x.at) ||
    !isStr(x.text, CHAT_MESSAGE_MAX * 12)
  ) {
    return null
  }
  const text = sanitizeChatText(x.text)
  if (text === null) return null
  return {
    id: x.id,
    playerId: x.playerId,
    name: sanitizeName(x.name, PLAYER_NAME_MAX + 8, 'Rider'),
    kind: x.kind,
    points: x.points,
    count: x.count,
    airMs: x.airMs,
    at: x.at,
    text,
  }
}

function parseStuntWinner(x: unknown): StuntWinner | null | undefined {
  if (x === null) return null
  if (!isObj(x) || !isId(x.id) || !isStr(x.name, 64) || !isInt(x.points, 1, 1e7)) return undefined
  return { id: x.id, name: sanitizeName(x.name, PLAYER_NAME_MAX + 8, 'Rider'), points: x.points }
}

export function parseS2C(raw: string): S2C | null {
  const o = parseJson(raw, MAX_S2C_BYTES)
  if (o === null) return null
  switch (o.t) {
    case 'welcome': {
      const server = parseServerInfo(o.server)
      const pack = parsePack(o.pack)
      const roster = parseList(o.roster, MAX_ROSTER, parseRosterEntry)
      const map = parseMapInfo(o.map)
      const standings = parseStandings(o.standings)
      const stunts = o.stunts === undefined ? undefined : parseList(o.stunts, MAX_ROSTER, parseStuntRow)
      const chat = o.chat === undefined ? undefined : parseList(o.chat, CHAT_HISTORY_LIMIT, parseChatMessage)
      const segments = o.segments === undefined ? undefined : parseList(o.segments, CAREER_MAX_SEGMENTS, parseSegmentBest)
      if (o.careerSeg !== undefined && !isInt(o.careerSeg, 0, CAREER_MAX_SEGMENTS)) return null
      if (
        !isInt(o.v, 0, 1e6) ||
        !isId(o.playerId) ||
        !isBool(o.isHost) ||
        !isNum(o.serverNow) ||
        server === null ||
        pack === null ||
        roster === null ||
        map === null ||
        standings === null ||
        stunts === null ||
        chat === null ||
        segments === null
      ) {
        return null
      }
      return {
        t: 'welcome',
        v: o.v,
        playerId: o.playerId,
        isHost: o.isHost,
        server,
        pack,
        roster,
        map,
        standings,
        ...(stunts !== undefined ? { stunts } : {}),
        ...(chat !== undefined ? { chat } : {}),
        ...(segments !== undefined ? { segments } : {}),
        ...(o.careerSeg !== undefined ? { careerSeg: o.careerSeg } : {}),
        serverNow: o.serverNow,
      }
    }
    case 'pong':
      if (!isInt(o.id, 0, 1e9) || !isNum(o.clientSentAt) || !isNum(o.serverNow)) return null
      return { t: 'pong', id: o.id, clientSentAt: o.clientSentAt, serverNow: o.serverNow }
    case 'roster': {
      const roster = parseList(o.roster, MAX_ROSTER, parseRosterEntry)
      return roster === null ? null : { t: 'roster', roster }
    }
    case 'map': {
      const map = parseMapInfo(o.map)
      return map === null ? null : { t: 'map', map }
    }
    case 'ghosts': {
      const g = parseList(o.g, MAX_ROSTER, parseGhostFrame)
      return g === null || !isNum(o.serverNow) ? null : { t: 'ghosts', serverNow: o.serverNow, g }
    }
    case 'standings': {
      const standings = parseStandings(o.standings)
      return standings === null ? null : { t: 'standings', standings }
    }
    case 'stunt': {
      const stunt = parseStuntEvent(o.stunt)
      return stunt === null ? null : { t: 'stunt', stunt }
    }
    case 'stunts': {
      const stunts = parseList(o.stunts, MAX_ROSTER, parseStuntRow)
      return stunts === null ? null : { t: 'stunts', stunts }
    }
    case 'segments': {
      const best = parseList(o.best, CAREER_MAX_SEGMENTS, parseSegmentBest)
      return best === null || !isInt(o.mapSeq, 0, 1e9) ? null : { t: 'segments', mapSeq: o.mapSeq, best }
    }
    case 'results': {
      const winner = parseLeader(o.winner)
      const rows = parseList(o.rows, MAX_ROSTER, parseStandingRow)
      const stuntWinner = parseStuntWinner(o.stuntWinner)
      const segments = o.segments === undefined ? undefined : parseList(o.segments, CAREER_MAX_SEGMENTS, parseSegmentBest)
      if (segments === null || winner === undefined || rows === null || stuntWinner === undefined || !isInt(o.mapSeq, 0, 1e9) || !isNum(o.nextAt)) return null
      return { t: 'results', mapSeq: o.mapSeq, winner, rows, nextAt: o.nextAt, stuntWinner, ...(segments !== undefined ? { segments } : {}) }
    }
    case 'chat': {
      const msg = parseChatMessage(o.msg)
      return msg === null ? null : { t: 'chat', msg }
    }
    case 'rainbowChunk': {
      if (!isInt(o.mapSeq, 0, 1e9) || !isInt(o.from, 0, 1e7) || !Array.isArray(o.deltas)) return null
      // Late joiners get the whole log in one message: allow up to the longest road the server builds.
      if (o.deltas.length === 0 || o.deltas.length > RAINBOW_AI_MAX_FILE_X) return null
      if (!o.deltas.every(isRainbowDelta)) return null
      if (!Array.isArray(o.d) || o.d.length !== o.deltas.length || !o.d.every((v) => isInt(v, 0, 100))) return null
      return { t: 'rainbowChunk', mapSeq: o.mapSeq, from: o.from, deltas: o.deltas.map(([dx, dy]) => [dx, dy]), d: (o.d as number[]).slice() }
    }
    case 'closed':
      return o.reason === 'stopped' || o.reason === 'idle' || o.reason === 'error' ? { t: 'closed', reason: o.reason } : null
    case 'error':
      if ((o.code !== 'version' && o.code !== 'full' && o.code !== 'badHello' && o.code !== 'rejected') || !isStr(o.message, 200)) return null
      return { t: 'error', code: o.code, message: o.message }
    default:
      return null
  }
}

export function parseBeacon(x: unknown): Beacon | null {
  if (
    !isObj(x) ||
    x.proto !== 'gdmp' ||
    x.v !== PROTOCOL_VERSION ||
    !isId(x.serverId) ||
    !isStr(x.name, 64) ||
    !isInt(x.port, 1, 65535) ||
    !isInt(x.humans, 0, 64) ||
    !isInt(x.bots, 0, MAX_BOTS) ||
    !isInt(x.maxHumans, 1, 64) ||
    !isStr(x.trackName, 64) ||
    !isInt(x.level, 0, 2) ||
    !isInt(x.league, 0, 3) ||
    !isInt(x.timeLimitS, 1, 3600) ||
    (x.botMode !== undefined && x.botMode !== 'classic' && x.botMode !== 'neural') ||
    (x.afterFinish !== undefined && !isAfterFinishMode(x.afterFinish))
  ) {
    return null
  }
  return {
    proto: 'gdmp',
    v: 1,
    serverId: x.serverId,
    name: sanitizeName(x.name, SERVER_NAME_MAX, 'LAN game'),
    port: x.port,
    humans: x.humans,
    bots: x.bots,
    ...(x.botMode === 'neural' ? { botMode: 'neural' as const } : {}),
    ...afterFinishField(x.afterFinish),
    maxHumans: x.maxHumans,
    trackName: sanitizeName(x.trackName, 40, '---'),
    level: x.level,
    league: x.league,
    timeLimitS: x.timeLimitS,
  }
}

function parseDiscovered(x: unknown): DiscoveredServer | null {
  const b = parseBeacon(x)
  if (b === null || !isObj(x) || !isStr(x.address, 64) || !isNum(x.firstSeenAt) || !isNum(x.lastSeenAt) || !isBool(x.isLocal)) return null
  return { ...b, address: x.address, firstSeenAt: x.firstSeenAt, lastSeenAt: x.lastSeenAt, isLocal: x.isLocal }
}

export function parseB2A(raw: string): B2A | null {
  const o = parseJson(raw, Math.ceil(MAX_PACK_BYTES / 3) * 4 + 4096)
  if (o === null) return null
  switch (o.t) {
    case 'discover':
      return isBool(o.on) ? { t: 'discover', on: o.on } : null
    case 'host': {
      const pack = parsePack(o.pack)
      if (pack === null || !isObj(o.config)) return null
      // Clamped again by the agent once the pack's track counts are known.
      return { t: 'host', config: o.config as unknown as HostConfig, pack }
    }
    case 'stopHost':
      return { t: 'stopHost' }
    default:
      return null
  }
}

export function parseA2B(raw: string): A2B | null {
  const o = parseJson(raw, 1024 * 1024)
  if (o === null) return null
  switch (o.t) {
    case 'agent': {
      if (!isInt(o.v, 0, 1e6)) return null
      if (o.ane !== undefined && !isBool(o.ane)) return null
      if (o.trackAi !== undefined && !isBool(o.trackAi)) return null
      const aneField = { ...(o.ane !== undefined ? { ane: o.ane } : {}), ...(o.trackAi !== undefined ? { trackAi: o.trackAi } : {}) }
      if (o.hosting === null) return { t: 'agent', v: o.v, hosting: null, ...aneField }
      const h = o.hosting
      if (!isObj(h) || !isId(h.serverId) || !isInt(h.port, 1, 65535) || !isId(h.hostToken) || !isStr(h.name, 64)) return null
      return { t: 'agent', v: o.v, hosting: { serverId: h.serverId, port: h.port, hostToken: h.hostToken, name: h.name }, ...aneField }
    }
    case 'servers': {
      const list = parseList(o.list, 256, parseDiscovered)
      return list === null ? null : { t: 'servers', list }
    }
    case 'hosted':
      if (!isId(o.serverId) || !isInt(o.port, 1, 65535) || !isId(o.hostToken)) return null
      return { t: 'hosted', serverId: o.serverId, port: o.port, hostToken: o.hostToken }
    case 'hostError':
      return isStr(o.message, 500) ? { t: 'hostError', message: o.message } : null
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Base64 helpers (btoa/atob exist in browsers and Node 16+)
// ---------------------------------------------------------------------------

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; ++i) {
    out[i] = bin.charCodeAt(i)
  }
  return out
}
