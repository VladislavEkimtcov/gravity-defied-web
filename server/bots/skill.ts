// Bot skill spectrum (multi.md §10.2): demo AI (0) → heuristic → physics-model planner (1).
import type { BotPolicy } from '../RiderSim.ts'
import type { AneInferenceClient } from './AneClient.ts'
import type { BotScheduler } from './BotDriver.ts'
import { HeuristicPolicy, PROFILES, type BotProfile } from './HeuristicPolicy.ts'
import type { Mimic } from './Mimic.ts'
import { NeuralPolicy, type NeuralBatcher } from './NeuralPolicy.ts'
import { PlannerPolicy, type PlannerBudget } from './PlannerPolicy.ts'
import { SimplePolicy } from './SimplePolicy.ts'

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t))

/** Stratified skills in [0.02, 0.98], one per bot, shuffled; with one bot it lands near 0.5. */
export function assignSkills(n: number, rand: () => number = Math.random): number[] {
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const jitter = (rand() * 0.6 - 0.3) / n
    out.push(Math.max(0.02, Math.min(0.98, (i + 0.5) / n + jitter)))
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Mid-tier bots all use the robust `attack` profile; skill comes from the top speed (topSpeedFor) and
 * rare mistakes. Measured with the bot ladder: blending steady → flow → attack numerically stalls
 * early on many tracks, and any reaction delay destabilises this bang-bang pitch controller,
 * making it weaker than the s = 0 demo AI. The controller's own check of
 * speedCap never acts (docs/neural-track-builder.md §12.4); the judge panel's difficulty scale relies on that.
 */
export function heuristicProfile(t: number): BotProfile {
  return { ...PROFILES.attack, speedCap: lerp(40, 75, t) }
}

/** Top speed (file units per second of game time) of a racing classic bot: what tells the mid-tier ones apart. Infinity = its own pace. */
export function topSpeedFor(skill: number): number {
  return skill < 0.2 || skill >= 0.65 ? Infinity : heuristicProfile((skill - 0.2) / 0.45).speedCap
}

export function plannerBudget(s: number): PlannerBudget {
  const t = (s - 0.65) / 0.35
  return { N: Math.round(lerp(4, 16, t)), D: s < 0.8 ? 4 : 6, K: 6 }
}

export function policyFor(
  skill: number,
  scheduler: BotScheduler | null,
  rand: () => number = Math.random,
  mimic: Mimic | null = null,
  ane: AneInferenceClient | null = null,
  batcher: NeuralBatcher | null = null,
): BotPolicy {
  if (ane !== null) return new NeuralPolicy(skill, ane, scheduler, rand, batcher)
  if (skill < 0.2) return new SimplePolicy(mimic)
  if (skill < 0.65) {
    const t = (skill - 0.2) / 0.45
    return new HeuristicPolicy(heuristicProfile(t), { delayMs: 0, mistakeP: lerp(0.012, 0, t), rand }, mimic)
  }
  const t = (skill - 0.65) / 0.35
  return new PlannerPolicy(plannerBudget(skill), { delayMs: lerp(60, 0, t), temperature: lerp(0.5, 0, t), scheduler, rand, mimic })
}
