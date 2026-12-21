// A few worker threads that judge Rainbow Road chunks with the bot panel (RoadJudge.ts), so the
// physics runs off the game loop. Requests go to the least busy thread.
import { Worker } from 'node:worker_threads'
import type { RainbowDelta } from '../../src/mp/rainbowAi.ts'
import type { Judgement } from './RoadJudge.ts'

export type JudgeRequest = { piece: RainbowDelta[]; lead: RainbowDelta[]; league: number; secs: number; seed: number; panel?: readonly number[] }

type Pending = { resolve: (j: Judgement) => void; reject: (e: Error) => void }

export class RoadJudgePool {
  private readonly workers: { w: Worker; busy: number }[] = []
  private readonly pending = new Map<number, Pending>()
  private nextId = 1
  private closed = false

  constructor(size = 2) {
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('./roadJudgeWorker.ts', import.meta.url))
      const slot = { w, busy: 0 }
      w.on('message', (m: { id: number; ok: boolean; judgement?: Judgement; error?: string }) => {
        slot.busy--
        // Idle threads don't keep the process alive; busy ones do, so a pending verdict arrives.
        if (slot.busy === 0) w.unref()
        const p = this.pending.get(m.id)
        if (p === undefined) return
        this.pending.delete(m.id)
        if (m.ok && m.judgement !== undefined) p.resolve(m.judgement)
        else p.reject(new Error(m.error ?? 'judge failed'))
      })
      w.on('error', (err) => this.failAll(err))
      w.unref()
      this.workers.push(slot)
    }
  }

  judge(req: JudgeRequest): Promise<Judgement> {
    if (this.closed) return Promise.reject(new Error('judge pool closed'))
    const id = this.nextId++
    const slot = this.workers.reduce((a, b) => (b.busy < a.busy ? b : a))
    slot.busy++
    slot.w.ref()
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      slot.w.postMessage({ id, ...req })
    })
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.failAll(new Error('judge pool closed'))
    for (const { w } of this.workers) void w.terminate()
  }

  private failAll(err: Error): void {
    for (const p of this.pending.values()) p.reject(err)
    this.pending.clear()
  }
}
