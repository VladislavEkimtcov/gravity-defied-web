import type { GamePhysics } from '../../src/GamePhysics.ts'
import type { BotPolicy } from '../RiderSim.ts'

/** The built-in menu demo AI (GamePhysics.setInputFromAI), unmodified (multi.md §10.3). */
export class SimplePolicy implements BotPolicy {
  reset(): void {}

  onSpawn(p: GamePhysics): void {
    // resetSmth() clears the flag, so set it again after every spawn.
    p.isGenerateInputAI = true
  }

  apply(): void {}
}
