// Neural-network BotPolicy backed by Apple Neural Engine inference (ane-native).
import type { GamePhysics } from '../../src/GamePhysics.ts'
import type { BotPolicy } from '../RiderSim.ts'
import { MAX_BATCH, type AneInferenceClient } from './AneClient.ts'
import type { BotScheduler } from './BotDriver.ts'
import { Humanizer, type Action } from './HeuristicPolicy.ts'
import { ACT_DIM, NEURAL_ACTIONS, OBS_DIM, ObsTracker, OUT_STRIDE, V2_OBS_DIM, V3_OBS_DIM, V4_FLAVOR_OBS_DIM, V4_OBS_DIM } from './obs.ts'

/** How much a flavor bot cares about each of its training rewards (blended output heads). */
export type Personality = { speed: number; safe: number; stunt: number; human: number }
export const STYLE_CODES = 8

/** Personality after race awareness: behind the leader, weight moves from safety (and stunts) to speed. */
export function racePersonality(p: Personality, urgency: number): number[] {
  const u = Math.max(0, Math.min(1, urgency))
  const moved = Math.min(p.safe, 0.5 * u) + 0.5 * u * p.stunt
  const w = [p.speed + moved, p.safe - Math.min(p.safe, 0.5 * u), p.stunt * (1 - 0.5 * u), p.human]
  const sum = w.reduce((a, b) => a + b, 0)
  return sum > 0 ? w.map((x) => x / sum) : [1, 0, 0, 0]
}

export type NeuralTierConfig = {
  tier: number
  label: string
  temperature: number
  delayMs: number
  mistakeP: number
}

/** Ticks after a spawn with zero input, matching the trainer's start-line settle. */
export const SETTLE_TICKS = 30

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t))

/** Maps skill in [0, 1] onto 4 ANE neural model tiers and humanization parameters. */
export function neuralConfigForSkill(skill: number, numTiers = 4): NeuralTierConfig {
  const s = Math.max(0, Math.min(1, skill))
  if (s < 0.25 || numTiers <= 1) {
    const t = s / 0.25
    return { tier: 0, label: 'Rookie', temperature: lerp(0.85, 0.35, t), delayMs: lerp(30, 15, t), mistakeP: lerp(0.025, 0.008, t) }
  }
  if (s < 0.55 || numTiers === 2) {
    const t = (s - 0.25) / 0.3
    return { tier: Math.min(1, numTiers - 1), label: 'Club', temperature: lerp(0.3, 0.12, t), delayMs: 0, mistakeP: lerp(0.008, 0.002, t) }
  }
  if (s < 0.85 || numTiers === 3) {
    const t = (s - 0.55) / 0.3
    return { tier: Math.min(2, numTiers - 1), label: 'Pro', temperature: lerp(0.12, 0.02, t), delayMs: 0, mistakeP: 0 }
  }
  return { tier: Math.min(3, numTiers - 1), label: 'Apex', temperature: 0, delayMs: 0, mistakeP: 0 }
}

/**
 * Collects the observations of every neural bot stepping in lockstep and evaluates them in one
 * mixed-tier ANE round trip, instead of one synchronous round trip per bot per physics step.
 */
export class NeuralBatcher {
  private readonly ane: AneInferenceClient
  private readonly scheduler: BotScheduler | null
  private readonly obs: Float32Array
  private readonly tiers: number[] = []
  private readonly queued: NeuralPolicy[] = []

  constructor(ane: AneInferenceClient, scheduler: BotScheduler | null = null) {
    this.ane = ane
    this.scheduler = scheduler
    this.obs = new Float32Array(MAX_BATCH * ane.obsDim)
  }

  get pending(): number {
    return this.queued.length
  }

  enqueue(policy: NeuralPolicy, obs: Float32Array): void {
    if (this.queued.length === MAX_BATCH) this.flush()
    this.obs.set(obs, this.queued.length * this.ane.obsDim)
    this.tiers.push(policy.cfg.tier)
    this.queued.push(policy)
  }

  flush(): void {
    const n = this.queued.length
    if (n === 0) return
    const t0 = performance.now()
    const out = this.ane.evalMixed(this.tiers, this.obs, n)
    for (let i = 0; i < n; i++) this.queued[i].receive(out.subarray(i * OUT_STRIDE, (i + 1) * OUT_STRIDE))
    this.queued.length = 0
    this.tiers.length = 0
    this.scheduler?.spend(performance.now() - t0)
  }
}

export class NeuralPolicy implements BotPolicy {
  readonly cfg: NeuralTierConfig
  private readonly ane: AneInferenceClient
  private readonly scheduler: BotScheduler | null
  private readonly batcher: NeuralBatcher | null
  private readonly rand: () => number
  private readonly tracker = new ObsTracker()
  private readonly obs: Float32Array
  private readonly logits = new Float32Array(OUT_STRIDE)
  private readonly humanizer: Humanizer
  private personality: Personality = { speed: 1, safe: 0, stunt: 0, human: 0 }
  private style = 0
  private urgency = 0
  /** observed: obs extracted this step; queued: waiting in the batcher; ready: logits received. */
  private stage: 'idle' | 'observed' | 'queued' | 'ready' = 'idle'

  constructor(skill: number, ane: AneInferenceClient, scheduler: BotScheduler | null = null, rand: () => number = Math.random, batcher: NeuralBatcher | null = null) {
    this.cfg = neuralConfigForSkill(skill, ane.numTiers)
    this.ane = ane
    this.obs = new Float32Array(ane.obsDim || OBS_DIM)
    this.scheduler = scheduler
    this.batcher = batcher
    this.rand = rand
    this.humanizer = new Humanizer({ delayMs: this.cfg.delayMs, mistakeP: this.cfg.mistakeP, rand })
  }

  /**
   * Sets the bot's flavor (flavor policies only; others ignore it). A bot whose skill tier has no
   * flavor heads moves to the nearest tier that has them, so e.g. a stuntman always stunts.
   */
  setFlavor(personality: Personality, style: number): void {
    this.personality = { ...personality }
    this.style = ((Math.trunc(style) % STYLE_CODES) + STYLE_CODES) % STYLE_CODES
    const ft = this.ane.flavorTiers
    if (ft.length > 0 && !ft[this.cfg.tier]) {
      let best = -1
      for (let t = 0; t < ft.length; t++) if (ft[t] && (best < 0 || Math.abs(t - this.cfg.tier) < Math.abs(best - this.cfg.tier))) best = t
      if (best >= 0) this.cfg.tier = best
    }
  }

  /** Race awareness: 1 when trailing the leader, 0 when leading or nobody has finished. */
  setUrgency(urgency: number): void {
    this.urgency = urgency
  }

  reset(): void {
    this.tracker.reset()
    this.humanizer.reset()
    this.stage = 'idle'
  }

  onSpawn(p: GamePhysics): void {
    void p
    this.reset()
  }

  /** Observes this step; with a batcher, queues the observation and returns true (flush, then apply). */
  prepare(p: GamePhysics): boolean {
    this.observe(p)
    if (this.batcher === null || this.tracker.step <= SETTLE_TICKS) return false
    this.batcher.enqueue(this, this.obs)
    this.stage = 'queued'
    return true
  }

  receive(out: Float32Array): void {
    if (this.stage !== 'queued') return
    this.logits.set(out)
    this.stage = 'ready'
  }

  apply(p: GamePhysics): void {
    if (this.stage === 'idle') this.observe(p)
    if (this.tracker.step <= SETTLE_TICKS) {
      this.stage = 'idle'
      this.tracker.recordAction(0, 0)
      const [throttle, lean] = this.humanizer.apply([0, 0])
      p.setInputDirection(throttle, lean)
      return
    }
    if (this.stage !== 'ready') {
      const t0 = performance.now()
      this.logits.set(this.ane.evalBatch(this.cfg.tier, this.obs, 1).subarray(0, OUT_STRIDE))
      this.scheduler?.spend(performance.now() - t0)
    }
    this.stage = 'idle'

    const actIdx = this.pickAction(this.logits)
    let raw: Action = NEURAL_ACTIONS[actIdx]
    // Mild periodic rock when pinned against a vertical step for >10s, matching other bots.
    if (this.tracker.stuckSteps >= 2 && this.tracker.step % 90 < 35) {
      raw = [1, this.tracker.step % 90 < 18 ? -1 : 1]
    }
    this.tracker.recordAction(raw[0], raw[1])
    const [throttle, lean] = this.humanizer.apply(raw)
    p.setInputDirection(throttle, lean)
  }

  private observe(p: GamePhysics): void {
    if (this.obs.length === V4_OBS_DIM || this.obs.length === V4_FLAVOR_OBS_DIM) {
      this.tracker.extractV4(p, this.obs, 0)
      const level = p.getLevelLoader().gameLevel
      if (level !== null) this.obs[0] = this.ane.trackSlot(level)
      if (this.obs.length === V4_FLAVOR_OBS_DIM) {
        const w = racePersonality(this.personality, this.urgency)
        for (let k = 0; k < 4; k++) this.obs[V4_OBS_DIM + k] = w[k]
        for (let k = 0; k < STYLE_CODES; k++) this.obs[V4_OBS_DIM + 4 + k] = k === this.style ? 1 : 0
      }
    } else if (this.obs.length >= V3_OBS_DIM) this.tracker.extractV3(p, this.obs, 0)
    else if (this.obs.length >= V2_OBS_DIM) this.tracker.extractConvTemporal(p, this.obs, 0)
    else this.tracker.extract(p, this.obs, 0)
    this.stage = 'observed'
  }

  private pickAction(logits: Float32Array): number {
    const T = this.cfg.temperature
    if (T <= 0.01) {
      let best = 0
      let bestV = logits[0]
      for (let i = 1; i < ACT_DIM; i++) {
        if (logits[i] > bestV) {
          bestV = logits[i]
          best = i
        }
      }
      return best
    }
    let maxL = -Infinity
    for (let i = 0; i < ACT_DIM; i++) {
      const scaled = logits[i] / T
      if (scaled > maxL) maxL = scaled
    }
    let sum = 0
    const probs = new Float64Array(ACT_DIM)
    for (let i = 0; i < ACT_DIM; i++) {
      const e = Math.exp(logits[i] / T - maxL)
      probs[i] = e
      sum += e
    }
    let r = this.rand() * sum
    for (let i = 0; i < ACT_DIM; i++) {
      r -= probs[i]
      if (r <= 0) return i
    }
    return 0
  }
}
