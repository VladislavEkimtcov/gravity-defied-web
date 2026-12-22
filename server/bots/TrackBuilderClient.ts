// Rainbow Road - AI builder: the host's track builder model (native/ane_track_builder_worker, see
// docs/neural-track-builder.md), run as a child process speaking line-delimited JSON.
import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import type { RainbowDelta } from '../../src/mp/rainbowAi.ts'
import { ANE_REPO_ROOT, isAppleSilicon } from './AneClient.ts'
import type { RoadTheme } from './RoadTaste.ts'

export const TRACK_WORKER_PATH = path.join(ANE_REPO_ROOT, 'native/build/ane_track_builder_worker')
export const TRACK_WEIGHTS_PATH = path.join(ANE_REPO_ROOT, 'server/bots/weights/track_builder.bin')

/** GD_TRACK_WEIGHTS if set, else the shipped weights. */
export function resolveTrackWeightsPath(): string {
  const override = process.env.GD_TRACK_WEIGHTS
  return override ? path.resolve(override) : TRACK_WEIGHTS_PATH
}

export type TrackBuilderProbe = { available: boolean; reason?: string }

let cachedProbe: TrackBuilderProbe | null = null

export function clearTrackBuilderProbeCache(): void {
  cachedProbe = null
}

/** Whether this machine can run the AI builder: Apple Silicon, the worker built, weights present, ANE up. */
export function probeTrackBuilder(): TrackBuilderProbe {
  if (cachedProbe !== null) return cachedProbe
  const weights = resolveTrackWeightsPath()
  if (!isAppleSilicon()) {
    cachedProbe = { available: false, reason: `Requires Apple Silicon macOS (got ${process.platform}/${process.arch})` }
  } else if (!fs.existsSync(TRACK_WORKER_PATH)) {
    cachedProbe = { available: false, reason: 'Track builder worker not built (run: npm run ane:build)' }
  } else if (!fs.existsSync(weights)) {
    cachedProbe = { available: false, reason: `Track builder weights missing (${path.relative(ANE_REPO_ROOT, weights)})` }
  } else {
    try {
      const raw = execFileSync(TRACK_WORKER_PATH, ['--probe', '--weights', weights], { encoding: 'utf8', timeout: 5000 }).trim()
      const r = JSON.parse(raw) as { ok?: boolean; weightsOk?: boolean; reason?: string }
      cachedProbe =
        r.ok === true && r.weightsOk === true
          ? { available: true }
          : { available: false, reason: r.reason || (r.weightsOk === false ? 'Track builder weights unreadable' : 'ANE unavailable') }
    } catch (err) {
      // A non-zero exit still prints the probe line; anything else is a failure to run it.
      const out = (err as { stdout?: string }).stdout
      let reason = err instanceof Error ? err.message : 'Track builder probe failed'
      try {
        if (out) reason = (JSON.parse(out.trim()) as { reason?: string }).reason || reason
      } catch {
        /* keep the error message */
      }
      cachedProbe = { available: false, reason }
    }
  }
  return cachedProbe
}

export type TrackGenRequest = {
  /** 0 Easy, 1 Medium, 2 Pro: the corpus difficulty to imitate. */
  level: number
  count: number
  /** Y (file units) where the chunk starts, and the Y the drift governor pulls toward. */
  anchorY: number
  targetY: number
  /** Style of the track being extended (corpus features: mean dx, mean |dy/dx|). */
  meanDx: number
  roughness: number
  seed: number
  seedDeltas: RainbowDelta[]
  temp?: number
  topP?: number
  maxSlope?: number
  /** 0..1: ask for road this hard. Only difficulty-trained weights use it (TrackBuilderClient.takesDifficulty). */
  difficulty?: number
  /** How hard to push toward `difficulty` (classifier-free guidance): 1 = the model as trained. */
  guidance?: number
  /** The kind of section wanted next. Only the Markov-style builder looks for it; drafts are also ranked by it. */
  theme?: RoadTheme
}

export type TrackGenReply = { deltas: RainbowDelta[]; ms: number; backend: string }

/** What grows a server-built Rainbow Road: the AI builder's worker below, or MarkovBuilder.ts. */
export type RoadBuilder = {
  readonly backend: string
  /** Takes a difficulty to aim for (TrackGenRequest.difficulty). */
  readonly takesDifficulty: boolean
  isDead(): boolean
  gen(req: TrackGenRequest): Promise<TrackGenReply>
  close(): void
}

const READY_TIMEOUT_MS = 20000
const GEN_TIMEOUT_MS = 5000

/** One worker process. Requests queue up and are answered in order. */
export class TrackBuilderClient implements RoadBuilder {
  private readonly child: ChildProcessWithoutNullStreams
  private readonly pending = new Map<number, { resolve: (r: TrackGenReply) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>()
  private nextId = 1
  private dead: Error | null = null
  readonly backend: string
  /** The weights were trained on the bots' difficulty labels and take a difficulty to aim for. */
  readonly takesDifficulty: boolean

  private constructor(child: ChildProcessWithoutNullStreams, backend: string, takesDifficulty: boolean) {
    this.child = child
    this.backend = backend
    this.takesDifficulty = takesDifficulty
  }

  /** Spawns the worker and waits for its ready line (the ANE program compiles once, here). */
  static start(weightsPath = resolveTrackWeightsPath(), opts: { cpu?: boolean } = {}): Promise<TrackBuilderClient> {
    const child = spawn(TRACK_WORKER_PATH, ['--serve', weightsPath, ...(opts.cpu ? ['--cpu'] : [])], { stdio: ['pipe', 'pipe', 'pipe'] })
    return new Promise((resolve, reject) => {
      let client: TrackBuilderClient | null = null
      let stderr = ''
      const timer = setTimeout(() => {
        child.kill()
        reject(new Error('Track builder worker did not start in time'))
      }, READY_TIMEOUT_MS)
      child.stderr.on('data', (d: Buffer) => {
        stderr = (stderr + d.toString()).slice(-4000)
      })
      child.on('error', (err) => {
        clearTimeout(timer)
        if (client === null) reject(err)
        else client.fail(err)
      })
      child.on('exit', (code) => {
        clearTimeout(timer)
        const err = new Error(`Track builder worker exited (${code}): ${stderr.trim()}`)
        if (client === null) reject(err)
        else client.fail(err)
      })
      const rl = createInterface({ input: child.stdout })
      rl.on('line', (line) => {
        let msg: Record<string, unknown>
        try {
          msg = JSON.parse(line) as Record<string, unknown>
        } catch {
          return
        }
        if (client === null) {
          if (msg.ready === true) {
            clearTimeout(timer)
            client = new TrackBuilderClient(child, typeof msg.backend === 'string' ? msg.backend : 'unknown', msg.difficulty === true)
            resolve(client)
          }
          return
        }
        client.onReply(msg)
      })
    })
  }

  isDead(): boolean {
    return this.dead !== null
  }

  gen(req: TrackGenRequest): Promise<TrackGenReply> {
    if (this.dead !== null) return Promise.reject(this.dead)
    const id = this.nextId++
    const line = JSON.stringify({
      cmd: 'gen',
      id,
      level: req.level,
      count: req.count,
      anchorY: Math.round(req.anchorY),
      targetY: Math.round(req.targetY),
      meanDx: req.meanDx,
      roughness: req.roughness,
      seed: req.seed >>> 0,
      temp: req.temp ?? 0.9,
      topP: req.topP ?? 0.92,
      maxSlope: req.maxSlope ?? 0,
      seedDeltas: req.seedDeltas,
      ...(req.difficulty !== undefined ? { difficulty: req.difficulty } : {}),
      ...(req.guidance !== undefined ? { guidance: req.guidance } : {}),
    })
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('Track builder request timed out'))
      }, GEN_TIMEOUT_MS)
      this.pending.set(id, { resolve, reject, timer })
      this.child.stdin.write(line + '\n')
    })
  }

  close(): void {
    if (this.dead === null) {
      try {
        this.child.stdin.write(JSON.stringify({ cmd: 'quit', id: 0 }) + '\n')
        this.child.stdin.end()
      } catch {
        /* already gone */
      }
      const child = this.child
      setTimeout(() => {
        if (child.exitCode === null) child.kill()
      }, 1000).unref()
    }
    this.fail(new Error('Track builder closed'))
  }

  private onReply(msg: Record<string, unknown>): void {
    const id = typeof msg.id === 'number' ? msg.id : -1
    const p = this.pending.get(id)
    if (p === undefined) return
    this.pending.delete(id)
    clearTimeout(p.timer)
    if (typeof msg.error === 'string') {
      p.reject(new Error(msg.error))
      return
    }
    const raw = Array.isArray(msg.deltas) ? msg.deltas : []
    const deltas: RainbowDelta[] = []
    for (const d of raw) {
      if (Array.isArray(d) && Number.isInteger(d[0]) && Number.isInteger(d[1])) deltas.push([d[0] as number, d[1] as number])
    }
    p.resolve({ deltas, ms: typeof msg.ms === 'number' ? msg.ms : 0, backend: typeof msg.backend === 'string' ? msg.backend : this.backend })
  }

  private fail(err: Error): void {
    if (this.dead === null) this.dead = err
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.reject(err)
    }
    this.pending.clear()
  }
}
