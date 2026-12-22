// Receding-horizon search using the game's own physics as a perfect model (multi.md §10.3).
import { GamePhysics } from '../../src/GamePhysics.ts'
import type { BotPolicy } from '../RiderSim.ts'
import type { BotScheduler } from './BotDriver.ts'
import { HeuristicController, Humanizer, PROFILES, readPose, type Action } from './HeuristicPolicy.ts'
import { STEP_S, type Mimic } from './Mimic.ts'
import { inspectAhead } from './terrain.ts'

/** The 9 actions: throttle {+1, 0, -1} × lean {-1, 0, +1}. */
const ACTIONS: Action[] = []
for (const t of [1, 0, -1]) for (const l of [-1, 0, 1]) ACTIONS.push([t, l])

function actionIndex(a: Action): number {
  return ACTIONS.findIndex((x) => x[0] === a[0] && x[1] === a[1])
}

export type PlannerBudget = { N: number; D: number; K: number }

export type PlannerOptions = {
  delayMs: number
  /** Softmax temperature over normalised candidate scores; 0 = always the best. */
  temperature: number
  scheduler: BotScheduler | null
  rand?: () => number
  mimic?: Mimic | null
}

const CRASH_SCORE = -1e6
const FINISH_SCORE = 1e6

export class PlannerPolicy implements BotPolicy {
  readonly budget: PlannerBudget
  private readonly opts: PlannerOptions
  private readonly rand: () => number
  private readonly controller: HeuristicController
  private readonly rolloutController: HeuristicController
  private readonly mimic: Mimic | null
  private readonly humanizer: Humanizer
  private scratch: GamePhysics | null = null
  private plan: number[] = []
  private stepInMacro = 0
  /** Planning time of the last replan (ms), for the ladder's CPU report. */
  lastPlanMs = 0
  private planCostEma = 0
  replans = 0
  skippedReplans = 0

  constructor(budget: PlannerBudget, opts: PlannerOptions) {
    this.budget = budget
    this.opts = opts
    this.rand = opts.rand ?? Math.random
    this.mimic = opts.mimic ?? null
    this.controller = new HeuristicController(PROFILES.attack, 7.5, this.mimic)
    this.rolloutController = new HeuristicController(PROFILES.attack, 7.5, this.mimic)
    this.humanizer = new Humanizer({ delayMs: opts.delayMs, mistakeP: 0, rand: this.rand })
  }

  reset(): void {
    this.controller.reset()
    this.humanizer.reset()
    this.plan = []
    this.stepInMacro = 0
  }

  onSpawn(): void {
    this.reset()
  }

  apply(p: GamePhysics): void {
    // Keep the heuristic's memory (pitch rate, stuck detection) in step with the live run.
    const heuristicNow = this.controller.decide(p)
    if (this.stepInMacro === 0) {
      const sched = this.opts.scheduler
      if (this.plan.length === 0 || sched === null || sched.canPlan(this.planCostEma)) {
        const t0 = performance.now()
        this.replan(p, heuristicNow)
        this.lastPlanMs = performance.now() - t0
        this.planCostEma = this.planCostEma === 0 ? this.lastPlanMs : this.planCostEma * 0.8 + this.lastPlanMs * 0.2
        sched?.spend(this.lastPlanMs)
        this.replans++
      } else {
        // Over budget: reuse the shifted plan.
        this.plan = [...this.plan, actionIndex(heuristicNow)].slice(0, this.budget.D)
        this.skippedReplans++
      }
    }
    const a = this.controller.step <= 30 ? ([0, 0] as Action) : ACTIONS[this.plan[0] ?? 4]
    this.stepInMacro = (this.stepInMacro + 1) % this.budget.K
    if (this.stepInMacro === 0) this.plan = this.plan.slice(1)
    const [t, l] = this.humanizer.apply(a)
    p.setInputDirection(t, l)
  }

  private ensureScratch(p: GamePhysics): GamePhysics {
    if (this.scratch === null) this.scratch = new GamePhysics(p.getLevelLoader(), 'sim')
    return this.scratch
  }

  private replan(p: GamePhysics, heuristicNow: Action): void {
    const { D, N } = this.budget
    const hIdx = actionIndex(heuristicNow)
    const candidates: number[][] = []
    // 1. The previous best, shifted, with the heuristic's action appended.
    const shifted = this.plan.length > 0 ? [...this.plan] : []
    while (shifted.length < D) shifted.push(hIdx)
    candidates.push(shifted.slice(0, D))
    // 2. The closed-loop heuristic, recorded as a plan.
    const closedLoop = this.rollout(p, null)
    candidates.push(closedLoop.recorded)
    const scores = [this.rollout(p, candidates[0]).score, closedLoop.score]
    let bestIdx = scores[1] > scores[0] ? 1 : 0
    // 3. Mutations of the best so far.
    for (let i = 0; i < N; i++) {
      const base = candidates[bestIdx]
      const m = [...base]
      const changes = 1 + (this.rand() < 0.5 ? 1 : 0)
      for (let c = 0; c < changes; c++) m[Math.floor(this.rand() * D)] = Math.floor(this.rand() * ACTIONS.length)
      candidates.push(m)
      const s = this.rollout(p, m).score
      scores.push(s)
      if (s > scores[bestIdx]) bestIdx = candidates.length - 1
    }
    this.plan = candidates[this.choose(scores, bestIdx)]
  }

  private choose(scores: number[], bestIdx: number): number {
    const T = this.opts.temperature
    if (T <= 0) return bestIdx
    let min = Infinity
    let max = -Infinity
    for (const s of scores) {
      min = Math.min(min, s)
      max = Math.max(max, s)
    }
    const range = Math.max(1e-6, max - min)
    const w = scores.map((s) => Math.exp((s - max) / range / T))
    let r = this.rand() * w.reduce((a, b) => a + b, 0)
    for (let i = 0; i < w.length; i++) {
      r -= w[i]
      if (r <= 0) return i
    }
    return bestIdx
  }

  /**
   * Simulates a plan (or the closed-loop heuristic when `plan` is null) on the scratch copy.
   * Crash: −1e6 + progress. Finish: 1e6 − stepIndex·1000. Otherwise a shaped horizon score.
   */
  private rollout(live: GamePhysics, plan: number[] | null): { score: number; recorded: number[] } {
    const { D, K } = this.budget
    const s = this.ensureScratch(live)
    s.copyStateFrom(live)
    if (plan === null) this.rolloutController.copyFrom(this.controller)
    const start = readPose(s)
    const recorded: number[] = []
    let prevPitch = start.pitch
    let maxAbsOmega = 0
    let stepIndex = 0
    let lastFx = start.fx
    let endSpeed = 0
    for (let d = 0; d < D; d++) {
      let a: Action = plan === null ? [0, 0] : ACTIONS[plan[d]]
      for (let k = 0; k < K; k++) {
        if (plan === null) {
          a = this.rolloutController.decide(s)
          if (k === 0) recorded.push(actionIndex(a))
        }
        s.setInputDirection(a[0], a[1])
        const res = s.updatePhysics()
        stepIndex++
        const pose = readPose(s)
        endSpeed += ((pose.fx - lastFx) / STEP_S - endSpeed) * 0.3
        lastFx = pose.fx
        maxAbsOmega = Math.max(maxAbsOmega, Math.abs(pose.pitch - prevPitch))
        prevPitch = pose.pitch
        if (res === 3 || res === 5) return { score: CRASH_SCORE + (pose.fx - start.fx), recorded: pad(recorded, D) }
        // A Career Runner checkpoint is no finish: what comes after it matters as much.
        if ((res === 1 || res === 2) && s.getGate() === null) return { score: FINISH_SCORE - stepIndex * 1000, recorded: pad(recorded, D) }
      }
    }
    const end = readPose(s)
    const level = s.getLevelLoader().gameLevel
    let pitchRisk = 0
    let terrainValue = 0
    if (level !== null) {
      const ahead = inspectAhead(level, end.fx, end.rx)
      const rel = end.pitch - ahead.chordAngle
      // Ground-relative pitch error, as the heuristic sees it.
      pitchRisk = Math.max(0, Math.abs(rel) - 0.55)
      terrainValue = -0.5 * Math.abs(rel - PROFILES.attack.baseRelPitch)
    }
    // Pull toward the teacher's pose and speed where this bot has learned to trust it.
    let teacherCost = 0
    const g = this.mimic?.guide(end.fx) ?? null
    if (g !== null) {
      const dp = Math.abs(Math.atan2(Math.sin(end.pitch - g.pitch), Math.cos(end.pitch - g.pitch)))
      teacherCost = g.w * (6 * dp + (Number.isNaN(g.speed) ? 0 : 0.15 * Math.abs(endSpeed - g.speed)))
      terrainValue *= 1 - g.w
    }
    const score = end.fx - start.fx + 0.02 * end.vx - 0.5 * maxAbsOmega * 10 - 2 * pitchRisk + terrainValue - teacherCost // ω is per step; ×10 puts it on the scale of Δx
    return { score, recorded: pad(recorded, D) }
  }
}

function pad(plan: number[], D: number): number[] {
  const out = plan.slice(0, D)
  while (out.length < D) out.push(out[out.length - 1] ?? 0)
  return out
}
