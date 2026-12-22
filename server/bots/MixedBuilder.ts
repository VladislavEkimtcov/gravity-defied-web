// Rainbow Road - AI builder: two authors for one road. The model invents pieces, the Markov-style builder
// brings pieces of real tracks, turn by turn; the server's critic, plan and bots then choose without
// knowing whose a piece is (RainbowAi.ts pickChunk).
import type { MarkovBuilder } from './MarkovBuilder.ts'
import type { RoadBuilder, TrackGenReply, TrackGenRequest } from './TrackBuilderClient.ts'

export class MixedBuilder implements RoadBuilder {
  readonly backend: string
  /** The Markov builder always takes one; the model only gets it if it was trained to. */
  readonly takesDifficulty = true
  private readonly model: RoadBuilder
  private readonly markov: RoadBuilder
  private turn = 0

  constructor(model: RoadBuilder, markov: RoadBuilder | MarkovBuilder) {
    this.model = model
    this.markov = markov
    this.backend = `${model.backend} + ${markov.backend}`
  }

  isDead(): boolean {
    return this.model.isDead() && this.markov.isDead()
  }

  async gen(req: TrackGenRequest): Promise<TrackGenReply> {
    if (this.turn++ % 2 === 1 || this.model.isDead()) return this.markov.gen(req)
    if (this.model.takesDifficulty) return this.model.gen(req)
    const plain = { ...req }
    delete plain.difficulty
    return this.model.gen(plain)
  }

  close(): void {
    this.model.close()
    this.markov.close()
  }
}
