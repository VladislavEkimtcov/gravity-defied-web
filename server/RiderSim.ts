// Headless run state machine mirroring app.ts outerStep / goalLoopStep (multi.md §6.7).
import { GamePhysics } from '../src/GamePhysics.ts'
import type { LevelLoader } from '../src/LevelLoader.ts'
import { isBehindGate, type CareerGate } from '../src/mp/career.ts'
import { PHYSICS_STEPS_PER_TICK, RUN_MS_PER_STEP, type GhostSnap } from '../src/mp/protocol.ts'

export interface BotPolicy {
  reset(): void
  onSpawn(p: GamePhysics): void
  apply(p: GamePhysics): void
  /**
   * Optional batched-inference hook, called before apply() when the caller steps several riders
   * in lockstep (RiderSim.tickSteps with batched = true). Returning true means the policy queued
   * work that the caller must complete (e.g. NeuralBatcher.flush) before resuming the step.
   */
  prepare?(p: GamePhysics): boolean
  /** Optional: called after every physics step the policy drove (e.g. stunt tracking). */
  afterStep?(p: GamePhysics): void
}

export type RiderEvent =
  | { type: 'runStart'; runId: number }
  | { type: 'crash'; runId: number; progressF16: number }
  | { type: 'finish'; runId: number; timeCs: number }
  | { type: 'segment'; runId: number; seg: number; timeCs: number }

export type RiderState = 'waiting' | 'riding' | 'crashPending' | 'goal'

export class RiderSim {
  readonly physics: GamePhysics
  runId = 0
  runMs = 0
  timerRunning = false
  state: RiderState = 'waiting'
  respawnAt = 0
  crashDeadline = 0
  /** Physics steps simulated in the current run. */
  runSteps = 0
  /** Optional predicate called on finish; returning true keeps riding instead of entering the goal respawn loop. */
  continueOnFinish: (() => boolean) | null = null

  /** Career Runner: the road's segments and the one this rider is on. */
  private gates: CareerGate[] | null = null
  seg = 0

  constructor(loader: LevelLoader) {
    this.physics = new GamePhysics(loader, 'sim')
  }

  /** Career Runner: puts the rider on the first segment of a road (null: back to one track). */
  setCareer(gates: CareerGate[] | null): void {
    this.gates = gates
    this.seg = 0
    this.physics.setGate(gates === null ? null : gates[0])
  }

  /** Career Runner: the rider rolled back past the last checkpoint. */
  isBehindCheckpoint(): boolean {
    const gate = this.physics.getGate()
    return gate !== null && isBehindGate(gate, this.physics.getSimPart(0).xF16)
  }

  spawn(now: number, policy: BotPolicy, events: RiderEvent[]): void {
    void now
    this.physics.resetSmth(true)
    this.runMs = 0
    this.timerRunning = false
    this.crashDeadline = 0
    this.respawnAt = 0
    this.runSteps = 0
    ++this.runId
    this.state = 'riding'
    policy.onSpawn(this.physics)
    this.physics.syncRenderStateFromSimulation()
    events.push({ type: 'runStart', runId: this.runId })
  }

  tick(now: number, policy: BotPolicy): RiderEvent[] {
    const steps = this.tickSteps(now, policy, false)
    for (;;) {
      const r = steps.next()
      if (r.done) return r.value
    }
  }

  /** tick() as a generator that, when batched, yields before each apply() whose policy queued work in prepare(). */
  *tickSteps(now: number, policy: BotPolicy, batched: boolean): Generator<void, RiderEvent[], void> {
    const events: RiderEvent[] = []
    if (this.state === 'waiting') {
      return events
    }
    if (this.state === 'crashPending') {
      if (now >= this.respawnAt) this.spawn(now, policy, events)
      return events
    }
    if (this.state === 'goal') {
      if (now >= this.respawnAt) {
        this.spawn(now, policy, events)
        return events
      }
      for (let i = 0; i < PHYSICS_STEPS_PER_TICK; i++) {
        this.physics.setInputDirection(0, 0)
        if (this.physics.updatePhysics() === 5) break
      }
      this.physics.syncRenderStateFromSimulation()
      return events
    }

    for (let i = 0; i < PHYSICS_STEPS_PER_TICK; i++) {
      if (batched && policy.prepare?.(this.physics)) yield
      policy.apply(this.physics)
      if (this.timerRunning) this.runMs += RUN_MS_PER_STEP
      const res = this.physics.updatePhysics()
      policy.afterStep?.(this.physics)
      this.runSteps++
      if (res === 3 && this.crashDeadline === 0) {
        this.crashDeadline = now + 3000
        events.push({ type: 'crash', runId: this.runId, progressF16: this.progressFromSim() })
      }
      if (this.crashDeadline !== 0 && this.crashDeadline < now) {
        this.spawn(now, policy, events)
        return events
      }
      if (res === 5) {
        events.push({ type: 'crash', runId: this.runId, progressF16: this.progressFromSim() })
        let wait = 1000
        if (this.crashDeadline > 0) wait = Math.min(this.crashDeadline - now, 1000)
        this.respawnAt = now + Math.max(0, wait)
        this.state = 'crashPending'
        break
      }
      if (res === 4) {
        this.runMs = 0
      } else if (res === 1 || res === 2) {
        if (res === 2) this.runMs -= 10
        if (this.gates !== null) {
          events.push({ type: 'segment', runId: this.runId, seg: this.seg, timeCs: Math.trunc(this.runMs / 10) })
          this.runMs = 0
          this.timerRunning = true
          if (this.seg + 1 < this.gates.length) this.physics.setGate(this.gates[++this.seg])
          continue
        }
        events.push({ type: 'finish', runId: this.runId, timeCs: Math.trunc(this.runMs / 10) })
        this.timerRunning = true
        if (this.continueOnFinish !== null && this.continueOnFinish()) {
          continue
        }
        this.state = 'goal'
        this.respawnAt = now + 1000
        break
      }
      this.timerRunning = res !== 4
    }
    this.physics.syncRenderStateFromSimulation()
    return events
  }

  private progressFromSim(): number {
    this.physics.syncRenderStateFromSimulation()
    return this.physics.getRunProgressF16()
  }

  progressF16(): number {
    return this.physics.getRunProgressF16()
  }

  snapshot(): GhostSnap {
    return this.physics.getRenderSnapshot()
  }
}
