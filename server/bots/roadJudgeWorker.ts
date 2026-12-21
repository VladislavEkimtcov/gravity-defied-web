// Worker thread for RoadJudgePool: judges pieces of road off the server's game loop.
import { parentPort } from 'node:worker_threads'
import type { RainbowDelta } from '../../src/mp/rainbowAi.ts'
import { judgePiece } from './RoadJudge.ts'

type Req = { id: number; piece: RainbowDelta[]; lead: RainbowDelta[]; league: number; secs: number; seed: number; panel?: readonly number[] }

parentPort?.on('message', (req: Req) => {
  try {
    const j = judgePiece(req.piece, { lead: req.lead, league: req.league, secs: req.secs, seed: req.seed, ...(req.panel ? { panel: req.panel } : {}) })
    parentPort?.postMessage({ id: req.id, ok: true, judgement: j })
  } catch (err) {
    parentPort?.postMessage({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
})
