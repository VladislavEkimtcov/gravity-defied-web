// Rainbow Road - Markov-style builder: grows the road out of real tracks, on any CPU. Where the AI
// builder's model invents road, this one looks up chunks of archived tracks that followed road shaped
// like the road's current end, and picks one of the best fits at random: a Markov chain whose state is
// the shape of the last stretch and whose transitions are what real track authors built next.
//
// The chunks come from a bank (markov_chunks.bin, built by scripts/build_markov_chunks.ts) of corpus
// windows the bot panel has already ridden to the end, each stored with the road that led into it and
// its difficulty. The server still has the panel ride each pick from the live road (RainbowAi.ts), since
// a chunk that was passable after its own lead-in may not be after ours.
import fs from 'node:fs'
import path from 'node:path'
import type { RainbowDelta } from '../../src/mp/rainbowAi.ts'
import { ANE_REPO_ROOT } from './AneClient.ts'
import { mulberry32 } from './RoadJudge.ts'
import { roadTheme, type RoadTheme } from './RoadTaste.ts'
import type { RoadBuilder, TrackGenReply, TrackGenRequest } from './TrackBuilderClient.ts'

export const MARKOV_BANK_PATH = path.join(ANE_REPO_ROOT, 'server/bots/markov_chunks.bin')

export type MarkovChunk = {
  /** Corpus track it was cut from. */
  source: number
  /** 0 Easy, 1 Medium, 2 Pro. */
  level: number
  /** The bot panel's difficulty, 0..1. */
  difficulty: number
  /** The road just before it in its own track (up to 16 segments); empty at a track's start. */
  lead: RainbowDelta[]
  deltas: RainbowDelta[]
}

// ---------------------------------------------------------------------------
// Bank file "GDMC" v1, little-endian: u32 magic, u32 version, u32 count, u32 reserved, then per chunk
// u32 source, u8 level, u8 difficulty (0..100), u8 lead segments, u8 chunk segments, and the lead's and
// the chunk's segments as (u8 dx, i8 dy).
// ---------------------------------------------------------------------------

const MAGIC = 0x434d4447
const VERSION = 1

export function encodeBank(chunks: readonly MarkovChunk[]): Buffer {
  const size = chunks.reduce((s, c) => s + 8 + 2 * (c.lead.length + c.deltas.length), 16)
  const b = Buffer.alloc(size)
  b.writeUInt32LE(MAGIC, 0)
  b.writeUInt32LE(VERSION, 4)
  b.writeUInt32LE(chunks.length, 8)
  let o = 16
  for (const c of chunks) {
    b.writeUInt32LE(c.source, o)
    b[o + 4] = c.level
    b[o + 5] = Math.round(c.difficulty * 100)
    b[o + 6] = c.lead.length
    b[o + 7] = c.deltas.length
    o += 8
    for (const [dx, dy] of [...c.lead, ...c.deltas]) {
      b[o] = dx
      b.writeInt8(dy, o + 1)
      o += 2
    }
  }
  return b
}

export function decodeBank(b: Buffer): MarkovChunk[] {
  if (b.length < 16 || b.readUInt32LE(0) !== MAGIC || b.readUInt32LE(4) !== VERSION) throw new Error('not a Markov chunk bank')
  const count = b.readUInt32LE(8)
  const chunks: MarkovChunk[] = []
  let o = 16
  const segs = (n: number): RainbowDelta[] => {
    const out: RainbowDelta[] = []
    for (let i = 0; i < n; i++, o += 2) out.push([b[o], b.readInt8(o + 1)])
    return out
  }
  for (let i = 0; i < count; i++) {
    const source = b.readUInt32LE(o)
    const [level, difficulty, leadLen, len] = b.subarray(o + 4, o + 8)
    o += 8
    chunks.push({ source, level, difficulty: difficulty / 100, lead: segs(leadLen), deltas: segs(len) })
  }
  return chunks
}

export function markovBankAvailable(): boolean {
  return fs.existsSync(MARKOV_BANK_PATH)
}

// ---------------------------------------------------------------------------
// Fit
// ---------------------------------------------------------------------------

/** Distances back from the seam (file units; the bike's wheels are 28 apart) and their weights: near road matters most. */
const REACH = [8, 16, 28, 45, 70, 110, 160] as const
const REACH_WEIGHT = [1, 1, 1, 0.8, 0.6, 0.4, 0.3] as const
const REACH_TOTAL = REACH_WEIGHT.reduce((a, b) => a + b, 0)
/** Steeper than this is a wall whatever its exact slope. */
const SLOPE_CAP = 3

/**
 * The shape of the road leading up to a seam: its mean slope over each REACH distance back. Road missing
 * further back counts as flat, which is what the bots rode in on when they judged a track's start.
 */
export function leadShape(lead: readonly RainbowDelta[]): number[] {
  const out: number[] = []
  let back = 0
  let height = 0
  let i = lead.length - 1
  for (const d of REACH) {
    while (i >= 0 && back + lead[i][0] <= d) {
      back += lead[i][0]
      height += lead[i][1]
      i--
    }
    const partial = i >= 0 ? (lead[i][1] * (d - back)) / lead[i][0] : 0
    out.push(Math.max(-SLOPE_CAP, Math.min(SLOPE_CAP, (height + partial) / d)))
  }
  return out
}

/** Mean slope difference between two lead shapes: 0 = the same road. */
export function shapeDistance(a: readonly number[], b: readonly number[]): number {
  let sum = 0
  for (let i = 0; i < REACH.length; i++) sum += REACH_WEIGHT[i] * Math.abs(a[i] - b[i])
  return sum / REACH_TOTAL
}

/**
 * What a miss on each other quality costs, next to a shape distance of 1. Kept low so the fit decides:
 * with difficulty at 1.5 and a looser pool, the bots got through 54% of picks instead of 67%.
 */
const COST = {
  /** Per 1.0 of difficulty away from the one asked for. */
  difficulty: 0.3,
  /** Per doubling of the mean segment length against the raced track's. */
  segmentLength: 0.02,
  /** Per 1.0 of mean |dy/dx| against the raced track's (capped at SLOPE_CAP). */
  roughness: 0.02,
  /** Per step between Easy, Medium and Pro. */
  level: 0.02,
  /** Per 1000 file units the road would end up beyond DRIFT_FREE from the height it should stay near. */
  drift: 0.3,
  /** For another kind of section than the one asked for. About two SPREADs: a clearly better fit still wins. */
  theme: 0.08,
} as const
const DRIFT_FREE = 200

/** Pick among this many best fits. */
const POOL = 12
/** At temperature 1, a fit this much worse is e times less likely. */
const SPREAD = 0.04
/** Chunks from the last this many tracks picked are not picked again. */
const RECENT = 64

type Entry = { chunk: MarkovChunk; shape: number[]; meanDx: number; roughness: number; net: number; theme: RoadTheme }

export class MarkovBuilder implements RoadBuilder {
  readonly backend: string
  readonly takesDifficulty = true
  private readonly entries: Entry[]
  private readonly recentMax: number
  /** Source tracks of the latest picks, oldest first. */
  private readonly recent: number[] = []

  constructor(chunks: readonly MarkovChunk[]) {
    if (chunks.length === 0) throw new Error('the Markov chunk bank is empty')
    this.entries = chunks.map((chunk) => {
      let x = 0
      let net = 0
      let slope = 0
      for (const [dx, dy] of chunk.deltas) {
        x += dx
        net += dy
        slope += Math.min(SLOPE_CAP, Math.abs(dy / dx))
      }
      const n = chunk.deltas.length
      return { chunk, shape: leadShape(chunk.lead), meanDx: x / n, roughness: slope / n, net, theme: roadTheme(chunk.deltas) }
    })
    const sources = new Set(chunks.map((c) => c.source)).size
    this.recentMax = Math.min(RECENT, sources - 1)
    this.backend = `cpu, ${chunks.length} chunks of ${sources} tracks`
  }

  static async start(file = MARKOV_BANK_PATH): Promise<MarkovBuilder> {
    return new MarkovBuilder(decodeBank(await fs.promises.readFile(file)))
  }

  isDead(): boolean {
    return false
  }

  close(): void {}

  /** One chunk that fits the end of `seedDeltas`. Its length is the bank's; `count` only caps it. */
  async gen(req: TrackGenRequest): Promise<TrackGenReply> {
    const t0 = performance.now()
    const chunk = this.pick(req)
    return { deltas: chunk.deltas.slice(0, req.count).map(([dx, dy]) => [dx, dy]), ms: performance.now() - t0, backend: this.backend }
  }

  private pick(req: TrackGenRequest): MarkovChunk {
    const shape = leadShape(req.seedDeltas)
    const roughness = Math.min(SLOPE_CAP, req.roughness)
    const recent = new Set(this.recent)
    const fits: { chunk: MarkovChunk; cost: number }[] = []
    for (const e of this.entries) {
      if (recent.has(e.chunk.source)) continue
      const drift = Math.abs(req.anchorY + e.net - req.targetY)
      const cost =
        shapeDistance(shape, e.shape) +
        (req.difficulty === undefined ? 0 : COST.difficulty * Math.abs(e.chunk.difficulty - req.difficulty)) +
        COST.segmentLength * Math.abs(Math.log2(e.meanDx / Math.max(1, req.meanDx))) +
        COST.roughness * Math.abs(e.roughness - roughness) +
        (req.theme === undefined || req.theme === e.theme ? 0 : COST.theme) +
        COST.level * Math.abs(e.chunk.level - req.level) +
        (COST.drift * Math.max(0, drift - DRIFT_FREE)) / 1000
      fits.push({ chunk: e.chunk, cost })
    }
    fits.sort((a, b) => a.cost - b.cost)
    const pool = fits.slice(0, POOL)
    const spread = SPREAD * Math.max(0.05, req.temp ?? 1)
    const weights = pool.map((f) => Math.exp((pool[0].cost - f.cost) / spread))
    let r = mulberry32(req.seed)() * weights.reduce((a, b) => a + b, 0)
    let k = 0
    while (k < pool.length - 1 && (r -= weights[k]) >= 0) k++
    const picked = pool[k].chunk
    this.recent.push(picked.source)
    if (this.recent.length > this.recentMax) this.recent.shift()
    return picked
  }
}
