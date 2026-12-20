// Apple Neural Engine (ane-native) discovery and synchronous batched inference client.
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import type { GameLevel } from '../../src/GameLevel.ts'
import { OBS_DIM, OUT_STRIDE, V3_OBS_DIM } from './obs.ts'

export const MAX_BATCH = 8
const SAB_CTRL_BYTES = 16
const SAB_PAYLOAD_FLOATS = MAX_BATCH * V3_OBS_DIM

export type AneProbeResult = {
  available: boolean
  cores?: number
  engines?: number
  arch?: string
  reason?: string
}

const botsDir = path.dirname(fileURLToPath(import.meta.url))
export const ANE_REPO_ROOT = path.resolve(botsDir, '../..')
export const ANE_WORKER_PATH = path.join(ANE_REPO_ROOT, 'native/build/ane_bot_worker')
export const ANE_WEIGHTS_PATH = path.join(botsDir, 'weights/neural_bots.bin')
export const ANE_V2_WEIGHTS_PATH = path.join(botsDir, 'weights/neural_bots_v2.bin')
export const ANE_V3_WEIGHTS_PATH = path.join(botsDir, 'weights/neural_bots_v3.bin')
export const ANE_VISION_WEIGHTS_PATH = path.join(botsDir, 'weights/neural_bots_vision.bin')

/** GD_NEURAL_WEIGHTS if set, else the newest weights file present (vision, V3, V2, then V1). */
export function resolveDefaultWeightsPath(): string {
  const override = process.env.GD_NEURAL_WEIGHTS
  if (override) return path.resolve(override)
  for (const p of [ANE_VISION_WEIGHTS_PATH, ANE_V3_WEIGHTS_PATH, ANE_V2_WEIGHTS_PATH]) if (fs.existsSync(p)) return p
  return ANE_WEIGHTS_PATH
}

const ANE2_MAGIC = 0x32454e41
const ANEV_MAGIC = 0x56454e41
/** Track slots the worker keeps for vision policies (bots on different maps can share one worker). */
const TRACK_SLOTS = 64

/**
 * Observation floats per bot: `ANE2` files carry conv windows x channels + bike dims in their header
 * (448 = V2, 456 = V3); `ANEV` vision files carry their wire size (112).
 */
export function detectObsDim(weightsPath: string): number {
  try {
    const fd = fs.openSync(weightsPath, 'r')
    const buf = Buffer.alloc(36)
    const n = fs.readSync(fd, buf, 0, 36, 0)
    fs.closeSync(fd)
    if (n === 36 && buf.readUInt32LE(0) === ANE2_MAGIC) return buf.readUInt32LE(8) * buf.readUInt32LE(12) + buf.readUInt32LE(24)
    if (n === 36 && buf.readUInt32LE(0) === ANEV_MAGIC) return buf.readUInt32LE(32)
  } catch {
    /* fallback to V1 */
  }
  return OBS_DIM
}

/**
 * Per-tier input size and head count of an `ANEV` vision file (gd_vision.hpp layout), so the server
 * knows which tiers take a personality: [] for other formats.
 */
export function readVisionTiers(weightsPath: string): { vec: number; heads: number }[] {
  let buf: Buffer
  try {
    buf = fs.readFileSync(weightsPath)
  } catch {
    return []
  }
  if (buf.length < 36 || buf.readUInt32LE(0) !== ANEV_MAGIC) return []
  const bytes = buf.readUInt32LE(4) === 4 ? 2 : 4
  const wide = buf.readUInt32LE(32) >= 124
  const tiers: { vec: number; heads: number }[] = []
  let off = 36
  for (let t = 0; t < buf.readUInt32LE(28); t++) {
    const th = (i: number) => buf.readUInt32LE(off + i * 4)
    const [c1, c2, c3, h1, h2] = [0, 1, 2, 3, 4].map(th)
    const convs = [5, 6, 7].map((i) => th(i)).map((c) => ({ k: Math.floor(c / 100), s: Math.floor(c / 10) % 10, p: c % 10 }))
    const vec = wide ? th(8) : 72
    const heads = wide ? th(9) : 1
    off += (wide ? 10 : 8) * 4
    let h = 32
    let w = 64
    const cin = [4, c1, c2]
    const cout = [c1, c2, c3]
    let n = 0
    for (let i = 0; i < 3; i++) {
      const { k, s, p } = convs[i]
      n += cout[i] * cin[i] * k * k + cout[i]
      h = Math.floor((h + 2 * p - k) / s) + 1
      w = Math.floor((w + 2 * p - k) / s) + 1
    }
    n += (c3 * h * w + vec) * h1 + h1 + h1 * h2 + h2 + h2 * heads * 10 + heads * 10
    off += n * bytes
    tiers.push({ vec, heads })
  }
  return tiers
}

export function isAppleSilicon(): boolean {
  return process.platform === 'darwin' && process.arch === 'arm64'
}

let cachedProbe: AneProbeResult | null = null

export function clearAneProbeCache(): void {
  cachedProbe = null
}

export function probeAne(): AneProbeResult {
  if (cachedProbe !== null) return cachedProbe
  if (!isAppleSilicon()) {
    cachedProbe = { available: false, reason: `Requires Apple Silicon macOS (got ${process.platform}/${process.arch})` }
    return cachedProbe
  }
  if (!fs.existsSync(ANE_WORKER_PATH)) {
    cachedProbe = { available: false, reason: 'ANE worker binary not built (run: npm run ane:build)' }
    return cachedProbe
  }
  if (!fs.existsSync(resolveDefaultWeightsPath())) {
    cachedProbe = { available: false, reason: 'Neural bot weights missing (run: npm run bots:train)' }
    return cachedProbe
  }
  try {
    const raw = execFileSync(ANE_WORKER_PATH, ['--probe'], { encoding: 'utf8', timeout: 5000 }).trim()
    const parsed = JSON.parse(raw) as AneProbeResult
    cachedProbe = parsed
    return parsed
  } catch (err) {
    cachedProbe = { available: false, reason: err instanceof Error ? err.message : 'ANE probe failed' }
    return cachedProbe
  }
}

/** Probes ANE asynchronously, automatically building native/build/ane_bot_worker once on Apple Silicon if missing. */
export async function probeAneWithAutoBuild(): Promise<AneProbeResult> {
  const first = probeAne()
  if (first.available || !isAppleSilicon() || fs.existsSync(ANE_WORKER_PATH)) return first
  const buildScript = path.join(ANE_REPO_ROOT, 'scripts/ane_build.mjs')
  if (!fs.existsSync(buildScript)) return first
  await new Promise<void>((resolve) => {
    execFile(process.execPath, [buildScript], { cwd: ANE_REPO_ROOT, timeout: 60000 }, () => resolve())
  })
  cachedProbe = null
  return probeAne()
}

// Inline pure-JS worker thread bridging SharedArrayBuffer + Atomics to ane_bot_worker stdio.
const WORKER_SCRIPT = `
const { parentPort, workerData } = require('node:worker_threads');
const { spawn } = require('node:child_process');

const { sab, workerPath, weightsPath, obsDim, outStride } = workerData;
const ctrl = new Int32Array(sab, 0, 4);
const payload = new Float32Array(sab, 16);

const child = spawn(workerPath, ['--serve', weightsPath], { stdio: ['pipe', 'pipe', 'pipe'] });
let stderr = '';
child.stderr.on('data', (d) => { stderr += d.toString(); });

let ready = false;
let pendingBatch = 0;
let chunks = [];
let chunkBytes = 0;

function fail(msg) {
  Atomics.store(ctrl, 2, -1);
  Atomics.store(ctrl, 1, -1);
  Atomics.notify(ctrl, 1);
  Atomics.add(ctrl, 0, 1);
  Atomics.notify(ctrl, 0);
  if (msg) console.error('[ane]', msg);
}

child.on('error', (err) => fail(err.message));
child.on('exit', (code) => {
  if (closing) {
    Atomics.store(ctrl, 2, 99);
    Atomics.notify(ctrl, 2);
    return;
  }
  if (!ready) fail('ane_bot_worker exited (' + code + '): ' + stderr.trim());
  else if (code !== 0 && code !== null) fail('ane_bot_worker crashed (' + code + '): ' + stderr.trim());
});

let closing = false;

child.stdout.on('data', (chunk) => {
  chunks.push(chunk);
  chunkBytes += chunk.length;

  if (!ready) {
    if (chunkBytes < 8) return;
    const buf = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    chunks = [];
    chunkBytes = 0;
    const magic = buf.readUInt32LE(0);
    const numTiers = buf.readUInt32LE(4);
    if (magic !== 0x52454459) {
      fail('unexpected ANE worker handshake');
      return;
    }
    ready = true;
    Atomics.store(ctrl, 3, numTiers);
    Atomics.store(ctrl, 1, 1);
    Atomics.notify(ctrl, 1);
    if (buf.length > 8) {
      const rem = buf.subarray(8);
      chunks.push(rem);
      chunkBytes = rem.length;
    } else {
      return;
    }
  }

  const need = pendingBatch * outStride * 4;
  if (pendingBatch > 0 && chunkBytes >= need) {
    const buf = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    const used = buf.subarray(0, need);
    const rest = buf.subarray(need);
    chunks = rest.length > 0 ? [rest] : [];
    chunkBytes = rest.length;
    for (let i = 0; i < pendingBatch * outStride; i++) {
      payload[i] = used.readFloatLE(i * 4);
    }
    pendingBatch = 0;
    Atomics.add(ctrl, 0, 1);
    Atomics.notify(ctrl, 0);
  }
});

parentPort.on('message', (msg) => {
  if (msg === null) {
    closing = true;
    try {
      const bye = Buffer.allocUnsafe(8);
      bye.writeUInt32LE(0xFFFFFFFF, 0);
      bye.writeUInt32LE(0, 4);
      child.stdin.end(bye);
    } catch {
      Atomics.store(ctrl, 2, 99);
      Atomics.notify(ctrl, 2);
    }
    return;
  }
  if (msg.track) {
    const { slot, pts } = msg.track;
    const req = Buffer.allocUnsafe(12 + pts.length * 4);
    req.writeUInt32LE(0xFFFFFFFD, 0);
    req.writeUInt32LE(slot, 4);
    req.writeUInt32LE(pts.length / 2, 8);
    for (let i = 0; i < pts.length; i++) req.writeInt32LE(pts[i], 12 + i * 4);
    child.stdin.write(req);
    return;
  }
  const { tier, tiers, batch } = msg;
  pendingBatch = batch;
  const head = tiers ? 8 + batch * 4 : 8;
  const req = Buffer.allocUnsafe(head + batch * obsDim * 4);
  req.writeUInt32LE(tiers ? 0xFFFFFFFE : tier, 0);
  req.writeUInt32LE(batch, 4);
  if (tiers) for (let b = 0; b < batch; b++) req.writeUInt32LE(tiers[b], 8 + b * 4);
  for (let i = 0; i < batch * obsDim; i++) {
    req.writeFloatLE(payload[i], head + i * 4);
  }
  child.stdin.write(req);
});
`

export class AneInferenceClient {
  readonly numTiers: number
  readonly obsDim: number
  private readonly sab: SharedArrayBuffer
  private readonly ctrl: Int32Array
  private readonly payload: Float32Array
  private readonly worker: Worker
  private closed = false
  /** Vision (`ANEV`) policies draw images from tracks registered with trackSlot(). */
  readonly vision: boolean
  /** Flavor policies take a personality and a style per bot (see NeuralPolicy.setFlavor). */
  readonly flavors: boolean
  /** For each tier, whether it takes a personality (flavor head mix); plain tiers ignore it. */
  readonly flavorTiers: boolean[]
  private readonly slots = new Map<string, number>()
  private nextSlot = 0

  constructor(weightsPath = resolveDefaultWeightsPath(), workerPath = ANE_WORKER_PATH) {
    if (!isAppleSilicon()) throw new Error('ANE neural bots require Apple Silicon macOS (arm64)')
    if (!fs.existsSync(workerPath)) throw new Error(`ANE worker binary missing at ${workerPath} (run: npm run ane:build)`)
    if (!fs.existsSync(weightsPath)) throw new Error(`Neural bot weights missing at ${weightsPath} (run: npm run bots:train)`)

    this.obsDim = detectObsDim(weightsPath)
    this.vision = this.obsDim === 112 || this.obsDim === 124
    this.flavors = this.obsDim === 124
    this.flavorTiers = readVisionTiers(weightsPath).map((t) => t.heads > 1)
    this.sab = new SharedArrayBuffer(SAB_CTRL_BYTES + SAB_PAYLOAD_FLOATS * 4)
    this.ctrl = new Int32Array(this.sab, 0, 4)
    this.payload = new Float32Array(this.sab, SAB_CTRL_BYTES)
    this.worker = new Worker(WORKER_SCRIPT, {
      eval: true,
      workerData: {
        sab: this.sab,
        workerPath,
        weightsPath,
        obsDim: this.obsDim,
        outStride: OUT_STRIDE,
      },
    })

    const waitRes = Atomics.wait(this.ctrl, 1, 0, 15000)
    if (waitRes === 'timed-out' || Atomics.load(this.ctrl, 1) !== 1) {
      void this.worker.terminate()
      throw new Error('Failed to initialize Apple Neural Engine inference worker')
    }
    this.numTiers = Atomics.load(this.ctrl, 3)
  }

  /** Synchronously evaluates `batch` observations (1..8) on ANE for `tier`; returns `batch * OUT_STRIDE` floats. */
  evalBatch(tier: number, obs: Float32Array, batch = 1): Float32Array {
    if (this.closed) throw new Error('AneInferenceClient is closed')
    if (tier < 0 || tier >= this.numTiers) throw new RangeError(`Invalid ANE tier ${tier}`)
    if (batch < 1 || batch > MAX_BATCH) throw new RangeError(`Invalid ANE batch ${batch}`)
    if (obs.length < batch * this.obsDim) throw new RangeError(`Expected at least ${batch * this.obsDim} obs floats`)

    return this.roundTrip({ tier, batch }, obs, batch)
  }

  /** The worker slot holding `level`'s track geometry, registering it first if needed (vision policies). */
  trackSlot(level: GameLevel): number {
    const pts = level.pointPositions
    const n = level.pointsCount
    const mid = pts[n >> 1]
    const key = `${n}:${pts[0][0]}:${pts[0][1]}:${mid[0]}:${mid[1]}:${pts[n - 1][0]}:${pts[n - 1][1]}`
    const known = this.slots.get(key)
    if (known !== undefined) return known
    const slot = this.nextSlot
    this.nextSlot = (this.nextSlot + 1) % TRACK_SLOTS
    for (const [k, v] of this.slots) if (v === slot) this.slots.delete(k)
    const flat = new Int32Array(n * 2)
    for (let i = 0; i < n; i++) {
      flat[i * 2] = pts[i][0]
      flat[i * 2 + 1] = pts[i][1]
    }
    this.worker.postMessage({ track: { slot, pts: flat } })
    this.slots.set(key, slot)
    return slot
  }

  /** Like evalBatch, but row b uses tier `tiers[b]`: one round trip for every bot in a tick. */
  evalMixed(tiers: ArrayLike<number>, obs: Float32Array, batch: number): Float32Array {
    if (this.closed) throw new Error('AneInferenceClient is closed')
    if (batch < 1 || batch > MAX_BATCH) throw new RangeError(`Invalid ANE batch ${batch}`)
    const ids: number[] = []
    for (let b = 0; b < batch; b++) {
      const t = tiers[b]
      if (!(t >= 0 && t < this.numTiers)) throw new RangeError(`Invalid ANE tier ${t}`)
      ids.push(t)
    }
    if (obs.length < batch * this.obsDim) throw new RangeError(`Expected at least ${batch * this.obsDim} obs floats`)
    return this.roundTrip({ tiers: ids, batch }, obs, batch)
  }

  private roundTrip(msg: { tier?: number; tiers?: number[]; batch: number }, obs: Float32Array, batch: number): Float32Array {
    this.payload.set(obs.subarray(0, batch * this.obsDim), 0)
    const seq = Atomics.load(this.ctrl, 0)
    this.worker.postMessage(msg)
    const res = Atomics.wait(this.ctrl, 0, seq, 5000)
    if (res === 'timed-out' || Atomics.load(this.ctrl, 2) < 0) {
      throw new Error('ANE inference evaluation failed')
    }
    return this.payload.subarray(0, batch * OUT_STRIDE)
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    try {
      this.worker.postMessage(null)
      Atomics.wait(this.ctrl, 2, 0, 1500)
    } catch {
      /* ignore */
    }
    void this.worker.terminate()
  }
}
