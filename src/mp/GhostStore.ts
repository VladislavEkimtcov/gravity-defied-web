// Per-player ring buffers of ghost snapshots with interpolation (multi.md §7.5).
import { GHOST_STALE_MS, type GhostSnap } from './protocol.ts'

type Sample = { runId: number; at: number; snap: GhostSnap }
const CAPACITY = 8

function lerpInt(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t)
}

export class GhostStore {
  private readonly buffers = new Map<string, Sample[]>()

  push(id: string, runId: number, at: number, snap: GhostSnap): void {
    let buf = this.buffers.get(id)
    if (buf === undefined) {
      buf = []
      this.buffers.set(id, buf)
    }
    const last = buf[buf.length - 1]
    if (last !== undefined && at <= last.at) {
      // Same server snapshot re-sent (or out of order): keep the newer one only.
      if (at === last.at && runId === last.runId) return
      if (at < last.at) return
    }
    buf.push({ runId, at, snap })
    if (buf.length > CAPACITY) buf.shift()
  }

  /** Interpolated snapshot at `renderAt` (server ms), or null when the newest sample is stale. */
  sample(id: string, renderAt: number, now = renderAt): GhostSnap | null {
    const buf = this.buffers.get(id)
    if (buf === undefined || buf.length === 0) return null
    const newest = buf[buf.length - 1]
    if (now - newest.at > GHOST_STALE_MS) return null
    if (renderAt >= newest.at) return newest.snap
    if (renderAt <= buf[0].at) return buf[0].snap
    for (let i = buf.length - 1; i > 0; i--) {
      const a = buf[i - 1]
      const b = buf[i]
      if (renderAt >= a.at && renderAt <= b.at) {
        if (a.runId !== b.runId) return b.snap
        const span = b.at - a.at
        const t = span <= 0 ? 1 : (renderAt - a.at) / span
        const p = new Array<number>(12)
        for (let k = 0; k < 12; k++) p[k] = lerpInt(a.snap.p[k], b.snap.p[k], t)
        return {
          p,
          w: [lerpInt(a.snap.w[0], b.snap.w[0], t), lerpInt(a.snap.w[1], b.snap.w[1], t)],
          r: lerpInt(a.snap.r, b.snap.r, t),
          c: t < 0.5 ? a.snap.c : b.snap.c,
        }
      }
    }
    return newest.snap
  }

  /** Current speed of rider `id` (F16 units/ms) from the two newest samples of the same run, or null if unavailable/crashed/stale. */
  speed(id: string, now: number): number | null {
    const buf = this.buffers.get(id)
    if (buf === undefined || buf.length < 2) return null
    const newest = buf[buf.length - 1]
    if (now - newest.at > GHOST_STALE_MS || newest.snap.c === 1) return null
    const prev = buf[buf.length - 2]
    if (prev.runId !== newest.runId) return null
    const dt = newest.at - prev.at
    if (dt <= 0) return null
    const dx = newest.snap.p[0] - prev.snap.p[0]
    const dy = newest.snap.p[1] - prev.snap.p[1]
    return Math.hypot(dx, dy) / dt
  }

  ids(): string[] {
    return [...this.buffers.keys()]
  }

  clear(): void {
    this.buffers.clear()
  }

  remove(id: string): void {
    this.buffers.delete(id)
  }
}
