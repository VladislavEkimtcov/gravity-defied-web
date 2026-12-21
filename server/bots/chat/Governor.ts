// Decides how much the chat may cost right now, so talking never slows the race.
//
// Tiers, cheapest last: the model with a full, lite or minimal prompt; canned lines only
// ('bank', near free); or silence ('mute'). Riding comes first: when the server's tick work
// (bots + match) or the event loop runs hot, chat steps down at once; it climbs back one tier
// at a time after a quiet spell. Within the model tiers, the measured time per generated token
// picks how much context the prompt may carry.
import { monitorEventLoopDelay, type IntervalHistogram } from 'node:perf_hooks'
import { TICK_MS } from '../../../src/mp/protocol.ts'
import type { ContextSize } from './types.ts'

export type ChatTier = ContextSize | 'bank' | 'mute'
const ORDER: readonly ChatTier[] = ['full', 'lite', 'min', 'bank', 'mute']

export type GovernorLimits = {
  /** Tick work above this share of TICK_MS: the model must stop (lines only). */
  hotTickShare: number
  /** ... and above this, all chat stops. */
  criticalTickShare: number
  hotLagMs: number
  criticalLagMs: number
  /** Most ms per generated token allowed for each prompt size. */
  msPerToken: Record<ContextSize, number>
  /** Quiet time before climbing back one tier. */
  recoverMs: number
}

export const DEFAULT_LIMITS: GovernorLimits = {
  hotTickShare: 0.45,
  criticalTickShare: 0.8,
  hotLagMs: 60,
  criticalLagMs: 150,
  msPerToken: { full: 60, lite: 110, min: 220 },
  recoverMs: 20000,
}
const EVAL_MS = 2000

export class ChatGovernor {
  /** Set by the model client once its startup check passed (and cleared if it dies). */
  modelReady = false
  private tier: ChatTier = 'bank'
  private tickEma = 0
  private msPerTokenEma = 0
  private lastEvalAt = -Infinity
  private calmSince = 0
  private lagP95 = 0
  private readonly limits: GovernorLimits
  private readonly hist: IntervalHistogram | null
  private readonly lagSource: (() => number) | null

  /** `lagSource` replaces the event-loop monitor (tests). */
  constructor(limits: GovernorLimits = DEFAULT_LIMITS, lagSource?: () => number) {
    this.limits = limits
    this.lagSource = lagSource ?? null
    this.hist = lagSource === undefined ? monitorEventLoopDelay({ resolution: 20 }) : null
    this.hist?.enable()
  }

  /** Time the server spent on one tick's match + bot work. */
  noteTick(ms: number): void {
    this.tickEma += 0.05 * (ms - this.tickEma)
  }

  /** A finished model generation. */
  noteGeneration(ms: number, tokens: number): void {
    if (tokens <= 0) return
    const per = ms / tokens
    this.msPerTokenEma = this.msPerTokenEma === 0 ? per : this.msPerTokenEma + 0.3 * (per - this.msPerTokenEma)
  }

  /** The measured cost per token (0 until the first generation). */
  get msPerToken(): number {
    return this.msPerTokenEma
  }

  current(now: number): ChatTier {
    if (now - this.lastEvalAt >= EVAL_MS) {
      this.lastEvalAt = now
      this.evaluate(now)
    }
    return this.tier
  }

  /** What the measurements alone allow. */
  private target(): ChatTier {
    const L = this.limits
    const share = this.tickEma / TICK_MS
    if (share > L.criticalTickShare || this.lagP95 > L.criticalLagMs) return 'mute'
    if (!this.modelReady || share > L.hotTickShare || this.lagP95 > L.hotLagMs) return 'bank'
    const m = this.msPerTokenEma
    if (m <= L.msPerToken.full) return 'full'
    if (m <= L.msPerToken.lite) return 'lite'
    if (m <= L.msPerToken.min) return 'min'
    return 'bank'
  }

  private evaluate(now: number): void {
    if (this.hist !== null) {
      this.lagP95 = this.hist.percentile(95) / 1e6
      this.hist.reset()
    } else if (this.lagSource !== null) {
      this.lagP95 = this.lagSource()
    }
    const want = this.target()
    const wi = ORDER.indexOf(want)
    const ci = ORDER.indexOf(this.tier)
    if (wi > ci) {
      this.tier = want // worse: step down at once
      this.calmSince = now
    } else if (wi < ci) {
      if (now - this.calmSince >= this.limits.recoverMs) {
        this.tier = ORDER[ci - 1] // better: one tier per quiet spell
        this.calmSince = now
      }
    } else {
      this.calmSince = now // still as bad as the current tier: the quiet spell starts later
    }
  }

  /** The model passed its startup check: seed its speed and let it take over at once. */
  modelUp(msPerToken: number, now: number): void {
    this.modelReady = true
    this.msPerTokenEma = msPerToken
    this.tier = this.target()
    this.calmSince = now
  }

  /** The model is gone: canned lines from now on. */
  modelDown(now: number): void {
    this.modelReady = false
    this.msPerTokenEma = 0
    this.tier = this.target()
    this.calmSince = now
  }

  /** Lets a just-started model take over without waiting out the recovery time. */
  resetTo(tier: ChatTier, now: number): void {
    this.tier = tier
    this.calmSince = now
  }

  close(): void {
    this.hist?.disable()
  }
}
