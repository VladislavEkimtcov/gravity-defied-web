// Runs the server's bots headlessly and feeds them into the match (multi.md §10.1).
import type { GamePhysics } from '../../src/GamePhysics.ts'
import { LevelLoader } from '../../src/LevelLoader.ts'
import type { GhostSnap, HostConfig, MapInfo } from '../../src/mp/protocol.ts'
import type { Match, PlayerRecord } from '../Match.ts'
import { hueForSkill } from '../names.ts'
import { RiderSim, type BotPolicy, type RiderEvent } from '../RiderSim.ts'
import { AneInferenceClient } from './AneClient.ts'
import { NeuralBatcher } from './NeuralPolicy.ts'
import { readPose } from './HeuristicPolicy.ts'
import { Mimic, TeacherBoard, type TeacherRun } from './Mimic.ts'
import { photoFinishJob, withPerspective, type PhotoFinish, type PhotoFinishOutcome, type ReplayPlan } from './PhotoFinish.ts'
import { assignSkills, policyFor } from './skill.ts'

export const BOT_NAMES = ['Rusty', 'Sprocket', 'Throttle', 'Wheelie', 'Nitro', 'Flux', 'Apex'] as const
export const BOT_CPU_BUDGET_MS = 8
/** A bot whose run has not improved its progress for this long gives up and respawns. */
const STUCK_RESPAWN_MS = 15000

/** Trust at which a bot stops steering toward the teacher and replays its run outright. */
export const REPLAY_AT_TRUST = 1
/** Time per tick the photo-finish search may use, on top of the bots themselves. */
const PHOTO_JOB_MS = 2

/**
 * Wraps a bot's own policy. On each spawn it asks whether to replay a photo-finish plan; if so,
 * that run is the teacher's exact inputs (slowed ~1%), otherwise the bot rides its own way.
 */
export class ReplayGate implements BotPolicy {
  readonly inner: BotPolicy
  private readonly choose: () => ReplayPlan | null
  plan: ReplayPlan | null = null
  private stepIdx = 0
  replays = 0

  constructor(inner: BotPolicy, choose: () => ReplayPlan | null) {
    this.inner = inner
    this.choose = choose
  }

  reset(): void {
    this.inner.reset()
    this.plan = null
  }

  onSpawn(p: GamePhysics): void {
    this.inner.onSpawn(p)
    this.plan = this.choose()
    this.stepIdx = 0
    if (this.plan !== null) {
      p.isGenerateInputAI = false
      this.replays++
    }
  }

  prepare(p: GamePhysics): boolean {
    return this.plan === null && this.inner.prepare !== undefined && this.inner.prepare(p)
  }

  apply(p: GamePhysics): void {
    const plan = this.plan
    if (plan === null) return this.inner.apply(p)
    const n = plan.inputs.length
    p.setInputBits(n === 0 ? 0 : plan.inputs[Math.min(this.stepIdx++, n - 1)])
  }

  /** The perspective setting this run's physics must use (the teacher's, while replaying). */
  perspective(fallback: boolean): boolean {
    return this.plan?.persp ?? fallback
  }
}

/** Caps planning time per server tick; planners reuse their shifted plan when over budget. */
export class BotScheduler {
  private spentMs = 0
  readonly budgetMs: number

  constructor(budgetMs = BOT_CPU_BUDGET_MS) {
    this.budgetMs = budgetMs
  }

  beginTick(): void {
    this.spentMs = 0
  }

  /** A replan may start if its estimated cost fits; the first one in a tick always may. */
  canPlan(estimateMs = 0): boolean {
    return this.spentMs === 0 || this.spentMs + estimateMs <= this.budgetMs
  }

  spend(ms: number): void {
    this.spentMs += ms
  }

  spent(): number {
    return this.spentMs
  }
}

type Bot = {
  rec: PlayerRecord
  skill: number
  sim: RiderSim
  policy: ReplayGate
  index: number
  runBestProgress: number
  lastImproveAt: number
  mimic: Mimic
  /** Furthest front-wheel x this run, and the last run already judged against the teacher. */
  runMaxX: number
  judgedRunId: number
}

export class BotDriver {
  private readonly loader: LevelLoader
  private readonly match: Match
  private readonly bots: Bot[] = []
  readonly scheduler = new BotScheduler()
  /** The best human run on this map, which the bots learn from. */
  readonly board = new TeacherBoard()
  /** Exact replays of the teacher's run that finish just behind it, once worked out. */
  photo: PhotoFinish | null = null
  private job: { gen: Generator<void, PhotoFinishOutcome>; persp: boolean; teacher: TeacherRun } | null = null
  private seenVersion = -1
  onPhotoFinish: ((t: TeacherRun, o: PhotoFinishOutcome) => void) | null = null
  private league = 0
  private rr = 0
  private ane: AneInferenceClient | null = null
  private batcher: NeuralBatcher | null = null

  constructor(loader: LevelLoader, match: Match, config: HostConfig, skills = assignSkills(config.bots)) {
    this.loader = loader
    this.match = match
    const neural = config.botMode === 'neural'
    if (neural && skills.length > 0) {
      this.ane = new AneInferenceClient()
      this.batcher = new NeuralBatcher(this.ane, this.scheduler)
    }
    try {
      for (let i = 0; i < skills.length; i++) {
        const hue = hueForSkill(skills[i])
        const rec = match.addBot({ name: `Bot ${BOT_NAMES[i % BOT_NAMES.length]}`, hue })
        const sim = new RiderSim(loader)
        sim.physics.setMode(1)
        const mimic = new Mimic(this.board)
        if (neural) mimic.forcedW = 0
        const index = i
        const policy = new ReplayGate(policyFor(skills[i], this.scheduler, Math.random, mimic, this.ane, this.batcher), () => this.planFor(index, mimic))
        this.bots.push({ rec, skill: skills[i], sim, policy, index, runBestProgress: 0, lastImproveAt: 0, mimic, runMaxX: -Infinity, judgedRunId: 0 })
      }
    } catch (err) {
      this.ane?.close()
      this.ane = null
      this.batcher = null
      throw err
    }
  }

  isNeural(): boolean {
    return this.ane !== null
  }

  dispose(): void {
    this.ane?.close()
    this.ane = null
    this.batcher = null
  }

  getBots(): ReadonlyArray<{ id: string; skill: number; copying: number; failures: number; replays: number }> {
    return this.bots.map((b) => ({ id: b.rec.id, skill: b.skill, copying: b.mimic.peakWeight(), failures: b.mimic.failures, replays: b.policy.replays }))
  }

  /** A bot that has come to trust the teacher completely replays it; each takes its own variant. */
  private planFor(index: number, mimic: Mimic): ReplayPlan | null {
    const photo = this.photo
    if (photo === null || mimic.forcedW === 0 || mimic.peakWeight() < REPLAY_AT_TRUST) return null
    return photo.plans[index % photo.plans.length]
  }

  /** Starts, advances or drops the photo-finish search for the current teacher. */
  private runPhotoJob(budgetMs: number): void {
    if (this.board.version !== this.seenVersion) {
      this.seenVersion = this.board.version
      this.photo = null
      this.job = null
      const t = this.board.teacher
      if (t !== null && t.finished && t.timeCs !== null && t.inputs !== null && t.persp !== null) {
        const persp = t.persp
        this.job = { gen: photoFinishJob(this.loader, this.league, t.inputs, persp, t.timeCs), persp, teacher: t }
      }
    }
    const job = this.job
    if (job === null) return
    const t0 = performance.now()
    while (performance.now() - t0 < budgetMs) {
      const r = withPerspective(job.persp, () => job.gen.next())
      if (r.done) {
        this.job = null
        if (r.value.ok) this.photo = r.value.photo
        this.onPhotoFinish?.(job.teacher, r.value)
        return
      }
    }
  }

  /** Bench and tests: finish any pending photo-finish search now. */
  settlePhotoJob(): void {
    this.runPhotoJob(Infinity)
  }

  /** Bench only: bots ignore the teacher. */
  disableMimic(): void {
    for (const b of this.bots) b.mimic.forcedW = 0
  }

  // --- watching the humans (call only for accepted human messages while racing) ---

  observeRunStart(id: string, name: string, runId: number, persp?: 0 | 1): void {
    this.board.runStart(id, name, runId, persp)
  }

  observeState(id: string, name: string, runId: number, runCs: number, s: GhostSnap, inputs?: string): void {
    this.board.state(id, name, runId, runCs, s, inputs)
  }

  observeCrash(id: string, runId: number, inputs?: string): void {
    this.board.crash(id, runId, inputs)
  }

  observeFinish(id: string, runId: number, timeCs: number, inputs?: string): void {
    this.board.finish(id, runId, timeCs, inputs)
  }

  /** A bot run that ended without finishing: a lesson if the teacher got further. */
  private judgeFail(b: Bot, runId: number): void {
    if (b.judgedRunId === runId || b.runMaxX === -Infinity) return
    b.judgedRunId = runId
    b.mimic.onFail(b.runMaxX)
  }

  onMap(map: MapInfo): void {
    this.loader.loadLevel(map.level, map.track)
    this.league = map.league
    for (const b of this.bots) {
      b.sim.physics.setMotoLeague(map.league)
      b.sim.state = 'waiting'
      b.policy.reset()
      b.runBestProgress = 0
      b.mimic.reset()
      b.runMaxX = -Infinity
    }
    this.board.reset()
  }

  tick(now: number): void {
    const phase = this.match.phase(now)
    if (phase !== 'racing') {
      for (const b of this.bots) b.sim.state = 'waiting'
      this.runPhotoJob(PHOTO_JOB_MS)
      return
    }
    this.scheduler.beginTick()
    const n = this.bots.length
    this.rr = (this.rr + 1) % Math.max(1, n)
    const basePersp = LevelLoader.isEnabledPerspective
    try {
      // Bots step in lockstep: each round advances every bot to its next neural inference (or the
      // end of its tick), then one batched ANE call answers them all.
      let live: Generator<void, void, void>[] = []
      for (let k = 0; k < n; k++) live.push(this.tickBot(this.bots[(this.rr + k) % n], now, basePersp))
      while (live.length > 0) {
        const next: Generator<void, void, void>[] = []
        for (const g of live) if (!g.next().done) next.push(g)
        this.batcher?.flush()
        live = next
      }
    } finally {
      LevelLoader.isEnabledPerspective = basePersp
    }
    this.runPhotoJob(Math.min(PHOTO_JOB_MS, Math.max(0.5, BOT_CPU_BUDGET_MS - this.scheduler.spent())))
  }

  private *tickBot(b: Bot, now: number, basePersp: boolean): Generator<void, void, void> {
    const events: RiderEvent[] = []
    if (b.sim.state === 'waiting') {
      b.sim.spawn(now, b.policy, events)
      b.runBestProgress = 0
      b.lastImproveAt = now
    }
    const steps = b.sim.tickSteps(now, b.policy, this.batcher !== null)
    let simEvents: RiderEvent[]
    for (;;) {
      // A replayed run uses its teacher's perspective setting, which the collision depends on;
      // it is a global, so set it again whenever this bot resumes.
      LevelLoader.isEnabledPerspective = b.policy.perspective(basePersp)
      const r = steps.next()
      if (r.done) {
        simEvents = r.value
        break
      }
      yield
    }
    for (const ev of simEvents) {
      // A crash is judged before a same-tick respawn resets the run's frontier.
      if (ev.type === 'crash') this.judgeFail(b, ev.runId)
      else if (ev.type === 'finish') {
        b.judgedRunId = ev.runId
        b.mimic.onFinish(ev.timeCs)
      } else b.runMaxX = -Infinity
      events.push(ev)
    }
    if (b.sim.state === 'riding') b.runMaxX = Math.max(b.runMaxX, readPose(b.sim.physics).fx)
    if (b.sim.state === 'riding' && now - b.lastImproveAt > STUCK_RESPAWN_MS) {
      this.judgeFail(b, b.sim.runId)
      b.runMaxX = -Infinity
      b.sim.spawn(now, b.policy, events)
      b.runBestProgress = 0
      b.lastImproveAt = now
    }
    // A respawn this tick may have switched between replaying and riding.
    LevelLoader.isEnabledPerspective = b.policy.perspective(basePersp)
    for (const ev of events) {
      if (ev.type === 'runStart') {
        b.runBestProgress = 0
        b.lastImproveAt = now
        this.match.reportRunStart(b.rec.id, ev.runId)
      } else if (ev.type === 'crash') {
        this.match.reportCrash(b.rec.id, ev.runId, ev.progressF16, now)
      } else {
        this.match.reportFinish(b.rec.id, ev.runId, ev.timeCs, now)
      }
    }
    const progress = b.sim.progressF16()
    if (progress > b.runBestProgress + 64) {
      b.runBestProgress = progress
      b.lastImproveAt = now
    }
    this.match.reportState(b.rec.id, b.sim.runId, progress, b.sim.snapshot(), now)
  }
}
