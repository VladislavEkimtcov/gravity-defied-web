import type { GamePhysics } from '../../src/GamePhysics.ts'
import type { BotPolicy } from '../RiderSim.ts'
import { HeuristicController, PROFILES, readPose } from './HeuristicPolicy.ts'
import type { Mimic } from './Mimic.ts'

/** Trust in the teacher at which the demo-AI bot stops improvising and copies. */
const TAKE_OVER_W = 0.3

/**
 * The built-in menu demo AI (GamePhysics.setInputFromAI), unmodified (multi.md §10.3), until it
 * has failed enough short of a human: then, on those stretches, it copies the human instead.
 */
export class SimplePolicy implements BotPolicy {
  private readonly mimic: Mimic | null
  private readonly controller: HeuristicController | null

  constructor(mimic: Mimic | null = null) {
    this.mimic = mimic
    this.controller = mimic === null ? null : new HeuristicController({ ...PROFILES.attack, speedCap: 40 }, 7.5, mimic)
  }

  reset(): void {
    this.controller?.reset()
  }

  onSpawn(p: GamePhysics): void {
    this.controller?.reset()
    // resetSmth() clears the flag, so set it again after every spawn.
    p.isGenerateInputAI = true
  }

  apply(p: GamePhysics): void {
    if (this.controller === null || this.mimic === null) return
    // Keep the controller's memory current even while the demo AI drives.
    const [t, l] = this.controller.decide(p)
    const g = this.mimic.guide(readPose(p).fx)
    const copying = g !== null && g.w >= TAKE_OVER_W
    p.isGenerateInputAI = !copying
    if (copying) p.setInputDirection(t, l)
  }
}
