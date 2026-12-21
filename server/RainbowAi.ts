// Rainbow Road - AI builder, server side: keeps the host's track builder model generating road ahead
// of the frontmost rider, applies each chunk to the server's own level (which the bots ride), and
// hands it out to broadcast. Clients append the same chunks in the same order (see src/mp/rainbowAi.ts).
import type { LevelLoader } from '../src/LevelLoader.ts'
import type { MapInfo, S2C } from '../src/mp/protocol.ts'
import {
  isRainbowDelta,
  RAINBOW_AI_MAX_FILE_X,
  rainbowLevelDeltas,
  rainbowSeedDeltas,
  type RainbowDelta,
} from '../src/mp/rainbowAi.ts'
import type { TrackBuilderClient } from './bots/TrackBuilderClient.ts'

/** Segments per request: about 1000 file units of road, ~35 ms on the ANE. */
export const RAINBOW_AI_CHUNK_SEGS = 64
/** Keep at least this much generated road (file units) ahead of the frontmost rider. */
export const RAINBOW_AI_MARGIN = 1600
/** After a failed request, wait this long before asking again. */
const RETRY_MS = 2000

export type RainbowAiDeps = {
  loader: LevelLoader
  client: Promise<TrackBuilderClient>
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

export class RainbowAi {
  private readonly deps: RainbowAiDeps
  private client: TrackBuilderClient | null = null
  private broken = false
  private map: MapInfo | null = null
  /** Every AI segment appended on the current map, in order. */
  private log: RainbowDelta[] = []
  private inFlight = false
  private retryAt = 0
  private style = { meanDx: 16, roughness: 0.55 }
  /** Y (file units) where the road left the track; the drift governor pulls back toward it. */
  private seamY = 0
  private readonly salt = (Math.random() * 0x7fffffff) | 0

  constructor(deps: RainbowAiDeps) {
    this.deps = deps
    deps.client.then(
      (c) => {
        this.client = c
        deps.log(`rainbow-ai: track builder ready (${c.backend})`)
      },
      (err: Error) => {
        this.broken = true
        deps.log(`rainbow-ai: track builder failed to start: ${err.message}`)
      },
    )
  }

  /** A new map is loaded in the server's level loader: start a fresh road from its end. */
  onMap(map: MapInfo): void {
    this.map = map
    this.log = []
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
    this.request(this.client, this.map)
  }

  /** Everything generated so far on this map, for a player who joins mid-race. */
  replay(): S2C | null {
    if (this.map === null || this.log.length === 0) return null
    return { t: 'rainbowChunk', mapSeq: this.map.mapSeq, from: 0, deltas: this.log.slice() }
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

  private request(client: TrackBuilderClient, map: MapInfo): void {
    const level = this.deps.loader.gameLevel
    if (level === null) return
    const lastY = level.pointPositions[level.pointsCount - 1][1] / 8192
    this.inFlight = true
    const chunkIndex = Math.floor(this.log.length / RAINBOW_AI_CHUNK_SEGS)
    client
      .gen({
        level: map.level,
        count: RAINBOW_AI_CHUNK_SEGS,
        anchorY: lastY,
        targetY: this.seamY,
        meanDx: this.style.meanDx,
        roughness: this.style.roughness,
        seed: (this.salt ^ Math.imul(map.mapSeq + 1, 0x9e3779b1) ^ Math.imul(chunkIndex + 1, 0x85ebca6b)) >>> 0,
        seedDeltas: rainbowSeedDeltas(level),
      })
      .then(
        (reply) => {
          // A newer map (or shutdown) makes this chunk stale.
          if (this.map !== map) return
          this.inFlight = false
          const deltas = reply.deltas.filter(isRainbowDelta)
          if (deltas.length === 0) return
          const from = this.log.length
          if (!this.deps.loader.appendRainbowDeltas(deltas)) return
          this.log.push(...deltas)
          this.deps.broadcast({ t: 'rainbowChunk', mapSeq: map.mapSeq, from, deltas })
        },
        (err: Error) => {
          if (this.map === map) {
            this.inFlight = false
            this.retryAt = Date.now() + RETRY_MS
          }
          if (client.isDead()) {
            this.broken = true
            this.deps.log(`rainbow-ai: track builder stopped, the road stops growing: ${err.message}`)
          } else {
            this.deps.log(`rainbow-ai: chunk failed: ${err.message}`)
          }
        },
      )
  }
}
