#!/usr/bin/env node
// Extended ANE training with Go-Explore frontier checkpoints, self-imitation, and PPO.
// Phase 1: train on vanilla L2 T7 ("100%") at 220cc (default 10 real-time minutes).
// Phase 2: train across all 30 vanilla campaign tracks (levels.mrg) (default 60 real-time minutes).
//
// Usage:
//   node scripts/train_neural_campaign.mjs [--phase1-mins 10 --phase2-mins 60]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { LevelLoader } from '../src/LevelLoader.ts'
import { GamePhysics } from '../src/GamePhysics.ts'
import { FileStream } from '../src/utils/FileStream.ts'
import { ANE_WEIGHTS_PATH, ANE_WORKER_PATH, probeAne } from '../server/bots/AneClient.ts'
import { HeuristicController, PROFILES, readPose } from '../server/bots/HeuristicPolicy.ts'
import { ACT_DIM, NEURAL_ACTIONS, OBS_DIM, ObsTracker, actionToIndex } from '../server/bots/obs.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { values } = parseArgs({
  options: {
    'phase1-mins': { type: 'string', default: '10' },
    'phase2-mins': { type: 'string', default: '60' },
    out: { type: 'string', default: ANE_WEIGHTS_PATH },
    fresh: { type: 'boolean', default: false },
  },
})

const PHASE1_MS = Math.max(0, Number(values['phase1-mins']) * 60_000)
const PHASE2_MS = Math.max(0, Number(values['phase2-mins']) * 60_000)
const OUT_PATH = path.resolve(repoRoot, values.out)

const probe = probeAne()
if (!probe.available && !fs.existsSync(ANE_WORKER_PATH)) {
  console.error(`[campaign] ANE worker missing: ${ANE_WORKER_PATH}. Run: npm run ane:build`)
  process.exit(1)
}

const vanillaBuf = fs.readFileSync(path.join(repoRoot, 'src/assets/levels.mrg'))
const vanillaAB = vanillaBuf.buffer.slice(vanillaBuf.byteOffset, vanillaBuf.byteOffset + vanillaBuf.byteLength)
const altBuf = fs.readFileSync(path.join(repoRoot, 'src/assets/alt-career.mrg'))
const altAB = altBuf.buffer.slice(altBuf.byteOffset, altBuf.byteOffset + altBuf.byteLength)

function makeLoader(ab = vanillaAB) {
  return new LevelLoader(new FileStream(ab.slice(0)))
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function loadAneb(filePath) {
  const b = fs.readFileSync(filePath)
  if (b.readUInt32LE(0) !== 0x42454e41) throw new Error('Invalid ANEB file')
  const numTiers = b.readUInt32LE(16)
  let off = 20
  const tiers = []
  for (let i = 0; i < numTiers; i++) {
    const h1 = b.readUInt32LE(off)
    const h2 = b.readUInt32LE(off + 4)
    const outDim = b.readUInt32LE(off + 8)
    off += 12
    const lastH = h2 > 0 ? h2 : h1
    const nParams = OBS_DIM * h1 + h1 + (h2 > 0 ? h1 * h2 + h2 : 0) + lastH * outDim + outDim
    const w = new Float32Array(nParams)
    for (let j = 0; j < nParams; j++) w[j] = b.readFloatLE(off + j * 4)
    off += nParams * 4
    tiers.push({ h1, h2, outDim, weights: w })
  }
  return tiers
}

function saveAnebAtomic(filePath, tiers, statsNote) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const header = Buffer.alloc(20)
  header.writeUInt32LE(0x42454e41, 0)
  header.writeUInt32LE(1, 4)
  header.writeUInt32LE(OBS_DIM, 8)
  header.writeUInt32LE(ACT_DIM, 12)
  header.writeUInt32LE(tiers.length, 16)
  const parts = [header]
  for (const t of tiers) {
    const th = Buffer.alloc(12)
    th.writeUInt32LE(t.h1, 0)
    th.writeUInt32LE(t.h2, 4)
    th.writeUInt32LE(t.outDim, 8)
    parts.push(th)
    parts.push(Buffer.from(t.weights.buffer, t.weights.byteOffset, t.weights.byteLength))
  }
  const tmp = `${filePath}.tmp`
  fs.writeFileSync(tmp, Buffer.concat(parts))
  fs.renameSync(tmp, filePath)

  const metaPath = filePath.replace(/\.bin$/, '.meta.json')
  fs.writeFileSync(
    metaPath,
    JSON.stringify(
      {
        version: 1,
        obsDim: OBS_DIM,
        actDim: ACT_DIM,
        trainedAt: new Date().toISOString(),
        aneChip: probe.arch ?? 'apple-silicon',
        note: statsNote,
        tiers: tiers.map((t, idx) => ({
          tier: idx,
          name: t.name,
          arch: [OBS_DIM, t.h1, ...(t.h2 > 0 ? [t.h2] : []), t.outDim],
          params: t.weights.length,
          ...(t.summary ?? {}),
        })),
      },
      null,
      2,
    ),
  )
}

class AneTrainer {
  constructor(h1, h2, outDim, bRollout, bTrain) {
    this.h1 = h1
    this.h2 = h2
    this.outDim = outDim
    this.bRollout = bRollout
    this.bTrain = bTrain
    this.closed = false
    this.proc = spawn(
      ANE_WORKER_PATH,
      ['--train', String(h1), String(h2), String(outDim), String(bRollout), String(bTrain)],
      { stdio: ['pipe', 'pipe', 'inherit'] },
    )
    this.chunks = []
    this.chunkBytes = 0
    this.waiter = null
    this.proc.stdout.on('data', (d) => {
      this.chunks.push(d)
      this.chunkBytes += d.length
      if (this.waiter && this.chunkBytes >= this.waiter.need) {
        const { need, resolve } = this.waiter
        this.waiter = null
        resolve(this.take(need))
      }
    })
  }

  take(need) {
    const all = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks)
    const head = all.subarray(0, need)
    const tail = all.subarray(need)
    this.chunks = tail.length > 0 ? [tail] : []
    this.chunkBytes = tail.length
    return head
  }

  readBytes(need) {
    if (this.chunkBytes >= need) return Promise.resolve(this.take(need))
    return new Promise((resolve) => {
      this.waiter = { need, resolve }
    })
  }

  async waitReady() {
    const hdr = await this.readBytes(8)
    if (hdr.readUInt32LE(0) !== 0x52454459) throw new Error('Bad ANE train handshake')
    this.nParams = hdr.readUInt32LE(4)
  }

  async init(seed) {
    const b = Buffer.allocUnsafe(8)
    b.writeUInt32LE(1, 0)
    b.writeUInt32LE(seed >>> 0, 4)
    this.proc.stdin.write(b)
    await this.readBytes(4)
  }

  async load(weights) {
    const b = Buffer.allocUnsafe(4 + weights.length * 4)
    b.writeUInt32LE(2, 0)
    Buffer.from(weights.buffer, weights.byteOffset, weights.byteLength).copy(b, 4)
    this.proc.stdin.write(b)
    await this.readBytes(4)
  }

  async rollout(obs, count) {
    const b = Buffer.allocUnsafe(8 + count * OBS_DIM * 4)
    b.writeUInt32LE(3, 0)
    b.writeUInt32LE(count, 4)
    Buffer.from(obs.buffer, obs.byteOffset, count * OBS_DIM * 4).copy(b, 8)
    this.proc.stdin.write(b)
    const res = await this.readBytes(count * this.outDim * 4)
    const out = new Float32Array(count * this.outDim)
    for (let i = 0; i < out.length; i++) out[i] = res.readFloatLE(i * 4)
    return out
  }

  async trainBC(obs, targets, weights, count, lr, wd = 1e-4) {
    const hdr = Buffer.allocUnsafe(16)
    hdr.writeUInt32LE(4, 0)
    hdr.writeUInt32LE(count, 4)
    hdr.writeFloatLE(lr, 8)
    hdr.writeFloatLE(wd, 12)
    this.proc.stdin.write(hdr)
    this.proc.stdin.write(Buffer.from(obs.buffer, obs.byteOffset, count * OBS_DIM * 4))
    this.proc.stdin.write(Buffer.from(targets.buffer, targets.byteOffset, count * ACT_DIM * 4))
    this.proc.stdin.write(Buffer.from(weights.buffer, weights.byteOffset, count * 4))
    const res = await this.readBytes(8)
    return { loss: res.readFloatLE(0), acc: res.readFloatLE(4) }
  }

  async trainPPO(obs, actions, oldLp, adv, ret, count, { lr, clipEps, vfCoef, entCoef, wd }) {
    const hdr = Buffer.allocUnsafe(28)
    hdr.writeUInt32LE(5, 0)
    hdr.writeUInt32LE(count, 4)
    hdr.writeFloatLE(lr, 8)
    hdr.writeFloatLE(clipEps, 12)
    hdr.writeFloatLE(vfCoef, 16)
    hdr.writeFloatLE(entCoef, 20)
    hdr.writeFloatLE(wd, 24)
    this.proc.stdin.write(hdr)
    this.proc.stdin.write(Buffer.from(obs.buffer, obs.byteOffset, count * OBS_DIM * 4))
    this.proc.stdin.write(Buffer.from(actions.buffer, actions.byteOffset, count * 4))
    this.proc.stdin.write(Buffer.from(oldLp.buffer, oldLp.byteOffset, count * 4))
    this.proc.stdin.write(Buffer.from(adv.buffer, adv.byteOffset, count * 4))
    this.proc.stdin.write(Buffer.from(ret.buffer, ret.byteOffset, count * 4))
    const res = await this.readBytes(12)
    return { piLoss: res.readFloatLE(0), vfLoss: res.readFloatLE(4), ent: res.readFloatLE(8) }
  }

  async exportWeights() {
    const b = Buffer.allocUnsafe(4)
    b.writeUInt32LE(6, 0)
    this.proc.stdin.write(b)
    const cntBuf = await this.readBytes(4)
    const cnt = cntBuf.readUInt32LE(0)
    const data = await this.readBytes(cnt * 4)
    const w = new Float32Array(cnt)
    for (let i = 0; i < cnt; i++) w[i] = data.readFloatLE(i * 4)
    return w
  }

  async close() {
    if (this.closed) return
    this.closed = true
    const exited = new Promise((resolve) => this.proc.once('exit', () => resolve()))
    try {
      const bye = Buffer.allocUnsafe(4)
      bye.writeUInt32LE(0xffffffff, 0)
      this.proc.stdin.end(bye)
    } catch {
      this.proc.kill()
    }
    await Promise.race([exited, new Promise((r) => setTimeout(r, 2000))])
  }
}

let activeTrainer = null
const onSig = async () => {
  if (activeTrainer) await activeTrainer.close()
  process.exit(130)
}
process.once('SIGINT', () => void onSig())
process.once('SIGTERM', () => void onSig())

function softmaxAction(logits, offset, rand, temp = 1.0) {
  let maxL = -Infinity
  for (let j = 0; j < ACT_DIM; j++) {
    const v = logits[offset + j] / temp
    if (v > maxL) maxL = v
  }
  let sum = 0
  const probs = new Float64Array(ACT_DIM)
  for (let j = 0; j < ACT_DIM; j++) {
    const e = Math.exp(logits[offset + j] / temp - maxL)
    probs[j] = e
    sum += e
  }
  let r = rand() * sum
  let act = 0
  for (let j = 0; j < ACT_DIM; j++) {
    r -= probs[j]
    if (r <= 0) {
      act = j
      break
    }
  }
  const p = Math.max(1e-8, probs[act] / sum)
  return { act, logProb: Math.log(p) }
}

function argmaxAction(logits, offset) {
  let best = 0
  let bestV = logits[offset]
  for (let j = 1; j < ACT_DIM; j++) {
    if (logits[offset + j] > bestV) {
      bestV = logits[offset + j]
      best = j
    }
  }
  return best
}

function copyTrackerState(dst, src) {
  dst.step = src.step
  dst.prevPitch = src.prevPitch
  dst.prevFx = src.prevFx
  dst.speed = src.speed
  dst.prevThrottle = src.prevThrottle
  dst.prevLean = src.prevLean
  dst.maxProgressX = src.maxProgressX
  dst.lastProgressCheckX = src.lastProgressCheckX
  dst.stuckSteps = src.stuckSteps
}

/** Ring-buffer replay pool for Self-Imitation Learning (winning & frontier breakthrough segments). */
class ReplayPool {
  constructor(capacity = 180000) {
    this.capacity = capacity
    this.obs = []
    this.act = []
    this.weight = []
    this.cursor = 0
  }

  addTrajectory(trajObs, trajAct, w = 1.0) {
    for (let i = 0; i < trajObs.length; i++) {
      if (this.obs.length < this.capacity) {
        this.obs.push(trajObs[i])
        this.act.push(trajAct[i])
        this.weight.push(w)
      } else {
        this.obs[this.cursor] = trajObs[i]
        this.act[this.cursor] = trajAct[i]
        this.weight[this.cursor] = w
        this.cursor = (this.cursor + 1) % this.capacity
      }
    }
  }

  sampleBatch(maxSamples, rand, labelSmooth = 0.01) {
    const n = Math.min(maxSamples, this.obs.length)
    const obs = new Float32Array(n * OBS_DIM)
    const tgt = new Float32Array(n * ACT_DIM)
    const sw = new Float32Array(n)
    const offVal = labelSmooth / (ACT_DIM - 1)
    for (let i = 0; i < n; i++) {
      const k = Math.floor(rand() * this.obs.length)
      obs.set(this.obs[k], i * OBS_DIM)
      tgt.fill(offVal, i * ACT_DIM, (i + 1) * ACT_DIM)
      tgt[i * ACT_DIM + this.act[k]] = 1 - labelSmooth
      sw[i] = this.weight[k]
    }
    return { n, obs, tgt, sw }
  }
}

/** Per-track Go-Explore archive: stores 50 progress-bucket checkpoints (0%..98%) + best full-run record. */
class TrackArchive {
  constructor(ab, level, track, league) {
    this.ab = ab
    this.level = level
    this.track = track
    this.league = league
    this.buckets = new Array(50).fill(null) // bucket b = floor(progF16 / 65536 * 50)
    this.maxBucket = 0
    this.bestStartProg = 0
    this.bestFinishSteps = Infinity
    this.finishesFromStart = 0
    this.totalRuns = 0
    this.loader = makeLoader(ab)
    this.loader.loadLevel(level, track)
  }

  tryStoreCheckpoint(bucket, physics, tracker, stepsFromStart, trajObs, trajAct) {
    if (bucket < 1 || bucket >= 50) return false
    const cur = this.buckets[bucket]
    if (cur !== null && cur.steps <= stepsFromStart) return false
    // Keep memory bounded: only store full concatenated trajectory (<= 3500 steps).
    const savedObs = trajObs.length > 3500 ? trajObs.slice(-3500) : trajObs.slice()
    const savedAct = trajAct.length > 3500 ? trajAct.slice(-3500) : trajAct.slice()
    if (cur === null) {
      const snap = new GamePhysics(this.loader, 'sim')
      snap.setMode(1)
      snap.setMotoLeague(this.league)
      snap.copyStateFrom(physics)
      const tr = new ObsTracker()
      copyTrackerState(tr, tracker)
      this.buckets[bucket] = { physics: snap, tracker: tr, steps: stepsFromStart, trajObs: savedObs, trajAct: savedAct }
      if (bucket > this.maxBucket) this.maxBucket = bucket
      return true
    }
    cur.physics.copyStateFrom(physics)
    copyTrackerState(cur.tracker, tracker)
    cur.steps = stepsFromStart
    cur.trajObs = savedObs
    cur.trajAct = savedAct
    return true
  }

  pickCheckpoint(rand) {
    const active = []
    for (let b = 1; b < 50; b++) {
      if (this.buckets[b] !== null) active.push(b)
    }
    if (active.length === 0) return null
    // Half the time spawn just before the current start-line bottleneck so we bridge start->frontier;
    // otherwise spawn near the furthest active frontier.
    const startB = Math.max(1, Math.floor((this.bestStartProg / 65536) * 50))
    if (rand() < 0.55) {
      const near = active.filter((b) => b >= Math.max(1, startB - 3) && b <= startB + 4)
      if (near.length > 0) return this.buckets[near[Math.floor(rand() * near.length)]]
    }
    const lo = Math.max(0, active.length - Math.max(2, Math.ceil(active.length * 0.4)))
    return this.buckets[active[lo + Math.floor(rand() * (active.length - lo))]]
  }
}

function seedHeuristicAnchorPool(pool, loadersAndTracks, seed) {
  const rand = mulberry32(seed)
  const tmpObs = new Float32Array(OBS_DIM)
  for (const { loader, level, track, league } of loadersAndTracks) {
    loader.loadLevel(level, track)
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(league)
    const ctrl = new HeuristicController(PROFILES.attack, 7.5)
    const tr = new ObsTracker()
    const epObs = []
    const epAct = []
    let fin = false
    let bestP = 0
    for (let s = 0; s < 2800; s++) {
      tr.extract(p, tmpObs, 0)
      const [t, l] = ctrl.decide(p)
      const ai = actionToIndex(t, l)
      if (s > 45 && rand() < 0.02) {
        const pert = Math.floor(rand() * ACT_DIM)
        const [pt, pl] = NEURAL_ACTIONS[pert]
        p.setInputDirection(pt, pl)
        tr.recordAction(pt, pl)
      } else {
        if (s >= 30) {
          epObs.push(Float32Array.from(tmpObs))
          epAct.push(ai)
        }
        tr.recordAction(t, l)
        p.setInputDirection(t, l)
      }
      const res = p.updatePhysics()
      p.syncRenderStateFromSimulation()
      bestP = Math.max(bestP, p.getRunProgressF16())
      if (res === 1 || res === 2) {
        fin = true
        break
      }
      if (res === 3 || res === 5 || ctrl.stuckTicks >= 2) break
    }
    const keep = fin ? epObs.length : Math.max(0, epObs.length - 20)
    if (keep >= 40 && (fin || bestP > 12000)) {
      pool.addTrajectory(epObs.slice(0, keep), epAct.slice(0, keep), fin ? 1.0 : 0.45)
    }
  }
}

async function evalTrackGreedy(trainer, ab, level, track, league, runs = 1) {
  const loader = makeLoader(ab)
  loader.loadLevel(level, track)
  const p = new GamePhysics(loader, 'sim')
  p.setMode(1)
  p.setMotoLeague(league)
  const obs = new Float32Array(OBS_DIM)
  let bestProg = 0
  let finishes = 0
  let bestSteps = Infinity
  for (let r = 0; r < runs; r++) {
    p.resetSmth(true)
    const tr = new ObsTracker()
    let maxP = 0
    let lastP = 0
    let stall = 0
    for (let s = 0; s < 3500; s++) {
      tr.extract(p, obs, 0)
      let act = 4
      if (tr.step > 30) {
        const out = await trainer.rollout(obs, 1)
        act = argmaxAction(out, 0)
      }
      const [t, l] = NEURAL_ACTIONS[act]
      tr.recordAction(t, l)
      p.setInputDirection(t, l)
      const res = p.updatePhysics()
      p.syncRenderStateFromSimulation()
      const prog = p.getRunProgressF16()
      if (prog > maxP) maxP = prog
      if (prog > lastP + 64) {
        lastP = prog
        stall = 0
      } else {
        stall++
      }
      if (res === 1 || res === 2) {
        finishes++
        maxP = 65536
        bestSteps = Math.min(bestSteps, s)
        break
      }
      if (res === 3 || res === 5 || stall > 280) break
    }
    bestProg = Math.max(bestProg, maxP)
  }
  return { finishes, bestProg, bestSteps }
}

/**
 * Trains one network tier for `durationMs` wall-clock ms on `archives` (with a shared `champPool`
 * + `anchorPool` so breakthroughs discovered by any run/tier help distill cleaner policies).
 */
async function trainGoExploreLoop({
  tierSpec,
  initWeights,
  archives,
  champPool,
  champ100PoolRef = null,
  anchorPool,
  durationMs,
  seed,
  evalTargets,
  labelSmooth,
  bcLr,
  ppoLr,
  entCoef,
  onCheckpoint,
}) {
  if (durationMs <= 0) return { weights: initWeights, summary: {} }
  const rand = mulberry32(seed)
  const B = 64
  const trainer = new AneTrainer(tierSpec.h1, tierSpec.h2, tierSpec.outDim, B, 128)
  activeTrainer = trainer
  await trainer.waitReady()
  await trainer.load(initWeights)

  const envs = []
  const obsBatch = new Float32Array(B * OBS_DIM)
  let bestWeights = Float32Array.from(initWeights)
  let bestScore = -Infinity

  const resetEnv = (e, useFrontier) => {
    const ar = archives[Math.floor(rand() * archives.length)]
    e.ar = ar
    e.loader.loadLevel(ar.level, ar.track)
    e.p.setMotoLeague(ar.league)
    const cp = useFrontier ? ar.pickCheckpoint(rand) : null
    if (cp !== null) {
      e.p.copyStateFrom(cp.physics)
      copyTrackerState(e.tracker, cp.tracker)
      e.fromStart = false
      e.startStep = cp.steps
      e.maxBucketSeen = Math.floor((e.p.getRunProgressF16() / 65536) * 50)
      e.trajObs = cp.trajObs.slice()
      e.trajAct = cp.trajAct.slice()
    } else {
      e.p.resetSmth(true)
      e.tracker.reset()
      e.fromStart = true
      e.startStep = 0
      e.maxBucketSeen = 0
      e.trajObs = []
      e.trajAct = []
    }
    e.prevFx = readPose(e.p).fx
    e.lastProg = e.p.getRunProgressF16()
    e.maxProg = e.lastProg
    e.stall = 0
    e.epSteps = 0
    e.macroLeft = 0
    e.macroAct = 4
    // Diversity of exploration temperatures & macro-burst rates across the 64 bikes.
    e.temp = e.idx < 16 ? 0.08 : e.idx < 40 ? 0.32 : 0.72
    e.macroP = e.idx < 20 ? 0.0 : e.idx < 48 ? 0.04 : 0.1
  }

  for (let i = 0; i < B; i++) {
    const ar = archives[i % archives.length]
    const loader = makeLoader(ar.ab)
    loader.loadLevel(ar.level, ar.track)
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(ar.league)
    const e = {
      idx: i,
      ar,
      loader,
      p,
      tracker: new ObsTracker(),
      fromStart: true,
      startStep: 0,
      maxBucketSeen: 0,
      prevFx: 0,
      lastProg: 0,
      maxProg: 0,
      stall: 0,
      epSteps: 0,
      macroLeft: 0,
      macroAct: 4,
      trajObs: [],
      trajAct: [],
      temp: 0.2,
      macroP: 0.02,
    }
    resetEnv(e, i >= 28)
    envs.push(e)
  }

  const startMs = performance.now()
  let lastLogMs = startMs
  let lastEvalMs = startMs
  let totalSteps = 0
  let totalRuns = 0
  let totalFinishes = 0
  let iter = 0
  const horizon = 128

  while (performance.now() - startMs < durationMs) {
    iter++
    // Pick one league for this iteration if archives have mixed leagues (GamePhysics league params are static).
    const activeLeague = archives[iter % archives.length].league
    envs[0].p.setMotoLeague(activeLeague)
    const leagueArchives = archives.filter((a) => a.league === activeLeague)
    const pickArchive = () => leagueArchives[Math.floor(rand() * leagueArchives.length)]

    for (const e of envs) {
      if (e.ar.league !== activeLeague) {
        e.ar = pickArchive()
        e.loader.loadLevel(e.ar.level, e.ar.track)
        resetEnv(e, e.idx >= 28)
      }
    }

    const total = B * horizon
    const bufObs = new Float32Array(total * OBS_DIM)
    const bufAct = new Uint32Array(total)
    const bufOldLp = new Float32Array(total)
    const bufVal = new Float32Array(total)
    const bufRew = new Float32Array(total)
    const bufDone = new Uint8Array(total)

    for (let t = 0; t < horizon; t++) {
      for (let i = 0; i < B; i++) {
        envs[i].tracker.extract(envs[i].p, obsBatch, i * OBS_DIM)
      }
      const out = await trainer.rollout(obsBatch, B)
      totalSteps += B

      for (let i = 0; i < B; i++) {
        const e = envs[i]
        const idx = t * B + i
        bufObs.set(obsBatch.subarray(i * OBS_DIM, (i + 1) * OBS_DIM), idx * OBS_DIM)

        let act = 4
        let logProb = 0
        if (e.tracker.step <= 30) {
          act = 4
          logProb = 0
        } else if (e.macroLeft > 0) {
          act = e.macroAct
          e.macroLeft--
          const sm = softmaxAction(out, i * tierSpec.outDim, rand, 1.0)
          logProb = sm.logProb
        } else if (e.macroP > 0 && rand() < e.macroP) {
          e.macroAct = Math.floor(rand() * ACT_DIM)
          e.macroLeft = 2 + Math.floor(rand() * 5)
          act = e.macroAct
          logProb = -Math.log(ACT_DIM)
        } else {
          const sm = softmaxAction(out, i * tierSpec.outDim, rand, e.temp)
          act = sm.act
          logProb = sm.logProb
        }

        bufAct[idx] = act
        bufOldLp[idx] = logProb
        bufVal[idx] = tierSpec.outDim === 10 ? out[i * 10 + 9] : 0

        if (e.tracker.step > 30) {
          e.trajObs.push(Float32Array.from(obsBatch.subarray(i * OBS_DIM, (i + 1) * OBS_DIM)))
          e.trajAct.push(act)
        }

        const [th, le] = NEURAL_ACTIONS[act]
        e.tracker.recordAction(th, le)
        e.p.setInputDirection(th, le)
        const res = e.p.updatePhysics()
        e.p.syncRenderStateFromSimulation()
        e.epSteps++

        const pose = readPose(e.p)
        const dx = pose.fx - e.prevFx
        e.prevFx = pose.fx
        let rew = Math.max(-0.15, Math.min(0.65, dx * 0.08)) + 0.0012 * Math.max(0, pose.vx)

        const prog = e.p.getRunProgressF16()
        if (prog > e.maxProg) e.maxProg = prog
        if (prog > e.lastProg + 48) {
          e.lastProg = prog
          e.stall = 0
        } else {
          e.stall++
        }

        // Go-Explore frontier bucket capture (stores full concatenated 0% -> bucket trajectory!)
        const bucket = Math.min(49, Math.floor((prog / 65536) * 50))
        const absSteps = e.startStep + e.epSteps
        if (res !== 3 && res !== 5 && bucket > e.maxBucketSeen) {
          const stored = e.ar.tryStoreCheckpoint(bucket, e.p, e.tracker, absSteps, e.trajObs, e.trajAct)
          if (stored) rew += 0.75
          e.maxBucketSeen = bucket
        }

        let done = false
        if (res === 1 || res === 2) {
          rew += 8.0 + 4.0 * Math.max(0, 1 - absSteps / 2200)
          done = true
          totalFinishes++
          const isFaster = absSteps < e.ar.bestFinishSteps
          if (isFaster) e.ar.bestFinishSteps = absSteps
          if (e.fromStart) {
            e.ar.finishesFromStart++
            e.ar.bestStartProg = 65536
          }
          // Full concatenated 0% -> 100% trajectory (even when assembled via checkpoint!)
          champPool.addTrajectory(e.trajObs, e.trajAct, e.fromStart ? (isFaster ? 3.5 : 2.5) : 2.2)
        } else if (res === 3 || res === 5) {
          rew -= 2.2
          done = true
          if (e.fromStart && e.maxProg > e.ar.bestStartProg) {
            e.ar.bestStartProg = e.maxProg
            if (e.trajObs.length > 35) {
              champPool.addTrajectory(e.trajObs.slice(0, e.trajObs.length - 22), e.trajAct.slice(0, e.trajObs.length - 22), 1.4)
            }
          }
        } else if (e.stall > 260 || absSteps > 3400) {
          rew -= 0.8
          done = true
          if (e.fromStart && e.maxProg > e.ar.bestStartProg) {
            e.ar.bestStartProg = e.maxProg
            if (e.trajObs.length > 35) {
              champPool.addTrajectory(e.trajObs.slice(0, e.trajObs.length - 30), e.trajAct.slice(0, e.trajObs.length - 30), 1.2)
            }
          }
        }

        bufRew[idx] = rew
        bufDone[idx] = done ? 1 : 0

        if (done) {
          totalRuns++
          e.ar.totalRuns++
          resetEnv(e, e.idx >= 32)
        }
      }
    }

    // Bootstrap & GAE
    for (let i = 0; i < B; i++) {
      const tmpT = new ObsTracker()
      copyTrackerState(tmpT, envs[i].tracker)
      tmpT.extract(envs[i].p, obsBatch, i * OBS_DIM)
    }
    const nextOut = await trainer.rollout(obsBatch, B)
    const bufAdv = new Float32Array(total)
    const bufRet = new Float32Array(total)
    const gamma = 0.99
    const lam = 0.95
    for (let i = 0; i < B; i++) {
      let gae = 0
      let nextV = tierSpec.outDim === 10 ? nextOut[i * 10 + 9] : 0
      for (let t = horizon - 1; t >= 0; t--) {
        const idx = t * B + i
        const nonTerm = bufDone[idx] ? 0 : 1
        const delta = bufRew[idx] + gamma * nextV * nonTerm - bufVal[idx]
        gae = delta + gamma * lam * nonTerm * gae
        bufAdv[idx] = gae
        bufRet[idx] = gae + bufVal[idx]
        nextV = bufVal[idx]
      }
    }
    let mean = 0
    for (let i = 0; i < total; i++) mean += bufAdv[i]
    mean /= total
    let sq = 0
    for (let i = 0; i < total; i++) {
      const d = bufAdv[i] - mean
      sq += d * d
    }
    const std = Math.sqrt(sq / total) + 1e-8
    for (let i = 0; i < total; i++) bufAdv[i] = (bufAdv[i] - mean) / std

    // 1. PPO step on live ANE rollouts
    const pIdx = new Int32Array(total)
    for (let i = 0; i < total; i++) pIdx[i] = i
    for (let i = total - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[pIdx[i], pIdx[j]] = [pIdx[j], pIdx[i]]
    }
    const sObs = new Float32Array(total * OBS_DIM)
    const sAct = new Uint32Array(total)
    const sLp = new Float32Array(total)
    const sAdv = new Float32Array(total)
    const sRet = new Float32Array(total)
    for (let i = 0; i < total; i++) {
      const k = pIdx[i]
      sObs.set(bufObs.subarray(k * OBS_DIM, (k + 1) * OBS_DIM), i * OBS_DIM)
      sAct[i] = bufAct[k]
      sLp[i] = bufOldLp[k]
      sAdv[i] = bufAdv[k]
      sRet[i] = bufRet[k]
    }
    await trainer.trainPPO(sObs, sAct, sLp, sAdv, sRet, total, {
      lr: ppoLr,
      clipEps: 0.15,
      vfCoef: 0.5,
      entCoef,
      wd: 1e-4,
    })

    // 2. Self-Imitation + Anchor BC step on ANE (locks in full 0% -> 100% breakthroughs!)
    if (champPool.obs.length >= 256) {
      const cBatch = champPool.sampleBatch(4096, rand, labelSmooth)
      await trainer.trainBC(cBatch.obs, cBatch.tgt, cBatch.sw, cBatch.n, bcLr, 1e-4)
    }
    if (champ100PoolRef !== null && champ100PoolRef.obs.length >= 256 && iter % 2 === 1) {
      const p1Batch = champ100PoolRef.sampleBatch(1536, rand, labelSmooth)
      await trainer.trainBC(p1Batch.obs, p1Batch.tgt, p1Batch.sw, p1Batch.n, bcLr * 0.8, 1e-4)
    }
    if (anchorPool !== null && anchorPool.obs.length >= 256 && iter % 2 === 0) {
      const aBatch = anchorPool.sampleBatch(1536, rand, labelSmooth)
      await trainer.trainBC(aBatch.obs, aBatch.tgt, aBatch.sw, aBatch.n, bcLr * 0.5, 1e-4)
    }

    const now = performance.now()
    if (now - lastEvalMs >= Math.min(25000, Math.max(8000, durationMs / 6)) || now - startMs >= durationMs) {
      lastEvalMs = now
      let evalFins = 0
      let evalProg = 0
      let evalSteps = 0
      for (const et of evalTargets) {
        const r = await evalTrackGreedy(trainer, et.ab, et.level, et.track, et.league, 1)
        if (r.finishes > 0) {
          evalFins++
          evalSteps += r.bestSteps
        }
        evalProg += r.bestProg / 65536
      }
      evalProg /= evalTargets.length
      const score = evalFins * 10 + evalProg * 2 - evalSteps * 1e-4
      if (score >= bestScore) {
        bestScore = score
        bestWeights = await trainer.exportWeights()
        onCheckpoint?.(bestWeights, { evalFins, evalTotal: evalTargets.length, evalProg, evalSteps })
      }
      const elapsedS = (now - startMs) / 1000
      const maxBucketPct = Math.max(...archives.map((a) => (a.maxBucket + 1) * 2))
      const startFinishes = archives.reduce((s, a) => s + a.finishesFromStart, 0)
      console.log(
        `  [${tierSpec.name} ${elapsedS.toFixed(0)}s/${(durationMs / 1000).toFixed(0)}s] steps/s=${Math.round(totalSteps / elapsedS)} runs=${totalRuns} fins(all/start)=${totalFinishes}/${startFinishes} frontier=${maxBucketPct}% | greedy=${evalFins}/${evalTargets.length} prog=${(evalProg * 100).toFixed(1)}% (best=${bestScore.toFixed(2)})`,
      )
      lastLogMs = now
    } else if (now - lastLogMs >= 15000) {
      lastLogMs = now
      const elapsedS = (now - startMs) / 1000
      const maxBucketPct = Math.max(...archives.map((a) => (a.maxBucket + 1) * 2))
      const startFinishes = archives.reduce((s, a) => s + a.finishesFromStart, 0)
      console.log(
        `  [${tierSpec.name} ${elapsedS.toFixed(0)}s/${(durationMs / 1000).toFixed(0)}s] steps/s=${Math.round(totalSteps / elapsedS)} runs=${totalRuns} fins(all/start)=${totalFinishes}/${startFinishes} frontier=${maxBucketPct}%`,
      )
    }
  }

  await trainer.load(bestWeights)
  const finalEv = { evalFins: 0, evalTotal: evalTargets.length, evalProg: 0, evalSteps: 0 }
  for (const et of evalTargets) {
    const r = await evalTrackGreedy(trainer, et.ab, et.level, et.track, et.league, 1)
    if (r.finishes > 0) {
      finalEv.evalFins++
      finalEv.evalSteps += r.bestSteps
    }
    finalEv.evalProg += r.bestProg / 65536
  }
  finalEv.evalProg /= evalTargets.length
  await trainer.close()
  activeTrainer = null
  return { weights: bestWeights, summary: finalEv }
}

// ---------------------------------------------------------------------------
// Main: load existing weights (unless --fresh), seed anchors, run Phase 1 & 2
// ---------------------------------------------------------------------------
const TIER_META = [
  { name: 'Rookie', h1: 32, h2: 0, outDim: 9, labelSmooth: 0.08, bcLr: 8e-4, ppoLr: 5e-5, entCoef: 0.015 },
  { name: 'Club', h1: 64, h2: 64, outDim: 9, labelSmooth: 0.03, bcLr: 6e-4, ppoLr: 5e-5, entCoef: 0.008 },
  { name: 'Pro', h1: 128, h2: 128, outDim: 9, labelSmooth: 0.01, bcLr: 5e-4, ppoLr: 4e-5, entCoef: 0.005 },
  { name: 'Apex', h1: 192, h2: 192, outDim: 10, labelSmooth: 0.005, bcLr: 4e-4, ppoLr: 4e-5, entCoef: 0.004 },
]

let tiers
if (!values.fresh && fs.existsSync(OUT_PATH)) {
  const loaded = loadAneb(OUT_PATH)
  tiers = TIER_META.map((m, idx) => ({ ...m, weights: loaded[idx].weights, summary: {} }))
  console.log(`[campaign] Loaded existing weights from ${path.relative(repoRoot, OUT_PATH)}`)
} else {
  // Fallback: initialize fresh via AneTrainer
  tiers = []
  for (let i = 0; i < TIER_META.length; i++) {
    const m = TIER_META[i]
    const tr = new AneTrainer(m.h1, m.h2, m.outDim, 64, 128)
    await tr.waitReady()
    await tr.init(5000 + i * 111)
    const w = await tr.exportWeights()
    await tr.close()
    tiers.push({ ...m, weights: w, summary: {} })
  }
}

console.log('[campaign] Seeding multi-pack heuristic anchor pool...')
const anchorPool = new ReplayPool(220000)
const vanillaLoader = makeLoader(vanillaAB)
const altLoader = makeLoader(altAB)
const anchorSpecs = []
for (let lv = 0; lv <= 2; lv++) {
  for (let tr = 0; tr < 10; tr++) {
    // Skip L2 T7 ("100%") in heuristic anchor pool because Heuristic fails at 9.3% there.
    if (!(lv === 2 && tr === 7)) anchorSpecs.push({ loader: vanillaLoader, level: lv, track: tr, league: 2 })
    if (tr % 2 === 0) anchorSpecs.push({ loader: altLoader, level: lv, track: tr, league: 2 })
  }
}
seedHeuristicAnchorPool(anchorPool, anchorSpecs, 2026)
console.log(`[campaign] Anchor pool ready (${anchorPool.obs.length} samples)`)

const champ100Pool = new ReplayPool(120000)
const eval100 = [{ ab: vanillaAB, level: 2, track: 7, league: 2 }]

if (PHASE1_MS > 0) {
  console.log(`\n=== PHASE 1: ${(PHASE1_MS / 60000).toFixed(2)} min real-time training on "100%" (vanilla L2 T7, 220cc) ===`)
  const archives100 = [new TrackArchive(vanillaAB, 2, 7, 2)]
  // Budget shares: Apex discovers & masters first (55%), Pro (23%), Club (14%), Rookie (8%)
  const shares = [
    { idx: 3, frac: 0.55 },
    { idx: 2, frac: 0.23 },
    { idx: 1, frac: 0.14 },
    { idx: 0, frac: 0.08 },
  ]
  for (const { idx, frac } of shares) {
    const t = tiers[idx]
    const res = await trainGoExploreLoop({
      tierSpec: t,
      initWeights: t.weights,
      archives: archives100,
      champPool: champ100Pool,
      anchorPool: idx === 3 ? null : anchorPool,
      durationMs: PHASE1_MS * frac,
      seed: 9000 + idx * 31,
      evalTargets: eval100,
      labelSmooth: t.labelSmooth,
      bcLr: t.bcLr,
      ppoLr: t.ppoLr,
      entCoef: t.entCoef,
      onCheckpoint: (w, sum) => {
        t.weights = w
        t.summary = sum
        saveAnebAtomic(OUT_PATH, tiers, 'phase1-100%-checkpoint')
      },
    })
    t.weights = res.weights
    t.summary = res.summary
    saveAnebAtomic(OUT_PATH, tiers, 'phase1-100%')
  }
}

if (PHASE2_MS > 0) {
  console.log(`\n=== PHASE 2: ${(PHASE2_MS / 60000).toFixed(2)} min real-time training across vanilla campaign (levels.mrg, 30 tracks) ===`)
  const champVanillaPool = new ReplayPool(220000)
  // Seed champVanillaPool with discovered 100% breakthroughs too so 100% mastery never regresses!
  if (champ100Pool.obs.length > 0) {
    champVanillaPool.addTrajectory(champ100Pool.obs, champ100Pool.act, 1.5)
  }

  // Build archives across all 30 vanilla tracks (emphasizing 220cc + Medium/Pro + leagues 1 & 3)
  const vanillaArchives = []
  for (let lv = 0; lv <= 2; lv++) {
    for (let tr = 0; tr < 10; tr++) {
      vanillaArchives.push(new TrackArchive(vanillaAB, lv, tr, 2))
      if (lv >= 1) vanillaArchives.push(new TrackArchive(vanillaAB, lv, tr, 1))
      if (lv === 2) vanillaArchives.push(new TrackArchive(vanillaAB, lv, tr, 3))
    }
  }
  const evalVanilla = [
    { ab: vanillaAB, level: 0, track: 2, league: 2 }, // E2 Slope
    { ab: vanillaAB, level: 1, track: 2, league: 2 }, // M2 Downhill
    { ab: vanillaAB, level: 2, track: 0, league: 2 }, // P0 Floorboards
    { ab: vanillaAB, level: 2, track: 2, league: 2 }, // P2 Dantes Peak
    { ab: vanillaAB, level: 2, track: 5, league: 2 }, // P5 Liberty
    { ab: vanillaAB, level: 2, track: 7, league: 2 }, // P7 100%
  ]

  // Train Apex (45%), Pro (25%), Club (18%), Rookie (12%) across the full vanilla campaign
  const shares = [
    { idx: 3, frac: 0.45 },
    { idx: 2, frac: 0.25 },
    { idx: 1, frac: 0.18 },
    { idx: 0, frac: 0.12 },
  ]
  for (const { idx, frac } of shares) {
    const t = tiers[idx]
    const tierArchives =
      idx === 0
        ? vanillaArchives.filter((a) => a.level <= 1)
        : idx === 1
          ? vanillaArchives.filter((a) => a.level <= 2 && a.league === 2)
          : vanillaArchives
    const res = await trainGoExploreLoop({
      tierSpec: t,
      initWeights: t.weights,
      archives: tierArchives,
      champPool: champVanillaPool,
      champ100PoolRef: champ100Pool,
      anchorPool,
      durationMs: PHASE2_MS * frac,
      seed: 15000 + idx * 43,
      evalTargets: evalVanilla,
      labelSmooth: t.labelSmooth,
      bcLr: t.bcLr,
      ppoLr: t.ppoLr,
      entCoef: t.entCoef,
      onCheckpoint: (w, sum) => {
        t.weights = w
        t.summary = sum
        saveAnebAtomic(OUT_PATH, tiers, 'phase2-vanilla-checkpoint')
      },
    })
    t.weights = res.weights
    t.summary = res.summary
    saveAnebAtomic(OUT_PATH, tiers, 'phase2-vanilla')
  }
}

console.log(`\n[campaign] Complete! Saved ${path.relative(repoRoot, OUT_PATH)}`)
