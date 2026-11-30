// Exact input replay with a deliberate ~1% loss: a bot that has failed enough rides the
// teacher's own run and crosses the line just behind it, every time (a photo finish).
//
// The physics is deterministic, so the teacher's per-step input bits reproduce its run exactly.
// To lose a little time without derailing the run, the search lifts the throttle (or brakes)
// for a few steps near the end, then carries on with the teacher's inputs, and keeps the
// variants that finish closest to the target time.
import { GamePhysics } from '../../src/GamePhysics.ts'
import { LevelLoader } from '../../src/LevelLoader.ts'
import { RUN_MS_PER_STEP } from '../../src/mp/protocol.ts'

/** Bots aim this far behind the teacher's time. */
export const PHOTO_FINISH_FACTOR = 1.01
/** Variants kept: replaying bots take different ones so their ghosts do not stack exactly. */
const MAX_PLANS = 7
/** Steps the search may ride on past the teacher's last input (holding it) to reach the line. */
const MAX_EXTRA_STEPS = 600
const CHECKPOINT_EVERY = 25
/** Only the last stretch is perturbed: earlier changes have too long to diverge. */
const SEARCH_MAX_STEPS = 1500
const SEARCH_STRIDE = 10
const LIFT_STEPS = [2, 3, 5, 8, 12, 18, 27, 40, 60, 90]
/** Simulated steps between yields, so the runner can keep within its time budget. */
const STEPS_PER_YIELD = 400

export type ReplayPlan = { inputs: Uint8Array; timeCs: number; persp: boolean }
export type PhotoFinish = { teacherTimeCs: number; targetCs: number; plans: ReplayPlan[] }
export type PhotoFinishOutcome = { ok: true; photo: PhotoFinish } | { ok: false; reason: string }

/** Runs `fn` with the physics' perspective switch set (collision depends on it), then restores it. */
export function withPerspective<T>(persp: boolean, fn: () => T): T {
  const prev = LevelLoader.isEnabledPerspective
  LevelLoader.isEnabledPerspective = persp
  try {
    return fn()
  } finally {
    LevelLoader.isEnabledPerspective = prev
  }
}

export function parseInputs(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length)
  for (let i = 0; i < hex.length; i++) out[i] = parseInt(hex[i], 16) & 15
  return out
}

/** RiderSim's run timer, step by step. */
type Clock = { runMs: number; timerRunning: boolean }
type StepResult = 'ok' | 'crash' | number

function step(p: GamePhysics, bits: number, clock: Clock): StepResult {
  p.setInputBits(bits)
  if (clock.timerRunning) clock.runMs += RUN_MS_PER_STEP
  const res = p.updatePhysics()
  if (res === 3 || res === 5) return 'crash'
  if (res === 4) {
    clock.runMs = 0
  } else if (res === 1 || res === 2) {
    if (res === 2) clock.runMs -= 10
    return Math.trunc(clock.runMs / 10)
  }
  clock.timerRunning = res !== 4
  return 'ok'
}

type Checkpoint = { at: number; phys: GamePhysics; clock: Clock }

/**
 * A resumable job (one generator step per slice of work). The caller must keep the level loaded
 * and wrap every resume in withPerspective(persp, ...).
 */
export function* photoFinishJob(loader: LevelLoader, league: number, hex: string, persp: boolean, claimedCs: number): Generator<void, PhotoFinishOutcome> {
  const inputs = parseInputs(hex)
  const fresh = () => {
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(league)
    return p
  }
  const p = fresh()
  p.resetSmth(true)
  const clock: Clock = { runMs: 0, timerRunning: false }

  // 1. The inputs must reproduce the claimed finish exactly, or this is not the same run.
  const L = inputs.length
  const searchFrom = Math.max(Math.floor(L / 2), L - SEARCH_MAX_STEPS)
  const checkpoints: Checkpoint[] = []
  let finishedAt = -1
  for (let i = 0; i < L; i++) {
    if (i >= searchFrom && (i - searchFrom) % CHECKPOINT_EVERY === 0) {
      const c = fresh()
      c.copyStateFrom(p)
      checkpoints.push({ at: i, phys: c, clock: { ...clock } })
    }
    const r = step(p, inputs[i], clock)
    if (r === 'crash') return { ok: false, reason: `the inputs crash at step ${i} of ${L}` }
    if (typeof r === 'number') {
      if (r !== claimedCs) return { ok: false, reason: `the inputs finish in ${r} cs, not ${claimedCs}` }
      finishedAt = i
      break
    }
    if (i % STEPS_PER_YIELD === 0) yield
  }
  if (finishedAt < 0) return { ok: false, reason: `the inputs (${L} steps) end before the finish` }

  // 2. Lose ~1%: lift (clear throttle) or brake for k steps at S, then resume the teacher's inputs.
  const target = claimedCs + Math.max(1, Math.round(claimedCs * (PHOTO_FINISH_FACTOR - 1)))
  const found: ReplayPlan[] = []
  const scratch = fresh()
  let sinceYield = 0
  for (let S = finishedAt - SEARCH_STRIDE; S >= searchFrom; S -= SEARCH_STRIDE) {
    const cp = [...checkpoints].reverse().find((c) => c.at <= S)
    if (cp === undefined) break
    for (const brake of [false, true]) {
      for (const k of LIFT_STEPS) {
        scratch.copyStateFrom(cp.phys)
        const c: Clock = { ...cp.clock }
        const used = Array.from(inputs.subarray(0, cp.at))
        let result: StepResult = 'ok'
        let last = inputs[Math.min(finishedAt, L - 1)]
        for (let i = cp.at; result === 'ok' && i < finishedAt + k + MAX_EXTRA_STEPS; i++) {
          let bits: number
          if (i < S) bits = inputs[i]
          else if (i < S + k) bits = (inputs[i] ?? last) & ~1 & ~2 | (brake ? 2 : 0)
          else bits = i < L ? inputs[i] : last
          if (i < L) last = inputs[i]
          used.push(bits)
          result = step(scratch, bits, c)
          sinceYield++
        }
        if (sinceYield >= STEPS_PER_YIELD) {
          sinceYield = 0
          yield
        }
        if (typeof result !== 'number') continue
        if (result > claimedCs) found.push({ inputs: Uint8Array.from(used), timeCs: result, persp })
        // A longer lift only loses more time.
        if (result > target + Math.max(2, Math.round(claimedCs * 0.01))) break
      }
    }
    if (found.filter((f) => Math.abs(f.timeCs - target) <= 1).length >= MAX_PLANS) break
  }
  if (found.length === 0) return { ok: false, reason: 'no slowed variant reached the finish' }
  found.sort((a, b) => Math.abs(a.timeCs - target) - Math.abs(b.timeCs - target) || a.timeCs - b.timeCs)
  return { ok: true, photo: { teacherTimeCs: claimedCs, targetCs: target, plans: found.slice(0, MAX_PLANS) } }
}
