// Sets up what builds a round's road on the server: the AI or Markov-style builder, the bots that test-ride
// its pieces, and the critic that picks which ones they ride. Knows nothing of goals or riders.
import type { LevelLoader } from '../src/LevelLoader.ts'
import { isBuiltRoad, type RoadKind } from '../src/mp/modes.ts'
import type { S2C } from '../src/mp/protocol.ts'
import { RoadGrower } from './RoadGrower.ts'
import { MarkovBuilder, markovBankAvailable } from './bots/MarkovBuilder.ts'
import { MixedBuilder } from './bots/MixedBuilder.ts'
import { RoadCritic } from './bots/RoadCritic.ts'
import type { Judgement } from './bots/RoadJudge.ts'
import { RoadJudgePool, type JudgeRequest } from './bots/RoadJudgePool.ts'
import { TrackBuilderClient, type RoadBuilder } from './bots/TrackBuilderClient.ts'

export type RoadFactoryOptions = {
  /** How to start the AI or Markov-style builder (tests pass a fake). */
  trackBuilder?: () => Promise<RoadBuilder>
  /** The bot panel that judges chunks (tests pass a fake; null = unjudged). */
  roadJudge?: ((req: JudgeRequest) => Promise<Judgement>) | null
}

export type RoadFactoryDeps = { loader: LevelLoader; broadcast: (msg: S2C) => void; log: (line: string) => void }

/** The AI builder's model, with the Markov-style builder drafting next to it when its bank is there. */
async function startAiBuilder(): Promise<RoadBuilder> {
  const model = await TrackBuilderClient.start()
  return markovBankAvailable() ? new MixedBuilder(model, await MarkovBuilder.start()) : model
}

/** What grows this kind of road, or null when the server doesn't build it. */
export function createRoadGrower(road: RoadKind, deps: RoadFactoryDeps, opts: RoadFactoryOptions = {}): RoadGrower | null {
  if (!isBuiltRoad(road)) return null
  const pool = opts.roadJudge === undefined ? new RoadJudgePool(2) : null
  const judge = pool !== null ? (req: JudgeRequest) => pool.judge(req) : opts.roadJudge
  const common = { ...deps, name: `${road} road`, ...(judge ? { judge } : {}), onDispose: () => pool?.close() }
  if (road === 'markov') {
    return new RoadGrower({ ...common, client: (opts.trackBuilder ?? (() => MarkovBuilder.start()))(), quitIfLeadBlocks: true })
  }
  // The AI builder drafts many pieces and lets the critic choose which ones the bots ride.
  let critic: RoadCritic | null = null
  if (pool !== null) {
    try {
      critic = RoadCritic.load()
    } catch (err) {
      deps.log(`${common.name}: no road critic, the bots ride every draft: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  // The AI road is planned in sections, which the model and pieces of real tracks compete to fill.
  return new RoadGrower({ ...common, client: (opts.trackBuilder ?? startAiBuilder)(), sections: true, ...(critic !== null ? { critic } : {}) })
}
