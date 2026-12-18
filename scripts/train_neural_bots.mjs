#!/usr/bin/env node
// Trains 4 tiers of neural bots (Rookie, Club, Pro, Apex) using Apple Neural Engine (ane-native)
// via DAgger (imitation + recovery) and PPO (reinforcement learning) across Gravity Defied tracks.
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
    quick: { type: 'boolean', default: false },
    out: { type: 'string', default: ANE_WEIGHTS_PATH },
  },
})

const QUICK = values.quick
const OUT_PATH = path.resolve(repoRoot, values.out)
const PACKS = ['src/assets/levels.mrg', 'src/assets/alt-career.mrg']

const probe = probeAne()
if (!probe.available && !fs.existsSync(ANE_WORKER_PATH)) {
  console.error(`[train] ANE worker missing: ${ANE_WORKER_PATH}. Run: npm run ane:build`)
  process.exit(1)
}

const packBuffers = PACKS.map((rel) => {
  const b = fs.readFileSync(path.join(repoRoot, rel))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
})

function makeLoader(packIdx) {
  return new LevelLoader(new FileStream(packBuffers[packIdx].slice(0)))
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

class AneTrainer {
  constructor(h1, h2, outDim, bRollout, bTrain) {
    this.h1 = h1
    this.h2 = h2
    this.outDim = outDim
    this.bRollout = bRollout
    this.bTrain = bTrain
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
    const magic = hdr.readUInt32LE(0)
    const nParams = hdr.readUInt32LE(4)
    if (magic !== 0x52454459) throw new Error('Bad ANE train handshake')
    this.nParams = nParams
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

function addSample(buf, obs, targetIdx, weight, smooth = 0.03) {
  buf.obs.push(Float32Array.from(obs))
  const tgt = new Float32Array(ACT_DIM)
  const offVal = smooth / (ACT_DIM - 1)
  tgt.fill(offVal)
  tgt[targetIdx] = 1 - smooth
  buf.targets.push(tgt)
  buf.weights.push(weight)
}

function collectExpertData(loaders, { seed }) {
  const rand = mulberry32(seed)
  const rookieBuf = { obs: [], targets: [], weights: [] }
  const clubBuf = { obs: [], targets: [], weights: [] }
  const proBuf = { obs: [], targets: [], weights: [] }
  const tmpObs = new Float32Array(OBS_DIM)

  const recordRun = (buf, loader, level, track, league, profile, labelSmooth, weightMul) => {
    loader.loadLevel(level, track)
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(league)
    const ctrl = new HeuristicController(profile, 7.5)
    const tracker = new ObsTracker()
    const epObs = []
    const epAct = []
    let finished = false
    let bestProg = 0
    const maxSteps = level === 0 ? 1800 : level === 1 ? 2600 : 3200
    for (let step = 0; step < maxSteps; step++) {
      tracker.extract(p, tmpObs, 0)
      const [t, l] = ctrl.decide(p)
      const actIdx = actionToIndex(t, l)
      if (step > 45 && rand() < 0.025) {
        const pert = Math.floor(rand() * ACT_DIM)
        const [pt, pl] = NEURAL_ACTIONS[pert]
        p.setInputDirection(pt, pl)
        tracker.recordAction(pt, pl)
      } else {
        if (step >= 30) {
          epObs.push(Float32Array.from(tmpObs))
          epAct.push(actIdx)
        }
        tracker.recordAction(t, l)
        p.setInputDirection(t, l)
      }
      const res = p.updatePhysics()
      p.syncRenderStateFromSimulation()
      bestProg = Math.max(bestProg, p.getRunProgressF16())
      if (res === 1 || res === 2) {
        finished = true
        break
      }
      if (res === 3 || res === 5 || ctrl.stuckTicks >= 2) break
    }
    const keepN = finished ? epObs.length : Math.max(0, epObs.length - 18)
    if (keepN >= 40 && (finished || bestProg > 12000)) {
      const w = (finished ? 1.2 : 0.7) * weightMul
      for (let i = 0; i < keepN; i++) addSample(buf, epObs[i], epAct[i], w, labelSmooth)
    }
  }

  const rookieProfile = { ...PROFILES.attack, speedCap: 38 }
  const clubProfile = { ...PROFILES.attack, speedCap: 52 }
  const proProfile = { ...PROFILES.attack, speedCap: 66 }
  const apexProfile = PROFILES.attack

  for (let packIdx = 0; packIdx < loaders.length; packIdx++) {
    const loader = loaders[packIdx]
    for (let level = 0; level <= 2; level++) {
      const nTracks = loader.levelNames[level].length
      for (let track = 0; track < nTracks; track++) {
        for (const league of [0, 1, 2, 3]) {
          recordRun(proBuf, loader, level, track, league, apexProfile, 0.01, 1.0)
          if (level <= 1 || league === 2) recordRun(clubBuf, loader, level, track, league, clubProfile, 0.04, 1.0)
          if (level === 0 && (league === 1 || league === 2)) recordRun(rookieBuf, loader, level, track, league, rookieProfile, 0.1, 1.0)
        }
      }
    }
  }
  return { rookieBuf, clubBuf, proBuf, rookieProfile, clubProfile, proProfile, apexProfile }
}

function packDataset(buf, rand) {
  const n = buf.obs.length
  const idx = new Int32Array(n)
  for (let i = 0; i < n; i++) idx[i] = i
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[idx[i], idx[j]] = [idx[j], idx[i]]
  }
  const obs = new Float32Array(n * OBS_DIM)
  const targets = new Float32Array(n * ACT_DIM)
  const weights = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const k = idx[i]
    obs.set(buf.obs[k], i * OBS_DIM)
    targets.set(buf.targets[k], i * ACT_DIM)
    weights[i] = buf.weights[k]
  }
  return { n, obs, targets, weights }
}

async function runDaggerRound(trainer, buf, { maxLevel, leagues, expertProfile, seed, epsExpert, stepsPerEnv, labelSmooth }) {
  const rand = mulberry32(seed)
  const B = trainer.bRollout
  const envs = []
  const obsBatch = new Float32Array(B * OBS_DIM)
  const league = leagues[Math.floor(rand() * leagues.length)]

  for (let i = 0; i < B; i++) {
    const loader = makeLoader(i % packBuffers.length)
    const level = Math.floor(rand() * (maxLevel + 1))
    const track = Math.floor(rand() * loader.levelNames[level].length)
    loader.loadLevel(level, track)
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(league)
    envs.push({
      loader,
      level,
      track,
      p,
      tracker: new ObsTracker(),
      expert: new HeuristicController(expertProfile, 7.5),
      lastProg: 0,
      stall: 0,
    })
  }

  let added = 0
  for (let step = 0; step < stepsPerEnv; step++) {
    for (let i = 0; i < B; i++) {
      envs[i].tracker.extract(envs[i].p, obsBatch, i * OBS_DIM)
    }
    const out = await trainer.rollout(obsBatch, B)
    for (let i = 0; i < B; i++) {
      const e = envs[i]
      const [et, el] = e.expert.decide(e.p)
      const expIdx = actionToIndex(et, el)
      const greedyIdx = argmaxAction(out, i * trainer.outDim)
      const polIdx = e.tracker.step <= 30 ? 4 : rand() < epsExpert ? expIdx : softmaxAction(out, i * trainer.outDim, rand, 0.2).act

      if (e.tracker.step > 30) {
        const w = greedyIdx !== expIdx ? 3.0 : 1.5
        addSample(buf, obsBatch.subarray(i * OBS_DIM, (i + 1) * OBS_DIM), expIdx, w, labelSmooth)
        added++
      }

      const [t, l] = NEURAL_ACTIONS[polIdx]
      e.tracker.recordAction(t, l)
      e.p.setInputDirection(t, l)
      const res = e.p.updatePhysics()
      e.p.syncRenderStateFromSimulation()
      const prog = e.p.getRunProgressF16()
      if (prog > e.lastProg + 16) {
        e.lastProg = prog
        e.stall = 0
      } else {
        e.stall++
      }

      if (res === 1 || res === 2 || res === 3 || res === 5 || e.stall > 200) {
        e.level = Math.floor(rand() * (maxLevel + 1))
        e.track = Math.floor(rand() * e.loader.levelNames[e.level].length)
        e.loader.loadLevel(e.level, e.track)
        e.p.resetSmth(true)
        e.tracker.reset()
        e.expert.reset()
        e.lastProg = 0
        e.stall = 0
      }
    }
  }
  return added
}

async function evalSuite(trainer, loaders, league = 2) {
  const tracks = [
    [0, 0, 2],
    [0, 1, 2],
    [0, 2, 2],
    [1, 0, 2],
    [1, 1, 2],
    [1, 2, 2],
  ]
  const obs = new Float32Array(OBS_DIM)
  let finishes = 0
  let totalProg = 0
  let finishStepsSum = 0

  for (const [packIdx, level, track] of tracks) {
    const loader = loaders[packIdx]
    loader.loadLevel(level, track)
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(league)
    const tracker = new ObsTracker()
    let bestProg = 0
    let fin = false
    let finStep = 0
    for (let step = 0; step < 3000; step++) {
      tracker.extract(p, obs, 0)
      let act = 4
      if (tracker.step > 30) {
        const out = await trainer.rollout(obs, 1)
        act = argmaxAction(out, 0)
      }
      const [t, l] = NEURAL_ACTIONS[act]
      tracker.recordAction(t, l)
      p.setInputDirection(t, l)
      const res = p.updatePhysics()
      p.syncRenderStateFromSimulation()
      bestProg = Math.max(bestProg, p.getRunProgressF16())
      if (res === 1 || res === 2) {
        fin = true
        finStep = step
        break
      }
      if (res === 3 || res === 5 || tracker.stuckSteps >= 2) break
    }
    if (fin) {
      finishes++
      bestProg = 65536
      finishStepsSum += finStep
    }
    totalProg += bestProg / 65536
  }
  return { finishes, meanProg: totalProg / tracks.length, finishStepsSum }
}

async function runPpoFineTune(trainer, loaders, { iters, horizon, leagues, seed, lr, entCoef, evalEvery }) {
  const rand = mulberry32(seed)
  const B = trainer.bRollout
  const envs = []
  const obsBatch = new Float32Array(B * OBS_DIM)

  const pickLevel = () => {
    const r = rand()
    return r < 0.2 ? 0 : r < 0.6 ? 1 : 2
  }

  const initLeague = leagues[0]
  for (let i = 0; i < B; i++) {
    const loader = makeLoader(i % packBuffers.length)
    const level = pickLevel()
    const track = Math.floor(rand() * loader.levelNames[level].length)
    loader.loadLevel(level, track)
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(initLeague)
    envs.push({
      loader,
      level,
      track,
      p,
      tracker: new ObsTracker(),
      prevFx: readPose(p).fx,
      lastProg: 0,
      stall: 0,
      epSteps: 0,
    })
  }

  let bestScore = -Infinity
  let bestWeights = await trainer.exportWeights()

  for (let it = 0; it < iters; it++) {
    const league = leagues[it % leagues.length]
    envs[0].p.setMotoLeague(league)
    // Re-sync reset state when league changes across iterations.
    for (const e of envs) {
      e.p.resetSmth(true)
      e.tracker.reset()
      e.prevFx = readPose(e.p).fx
      e.lastProg = 0
      e.stall = 0
      e.epSteps = 0
    }

    const total = B * horizon
    const bufObs = new Float32Array(total * OBS_DIM)
    const bufAct = new Uint32Array(total)
    const bufOldLp = new Float32Array(total)
    const bufVal = new Float32Array(total)
    const bufRew = new Float32Array(total)
    const bufDone = new Uint8Array(total)

    let epFin = 0
    let epCrash = 0
    for (let t = 0; t < horizon; t++) {
      for (let i = 0; i < B; i++) {
        envs[i].tracker.extract(envs[i].p, obsBatch, i * OBS_DIM)
      }
      const out = await trainer.rollout(obsBatch, B)
      for (let i = 0; i < B; i++) {
        const e = envs[i]
        const idx = t * B + i
        bufObs.set(obsBatch.subarray(i * OBS_DIM, (i + 1) * OBS_DIM), idx * OBS_DIM)
        const { act, logProb } = softmaxAction(out, i * trainer.outDim, rand, 1.0)
        bufAct[idx] = act
        bufOldLp[idx] = logProb
        bufVal[idx] = trainer.outDim === 10 ? out[i * 10 + 9] : 0

        const [th, le] = e.tracker.step <= 30 ? [0, 0] : NEURAL_ACTIONS[act]
        e.tracker.recordAction(th, le)
        e.p.setInputDirection(th, le)
        const res = e.p.updatePhysics()
        e.p.syncRenderStateFromSimulation()
        e.epSteps++

        const pose = readPose(e.p)
        const dx = pose.fx - e.prevFx
        e.prevFx = pose.fx
        let rew = Math.max(-0.2, Math.min(0.6, dx * 0.08)) + 0.0015 * Math.max(0, pose.vx)
        const prog = e.p.getRunProgressF16()
        if (prog > e.lastProg + 16) {
          e.lastProg = prog
          e.stall = 0
        } else {
          e.stall++
        }

        let done = false
        if (res === 1 || res === 2) {
          rew += 6.0 + 3.0 * Math.max(0, 1 - e.epSteps / 2000)
          done = true
          epFin++
        } else if (res === 3 || res === 5) {
          rew -= 2.5
          done = true
          epCrash++
        } else if (e.stall > 200 || e.epSteps > 2800) {
          rew -= 1.0
          done = true
        }
        bufRew[idx] = rew
        bufDone[idx] = done ? 1 : 0

        if (done) {
          e.level = pickLevel()
          e.track = Math.floor(rand() * e.loader.levelNames[e.level].length)
          e.loader.loadLevel(e.level, e.track)
          e.p.resetSmth(true)
          e.tracker.reset()
          e.prevFx = readPose(e.p).fx
          e.lastProg = 0
          e.stall = 0
          e.epSteps = 0
        }
      }
    }

    for (let i = 0; i < B; i++) {
      const e = envs[i]
      const tmpT = new ObsTracker()
      tmpT.prevPitch = e.tracker.prevPitch
      tmpT.prevFx = e.tracker.prevFx
      tmpT.speed = e.tracker.speed
      tmpT.prevThrottle = e.tracker.prevThrottle
      tmpT.prevLean = e.tracker.prevLean
      tmpT.extract(e.p, obsBatch, i * OBS_DIM)
    }
    const nextOut = await trainer.rollout(obsBatch, B)
    const bufAdv = new Float32Array(total)
    const bufRet = new Float32Array(total)
    const gamma = 0.99
    const lam = 0.95

    for (let i = 0; i < B; i++) {
      let gae = 0
      let nextV = trainer.outDim === 10 ? nextOut[i * 10 + 9] : 0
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

    // Normalize advantages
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

    // Shuffle and run 2 PPO epochs on ANE
    const idx = new Int32Array(total)
    for (let i = 0; i < total; i++) idx[i] = i
    const sObs = new Float32Array(total * OBS_DIM)
    const sAct = new Uint32Array(total)
    const sLp = new Float32Array(total)
    const sAdv = new Float32Array(total)
    const sRet = new Float32Array(total)

    const ppoEpochs = 2
    let stats = { piLoss: 0, vfLoss: 0, ent: 0 }
    for (let ep = 0; ep < ppoEpochs; ep++) {
      for (let i = total - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        ;[idx[i], idx[j]] = [idx[j], idx[i]]
      }
      for (let i = 0; i < total; i++) {
        const k = idx[i]
        sObs.set(bufObs.subarray(k * OBS_DIM, (k + 1) * OBS_DIM), i * OBS_DIM)
        sAct[i] = bufAct[k]
        sLp[i] = bufOldLp[k]
        sAdv[i] = bufAdv[k]
        sRet[i] = bufRet[k]
      }
      stats = await trainer.trainPPO(sObs, sAct, sLp, sAdv, sRet, total, {
        lr: it < 3 && trainer.outDim === 10 ? lr * 0.2 : lr,
        clipEps: 0.15,
        vfCoef: 0.5,
        entCoef,
        wd: 1e-4,
      })
    }

    if ((it + 1) % evalEvery === 0 || it === iters - 1) {
      const ev = await evalSuite(trainer, loaders, 2)
      const score = ev.finishes * 10 + ev.meanProg * 2 - ev.finishStepsSum * 1e-4
      if (score >= bestScore) {
        bestScore = score
        bestWeights = await trainer.exportWeights()
      }
      console.log(
        `    ppo it=${String(it + 1).padStart(2)}/${iters} fin=${epFin} crash=${epCrash} ent=${stats.ent.toFixed(2)} vf=${stats.vfLoss.toFixed(2)} | ladder=${ev.finishes}/6 prog=${(ev.meanProg * 100).toFixed(1)}% (best=${bestScore.toFixed(2)})`,
      )
    }
  }
  await trainer.load(bestWeights)
  return bestWeights
}

let activeTrainer = null
const onSig = async () => {
  if (activeTrainer) await activeTrainer.close()
  process.exit(130)
}
process.once('SIGINT', () => void onSig())
process.once('SIGTERM', () => void onSig())

async function trainTier(spec, loaders, expertBuf, seedBase) {
  console.log(`\n=== Training Tier ${spec.name} (${OBS_DIM}->${spec.h1}${spec.h2 > 0 ? `->${spec.h2}` : ''}->${spec.outDim}) ===`)
  const trainer = new AneTrainer(spec.h1, spec.h2, spec.outDim, 64, 128)
  activeTrainer = trainer
  await trainer.waitReady()
  await trainer.init(seedBase)

  const rand = mulberry32(seedBase + 17)
  const buf = {
    obs: [...expertBuf.obs],
    targets: [...expertBuf.targets],
    weights: [...expertBuf.weights],
  }

  for (let round = 0; round <= spec.daggerRounds; round++) {
    if (round > 0) {
      const added = await runDaggerRound(trainer, buf, {
        maxLevel: spec.maxLevel,
        leagues: spec.leagues,
        expertProfile: spec.expertProfile,
        seed: seedBase + round * 101,
        epsExpert: Math.max(0.05, 0.35 - round * 0.1),
        stepsPerEnv: QUICK ? 300 : 450,
        labelSmooth: spec.labelSmooth,
      })
      console.log(`  dagger round ${round}: +${added} recovery samples (total ${buf.obs.length})`)
    }
    const epochs = round === 0 ? spec.bcEpochs : spec.daggerEpochs
    for (let ep = 0; ep < epochs; ep++) {
      const ds = packDataset(buf, rand)
      const lr = spec.lr * Math.pow(0.95, round * 2 + ep * 0.2)
      const res = await trainer.trainBC(ds.obs, ds.targets, ds.weights, ds.n, lr, 1e-4)
      if (ep === epochs - 1 || ep === 0) {
        console.log(`  bc r=${round} ep=${ep + 1}/${epochs}: loss=${res.loss.toFixed(4)} acc=${(res.acc * 100).toFixed(1)}%`)
      }
    }
  }

  let bestEv = await evalSuite(trainer, loaders, 2)
  let bestWeights = await trainer.exportWeights()
  console.log(`  after DAgger: ladder=${bestEv.finishes}/6 prog=${(bestEv.meanProg * 100).toFixed(1)}%`)

  if (spec.ppoIters > 0) {
    const ppoWeights = await runPpoFineTune(trainer, loaders, {
      iters: spec.ppoIters,
      horizon: QUICK ? 128 : 200,
      leagues: spec.leagues,
      seed: seedBase + 999,
      lr: spec.ppoLr,
      entCoef: spec.entCoef,
      evalEvery: Math.max(2, Math.floor(spec.ppoIters / 4)),
    })
    const ppoEv = await evalSuite(trainer, loaders, 2)
    const beforeScore = bestEv.finishes * 10 + bestEv.meanProg * 2 - bestEv.finishStepsSum * 1e-4
    const afterScore = ppoEv.finishes * 10 + ppoEv.meanProg * 2 - ppoEv.finishStepsSum * 1e-4
    if (afterScore >= beforeScore) {
      bestWeights = ppoWeights
      bestEv = ppoEv
    }
  }

  console.log(`  final ${spec.name}: ladder=${bestEv.finishes}/6 prog=${(bestEv.meanProg * 100).toFixed(1)}%`)
  await trainer.close()
  activeTrainer = null
  return { ...spec, weights: bestWeights, eval: bestEv }
}

function writeAnebFile(outPath, trainedTiers) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  const header = Buffer.alloc(20)
  header.writeUInt32LE(0x42454e41, 0) // "ANEB"
  header.writeUInt32LE(1, 4)
  header.writeUInt32LE(OBS_DIM, 8)
  header.writeUInt32LE(ACT_DIM, 12)
  header.writeUInt32LE(trainedTiers.length, 16)

  const parts = [header]
  for (const t of trainedTiers) {
    const th = Buffer.alloc(12)
    th.writeUInt32LE(t.h1, 0)
    th.writeUInt32LE(t.h2, 4)
    th.writeUInt32LE(t.outDim, 8)
    parts.push(th)
    parts.push(Buffer.from(t.weights.buffer, t.weights.byteOffset, t.weights.byteLength))
  }
  fs.writeFileSync(outPath, Buffer.concat(parts))
  const metaPath = outPath.replace(/\.bin$/, '.meta.json')
  fs.writeFileSync(
    metaPath,
    JSON.stringify(
      {
        version: 1,
        obsDim: OBS_DIM,
        actDim: ACT_DIM,
        trainedAt: new Date().toISOString(),
        aneChip: probe.arch ?? 'apple-silicon',
        tiers: trainedTiers.map((t, idx) => ({
          tier: idx,
          name: t.name,
          arch: [OBS_DIM, t.h1, ...(t.h2 > 0 ? [t.h2] : []), t.outDim],
          params: t.weights.length,
          ladderFinishes: t.eval.finishes,
          ladderMeanProg: Number(t.eval.meanProg.toFixed(4)),
        })),
      },
      null,
      2,
    ),
  )
}

const tStart = performance.now()
const loaders = [makeLoader(0), makeLoader(1)]

console.log('[train] Collecting expert trajectories...')
const { rookieBuf, clubBuf, proBuf, rookieProfile, clubProfile, proProfile, apexProfile } = collectExpertData(loaders, { seed: 2026 })
console.log(`[train] Expert datasets: rookie=${rookieBuf.obs.length}, club=${clubBuf.obs.length}, pro=${proBuf.obs.length}`)

const specs = [
  {
    name: 'Rookie',
    h1: 32,
    h2: 0,
    outDim: 9,
    bcEpochs: QUICK ? 8 : 12,
    daggerRounds: 1,
    daggerEpochs: QUICK ? 4 : 5,
    lr: 2e-3,
    labelSmooth: 0.1,
    maxLevel: 0,
    leagues: [1, 2],
    expertProfile: rookieProfile,
    ppoIters: 0,
    ppoLr: 0,
    entCoef: 0,
    buf: rookieBuf,
  },
  {
    name: 'Club',
    h1: 64,
    h2: 64,
    outDim: 9,
    bcEpochs: QUICK ? 8 : 12,
    daggerRounds: QUICK ? 1 : 2,
    daggerEpochs: QUICK ? 5 : 6,
    lr: 1.5e-3,
    labelSmooth: 0.04,
    maxLevel: 1,
    leagues: [0, 1, 2, 3],
    expertProfile: clubProfile,
    ppoIters: 0,
    ppoLr: 0,
    entCoef: 0,
    buf: clubBuf,
  },
  {
    name: 'Pro',
    h1: 128,
    h2: 128,
    outDim: 9,
    bcEpochs: QUICK ? 10 : 14,
    daggerRounds: QUICK ? 2 : 3,
    daggerEpochs: QUICK ? 5 : 7,
    lr: 1.5e-3,
    labelSmooth: 0.01,
    maxLevel: 2,
    leagues: [0, 1, 2, 3],
    expertProfile: proProfile,
    ppoIters: 0,
    ppoLr: 0,
    entCoef: 0,
    buf: proBuf,
  },
  {
    name: 'Apex',
    h1: 192,
    h2: 192,
    outDim: 10,
    bcEpochs: QUICK ? 12 : 16,
    daggerRounds: QUICK ? 2 : 4,
    daggerEpochs: QUICK ? 6 : 7,
    lr: 1.2e-3,
    labelSmooth: 0.01,
    maxLevel: 2,
    leagues: [0, 1, 2, 3],
    expertProfile: apexProfile,
    ppoIters: QUICK ? 6 : 16,
    ppoLr: 8e-5,
    entCoef: 0.004,
    buf: proBuf,
  },
]

const trained = []
for (let i = 0; i < specs.length; i++) {
  trained.push(await trainTier(specs[i], loaders, specs[i].buf, 1000 + i * 777))
}

writeAnebFile(OUT_PATH, trained)
console.log(`\n[train] Saved ${path.relative(repoRoot, OUT_PATH)} in ${((performance.now() - tStart) / 1000).toFixed(1)}s`)
