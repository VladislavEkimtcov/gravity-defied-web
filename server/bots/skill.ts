// Bot skill spectrum (multi.md §10.2).
import type { BotPolicy } from '../RiderSim.ts'
import type { BotScheduler } from './BotDriver.ts'
import { SimplePolicy } from './SimplePolicy.ts'

/** Stratified skills in [0.02, 0.98], one per bot, shuffled. */
export function assignSkills(n: number, rand: () => number = Math.random): number[] {
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const jitter = ((rand() * 0.6 - 0.3) / n)
    out.push(Math.max(0.02, Math.min(0.98, (i + 0.5) / n + jitter)))
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function policyFor(skill: number, scheduler: BotScheduler): BotPolicy {
  void skill
  void scheduler
  return new SimplePolicy()
}
