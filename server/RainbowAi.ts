// Rainbow Road built by the server: keeps a road builder (the host's track builder model, or the
// Markov-style builder, which cuts chunks out of real tracks: bots/MarkovBuilder.ts) making road ahead
// of the frontmost rider, applies each chunk to the server's own level (which the bots ride), and
// hands it out to broadcast. Clients append the same chunks in the same order (see src/mp/rainbowAi.ts).
//
// Every chunk is ridden first by a panel of bots of different skill (server/bots/RoadJudge.ts): a
// chunk the strongest bot can't get through is never served, and among the ones it can, the server
// takes one near the difficulty it is aiming for. The difficulty goes out with the chunk and colors
// the road green (easy) to red (hard): with weights trained on the bots' difficulty labels, it is the
// difficulty the builder was asked to make (and the panel confirmed within RAINBOW_AI_TOLERANCE); with older
// weights, the one the panel measured.
import type { LevelLoader } from '../src/LevelLoader.ts'
import type { MapInfo, S2C } from '../src/mp/protocol.ts'
import {
  isRainbowDelta,
  RAINBOW_AI_MAX_FILE_X,
  rainbowLevelDeltas,
  rainbowSeedDeltas,
  type RainbowDelta,
} from '../src/mp/rainbowAi.ts'
import type { RoadCritic } from './bots/RoadCritic.ts'
import { panelFun, type Judgement } from './bots/RoadJudge.ts'
import type { JudgeRequest } from './bots/RoadJudgePool.ts'
import { plannedSection, roadRange, roadTheme, sameness, type RoadTheme, type SectionRole } from './bots/RoadTaste.ts'
import type { RoadBuilder } from './bots/TrackBuilderClient.ts'

/** Segments per chunk: about 400 file units. Short chunks pass the bots far more often than long ones. */
export const RAINBOW_AI_CHUNK_SEGS = 32
/**
 * Road the model is seeded with, and that the bots ride into each candidate from. v1 makes far more
 * impassable spikes with long seeds (1/24 chunks passable at 63, 8/24 at 16; docs §8).
 */
export const RAINBOW_AI_SERVE_SEED = 16
/** Keep at least this much road (file units) ahead of the frontmost rider: judging takes seconds. */
export const RAINBOW_AI_MARGIN = 2400
/** Candidates generated and judged together (one per judge thread). */
export const RAINBOW_AI_CANDIDATES = 2
/**
 * With a critic (bots/RoadCritic.ts), drafts generated per round; the bots ride the RAINBOW_AI_CANDIDATES
 * it likes best. A draft costs about 15 ms, a ride by the panel a second or more.
 */
export const RAINBOW_AI_DRAFTS = 16
/** Rounds of candidates before giving up on a chunk and laying a flat bridge instead. */
export const RAINBOW_AI_ROUNDS = 4
/** Simulated seconds each panel rider gets on a candidate. */
export const RAINBOW_AI_JUDGE_SECS = 15
/** A passable candidate this close to the target difficulty is taken at once. */
export const RAINBOW_AI_TOLERANCE = 0.15
/**
 * Always-passable road for when no candidate passes: gentle rolling road (slopes of 1 in 5), as long
 * as a chunk, so the road keeps ahead of the riders even when several chunks in a row fail.
 */
export const RAINBOW_AI_BRIDGE: RainbowDelta[] = Array.from({ length: 20 }, (_, i) => [20, i % 8 < 2 || i % 8 >= 6 ? 4 : -4])
/**
 * Sampling temperature each chunk starts at: v1 at 0.75 gives more passable candidates than at 0.9
 * and lands nearer the target difficulty (served-mode eval, docs §8). The bots' verdicts then move it:
 * a round that was all too easy heats the next one up (more varied road), a round nobody could pass
 * cools it down. Without this a flat stretch seeds more flat road, which always passes, for good.
 */
export const RAINBOW_AI_TEMP = 0.75
const TEMP_STEP = 0.15
const TEMP_MIN = 0.5
const TEMP_MAX = 1.2
/** After a failed request, wait this long before asking again. */
const RETRY_MS = 2000

/**
 * Laid before a piece when the road's end is what stops the bots: usually the end of the raced track, which
 * they can't always clear from a short run-up; and before every breather. From here they, and the riders, start the piece afresh.
 */
export const RAINBOW_AI_LANDING: RainbowDelta[] = Array.from({ length: 4 }, () => [25, 0])
const landingStrip = (): RainbowDelta[] => RAINBOW_AI_LANDING.map(([dx, dy]) => [dx, dy])
/** Road (segments) the riders have just been over, that a new piece shouldn't repeat: about 2000 file units. */
export const RAINBOW_AI_MEMORY = 160
/** A piece this much like recent road (RoadTaste.sameness) gets one more round to find something fresher. */
const STALE_ROAD = 0.65

/** What the next piece should bring besides being passable and as hard as asked. */
export type RoadWish = { theme: RoadTheme; past: readonly RainbowDelta[]; role?: SectionRole }

/** Points for a piece on its own looks: the planned kind of section, and not what came before. */
function looks(piece: readonly RainbowDelta[], wish: RoadWish): { points: number; same: number } {
  const same = sameness(piece, wish.past)
  const theme = roadTheme(piece)
    // The peak of the road's story should be big, too.
  const size = wish.role === 'peak' ? 0.3 * Math.min(1, roadRange(piece) / 200) : 0
  return { points: (theme === wish.theme ? 0.3 : theme === 'flat' ? -0.3 : 0) + size - Math.max(0, same - 0.4), same }
}

/** How much a lively ride counts: most at the peak, not at all where the riders should catch their breath. */
const FUN_WEIGHT: Record<SectionRole, number> = { 'warm-up': 0.5, build: 0.5, peak: 1, breather: 0 }

export type RainbowAiDeps = {
  loader: LevelLoader
  client: Promise<RoadBuilder>
  /** What the log calls this road (default 'rainbow-ai'). */
  name?: string
  /**
   * Stop trying candidates when the road before them is what stops the bots, since none can pass then.
   * Off for the AI builder, whose reference numbers (docs/neural-track-builder.md §8.1) were taken without it.
   */
  quitIfLeadBlocks?: boolean
  /** Plan the road in sections of different kinds, and prefer fresh and lively pieces (bots/RoadTaste.ts). */
  sections?: boolean
  /** The bot panel (RoadJudgePool). Without it, chunks go out unjudged at difficulty 50. */
  judge?: (req: JudgeRequest) => Promise<Judgement>
  /** Guesses the bots' verdict, to pick which drafts they ride (see pickChunk). */
  critic?: RoadCritic
  broadcast: (msg: S2C) => void
  log: (line: string) => void
}

/** Track style the model is conditioned on: mean dx and mean |dy/dx| over the track's segments. */
export function trackStyle(deltas: readonly RainbowDelta[]): { meanDx: number; roughness: number } {
  if (deltas.length === 0) return { meanDx: 16, roughness: 0.55 }
  let sumDx = 0
  let sumSlope = 0
  for (const [dx, dy] of deltas) {
    sumDx += dx
    sumSlope += Math.abs(dy / dx)
  }
  return { meanDx: sumDx / deltas.length, roughness: sumSlope / deltas.length }
}

/**
 * The difficulty (0..1) to aim for with chunk `index` on a map of `level` (0 Easy, 1 Medium, 2 Pro):
 * the level sets the middle, and a slow wave makes stretches easier and harder in turn.
 */
export function targetDifficulty(level: number, index: number): number {
  return liftedDifficulty(level, 0.15 * Math.sin(index * 0.6))
}

/** The same for a planned section, which brings its own lift (RoadTaste.plannedSection). */
export function liftedDifficulty(level: number, lift: number): number {
  const base = [0.25, 0.4, 0.55][Math.max(0, Math.min(2, level))]
  return Math.max(0, Math.min(0.8, base + lift))
}

/** The strongest rider never got as far as the piece: the road before it is what stops the bots. */
function leadBlocked(v: Judgement): boolean {
  if (v.rides.length === 0) return false
  return !v.rides.reduce((a, b) => (b.skill > a.skill ? b : a)).entered
}

export type ChunkPick = {
  deltas: RainbowDelta[]
  /** The panel's difficulty (0..1); null when unjudged. */
  difficulty: number | null
  /** Candidates generated. */
  tried: number
  /** No candidate passed: this is the flat bridge. */
  bridge: boolean
}

/**
 * How the server picks each chunk: rounds of RAINBOW_AI_CANDIDATES candidates, judged together; the
 * first passable one within RAINBOW_AI_TOLERANCE of `target` wins, else the nearest passable one, else the flat
 * bridge. Without a judge the first candidate goes out unjudged. Null when `stale()` says the map
 * changed meanwhile. With `score` (and a judge), each round drafts RAINBOW_AI_DRAFTS pieces and the
 * bots ride only the best-scored ones. Shared with scripts/eval_track_builder.ts --served, so it measures the real thing.
 */
export async function pickChunk(opts: {
  /** A piece to follow `lead`. */
  gen: (attempt: number, temp: number, lead: RainbowDelta[]) => Promise<RainbowDelta[]>
  judge?: (req: JudgeRequest) => Promise<Judgement>
  /** Higher = more promising for `target` (RoadCritic.score). */
  score?: (piece: RainbowDelta[], lead: RainbowDelta[]) => number
  lead: RainbowDelta[]
  league: number
  target: number
  stale?: () => boolean
  /** Lay the bridge at once when the strongest rider can't even get to the piece (see RainbowAiDeps). */
  quitIfLeadBlocks?: boolean
  /** When the strongest rider can't even get to the piece, start afresh from RAINBOW_AI_LANDING; so do breathers. */
  landing?: boolean
  /** Choose by looks and by how lively the bots' rides were too, not only by difficulty. */
  wish?: RoadWish
}): Promise<ChunkPick | null> {
  const stale = opts.stale ?? (() => false)
  const { wish } = opts
  let best: { deltas: RainbowDelta[]; difficulty: number; points: number; same: number } | null = null
  let tried = 0
  let temp = RAINBOW_AI_TEMP
  // A breather starts on the landing strip: straight off the peak, its difficulty would be the peak's.
  let landing: RainbowDelta[] = opts.landing && wish?.role === 'breather' ? landingStrip() : []
  let lead = landing.length > 0 ? landing : opts.lead
  for (let round = 0; round < RAINBOW_AI_ROUNDS; round++) {
    const score = opts.judge ? opts.score : undefined
    const drafts: { deltas: RainbowDelta[]; score: number }[] = []
    for (let k = 0; k < (score ? RAINBOW_AI_DRAFTS : opts.judge ? RAINBOW_AI_CANDIDATES : 1); k++) {
      const deltas = (await opts.gen(tried++, temp, lead)).filter(isRainbowDelta)
      if (stale()) return null
      if (deltas.length > 0) drafts.push({ deltas, score: score ? score(deltas, lead) + (wish ? looks(deltas, wish).points : 0) : 0 })
    }
    if (score) drafts.sort((a, b) => b.score - a.score)
    const pieces = drafts.slice(0, opts.judge ? RAINBOW_AI_CANDIDATES : 1).map((d) => d.deltas)
    if (opts.judge === undefined) {
      if (pieces.length > 0) return { deltas: pieces[0], difficulty: null, tried, bridge: false }
      continue
    }
    const judge = opts.judge
    const verdicts = await Promise.all(
      pieces.map((piece, k) => judge({ piece, lead, league: opts.league, secs: RAINBOW_AI_JUDGE_SECS, seed: tried + k })),
    )
    if (stale()) return null
    for (let k = 0; k < verdicts.length; k++) {
      const v = verdicts[k]
      if (!v.passable) continue
      const miss = Math.abs(v.difficulty - opts.target)
      const look = wish ? looks(pieces[k], wish) : { points: 0, same: 0 }
      // With a wish, any miss within the tolerance is as good as none, and beyond it costs more than looks can pay.
      const points = wish ? look.points + FUN_WEIGHT[wish.role ?? 'build'] * panelFun(v.rides) - 3 * Math.max(0, miss - RAINBOW_AI_TOLERANCE) : -miss
      if (best === null || points > best.points) best = { deltas: pieces[k], difficulty: v.difficulty, points, same: look.same }
    }
    if (best !== null && Math.abs(best.difficulty - opts.target) <= RAINBOW_AI_TOLERANCE && (best.same < STALE_ROAD || round > 0)) break
    if (best === null && verdicts.length > 0 && verdicts.every(leadBlocked)) {
      if (opts.landing && landing.length === 0) {
        landing = landingStrip()
        lead = landing
        // Nothing was learned about the pieces, so this round doesn't count.
        round = -1
        continue
      }
      if (opts.quitIfLeadBlocks) break
    }
    const passed = verdicts.filter((v) => v.passable)
    if (passed.length === 0) temp = Math.max(TEMP_MIN, temp - TEMP_STEP)
    else if (passed.every((v) => v.difficulty < opts.target - RAINBOW_AI_TOLERANCE)) temp = Math.min(TEMP_MAX, temp + TEMP_STEP)
  }
  if (best !== null) return { deltas: [...landing, ...best.deltas], difficulty: best.difficulty, tried, bridge: false }
  return { deltas: RAINBOW_AI_BRIDGE.map(([dx, dy]) => [dx, dy]), difficulty: 0, tried, bridge: true }
}

export class RainbowAi {
  private readonly deps: RainbowAiDeps
  private client: RoadBuilder | null = null
  private broken = false
  private readonly name: string
  private map: MapInfo | null = null
  /** Every segment appended on the current map, in order, and its difficulty (0..100). */
  private log: RainbowDelta[] = []
  private difficulty: number[] = []
  private chunks = 0
  private inFlight = false
  private retryAt = 0
  private style = { meanDx: 16, roughness: 0.55 }
  /** Y (file units) where the road left the track; the drift governor pulls back toward it. */
  private seamY = 0
  private readonly salt = (Math.random() * 0x7fffffff) | 0

  constructor(deps: RainbowAiDeps) {
    this.deps = deps
    this.name = deps.name ?? 'rainbow-ai'
    deps.client.then(
      (c) => {
        this.client = c
        deps.log(`${this.name}: track builder ready (${c.backend}${deps.judge ? ', bot-judged' : ', unjudged'})`)
      },
      (err: Error) => {
        this.broken = true
        deps.log(`${this.name}: track builder failed to start: ${err.message}`)
      },
    )
  }

  /** A new map is loaded in the server's level loader: start a fresh road from its end. */
  onMap(map: MapInfo): void {
    this.map = map
    this.log = []
    this.difficulty = []
    this.chunks = 0
    this.inFlight = false
    const level = this.deps.loader.gameLevel
    if (level === null || level.pointsCount < 2) return
    this.style = trackStyle(rainbowLevelDeltas(level))
    this.seamY = level.pointPositions[level.pointsCount - 1][1] / 8192
  }

  /** Called every server tick with the frontmost rider's level-space x (file units << 13). */
  tick(frontierLevelX: number, now = Date.now()): void {
    if (this.inFlight || this.broken || this.client === null || this.map === null || now < this.retryAt) return
    const level = this.deps.loader.gameLevel
    if (level === null || level.pointsCount < 2) return
    const last = level.pointPositions[level.pointsCount - 1]
    const lastX = last[0] / 8192
    if (lastX >= RAINBOW_AI_MAX_FILE_X) return
    if (lastX - Math.max(0, frontierLevelX / 8192) >= RAINBOW_AI_MARGIN) return
    this.inFlight = true
    const map = this.map
    this.buildChunk(this.client, map).then(
      () => {
        if (this.map === map) this.inFlight = false
      },
      (err: Error) => {
        if (this.map === map) {
          this.inFlight = false
          this.retryAt = Date.now() + RETRY_MS
        }
        if (this.client?.isDead()) {
          this.broken = true
          this.deps.log(`${this.name}: track builder stopped, the road stops growing: ${err.message}`)
        } else {
          this.deps.log(`${this.name}: chunk failed: ${err.message}`)
        }
      },
    )
  }

  /** Everything generated so far on this map, for a player who joins mid-race. */
  replay(): S2C | null {
    if (this.map === null || this.log.length === 0) return null
    return { t: 'rainbowChunk', mapSeq: this.map.mapSeq, from: 0, deltas: this.log.slice(), d: this.difficulty.slice() }
  }

  /** Segments appended on the current map (for tests and logs). */
  segments(): number {
    return this.log.length
  }

  dispose(): void {
    this.map = null
    void this.deps.client.then(
      (c) => c.close(),
      () => {},
    )
  }

  /** Generates candidates until one passes near the target difficulty; lays a flat bridge if none pass. */
  private async buildChunk(client: RoadBuilder, map: MapInfo): Promise<void> {
    const t0 = Date.now()
    const index = this.chunks
    const level = this.deps.loader.gameLevel
    if (level === null) return
    const lead = rainbowSeedDeltas(level, RAINBOW_AI_SERVE_SEED)
    const anchorY = level.pointPositions[level.pointsCount - 1][1] / 8192
    const section = this.deps.sections ? plannedSection((this.salt ^ Math.imul(map.mapSeq + 1, 0x9e3779b1)) >>> 0, index) : null
    const target = section ? liftedDifficulty(map.level, section.lift) : targetDifficulty(map.level, index)
    const critic = this.deps.critic
    const wish = section ? { theme: section.theme, role: section.role, past: rainbowLevelDeltas(level).slice(-RAINBOW_AI_MEMORY) } : undefined
    const pick = await pickChunk({
      ...(critic ? { score: (piece: RainbowDelta[], from: RainbowDelta[]) => critic.score(piece, from, target, RAINBOW_AI_TOLERANCE) } : {}),
      gen: async (attempt, temp, from) => {
        const reply = await client.gen({
          ...(client.takesDifficulty ? { difficulty: target } : {}),
          ...(wish ? { theme: wish.theme } : {}),
          level: map.level,
          count: RAINBOW_AI_CHUNK_SEGS,
          anchorY,
          targetY: this.seamY,
          meanDx: this.style.meanDx,
          roughness: this.style.roughness,
          seed: (this.salt ^ Math.imul(map.mapSeq + 1, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b) ^ Math.imul(attempt + 1, 0xc2b2ae35)) >>> 0,
          seedDeltas: from,
          temp,
        })
        return reply.deltas
      },
      ...(this.deps.judge ? { judge: this.deps.judge } : {}),
      ...(this.deps.quitIfLeadBlocks ? { quitIfLeadBlocks: true } : {}),
      landing: true,
      ...(wish ? { wish } : {}),
      lead,
      league: map.league,
      target,
      stale: () => this.map !== map,
    })
    if (pick === null || this.map !== map) return
    // What the road shows: the builder's intended difficulty when it takes one and the panel agreed,
    // else what the panel measured.
    const onTarget = pick.difficulty !== null && Math.abs(pick.difficulty - target) <= RAINBOW_AI_TOLERANCE
    const shown = pick.bridge ? 0 : client.takesDifficulty && onTarget ? target : (pick.difficulty ?? 0.5)
    const note = pick.bridge
      ? `bridge: none of ${pick.tried} passable`
      : pick.difficulty === null
        ? 'unjudged'
        : `d=${pick.difficulty.toFixed(2)} target ${target.toFixed(2)}, ${pick.tried} tried`
    this.append(map, pick.deltas, Math.round(shown * 100), section ? `${roadTheme(pick.deltas)} (${section.role}: ${section.theme}), ${note}` : note, t0)
  }

  private append(map: MapInfo, deltas: RainbowDelta[], difficulty: number, note: string, t0: number): void {
    const d = deltas.map(() => difficulty)
    const from = this.log.length
    if (!this.deps.loader.appendRainbowDeltas(deltas, d)) return
    this.log.push(...deltas)
    this.difficulty.push(...d)
    this.chunks++
    this.deps.broadcast({ t: 'rainbowChunk', mapSeq: map.mapSeq, from, deltas, d })
    let len = 0
    let y = 0
    let lo = 0
    let hi = 0
    for (const [dx, dy] of deltas) {
      len += dx
      y += dy
      lo = Math.min(lo, y)
      hi = Math.max(hi, y)
    }
    this.deps.log(`${this.name}: chunk ${this.chunks} (${deltas.length} segs, ${len} long, ${hi - lo} high) ${note}, ${Date.now() - t0} ms`)
  }
}
