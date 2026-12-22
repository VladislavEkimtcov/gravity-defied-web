// Runs the server's bots headlessly and feeds them into the match (multi.md §10.1).
import type { GamePhysics } from '../../src/GamePhysics.ts'
import { LevelLoader } from '../../src/LevelLoader.ts'
import { goesPastFinish, modeOf, ridesCheckpoints } from '../../src/mp/modes.ts'
import { type GhostFx, type GhostSnap, type HostConfig, type MapInfo } from '../../src/mp/protocol.ts'
import { StuntTracker } from '../../src/mp/StuntTracker.ts'
import type { Match, PlayerRecord } from '../Match.ts'
import { hueForSkill } from '../names.ts'
import { RiderSim, type BotPolicy, type RiderEvent } from '../RiderSim.ts'
import { AneInferenceClient } from './AneClient.ts'
import { NeuralBatcher, NeuralPolicy, STYLE_CODES, type Personality } from './NeuralPolicy.ts'
import { readPose } from './HeuristicPolicy.ts'
import { Mimic, TeacherBoard, type TeacherRun } from './Mimic.ts'
import { photoFinishJob, withPerspective, type PhotoFinish, type PhotoFinishOutcome, type ReplayPlan } from './PhotoFinish.ts'
import { assignSkills, policyFor, topSpeedFor } from './skill.ts'
import { settledRoadAhead, TrailCaution } from './TrailCaution.ts'
import { pickKids, type Kid } from './chat/kids.ts'

export const BOT_NAMES = ['Rusty', 'Sprocket', 'Throttle', 'Wheelie', 'Nitro', 'Flux', 'Apex'] as const

/** A neural flavor bot's character: its reward blend, and whether it shows off (stunt reports, rainbow). */
export type BotFlavor = { personality: Personality; stunts: boolean; fx?: GhostFx }

/** Flavors by bot slot, matching the names: Rusty rides safe, Wheelie is the stuntman, and so on. */
export function flavorForBot(index: number, rand: () => number = Math.random): BotFlavor {
  const p = (speed: number, safe: number, stunt: number, human: number): Personality => ({ speed, safe, stunt, human })
  switch (index % BOT_NAMES.length) {
    case 0:
      return { personality: p(0, 1, 0, 0), stunts: false }
    case 1:
      return { personality: p(0, 0, 0, 1), stunts: false }
    case 2:
      return { personality: p(1, 0, 0, 0), stunts: false }
    case 3:
      return { personality: p(0, 0, 1, 0), stunts: true, fx: 'rainbow' }
    case 4:
      return { personality: p(0.5, 0, 0.5, 0), stunts: true }
    case 5: {
      const w = [0, 0, 0, 0].map(() => -Math.log(Math.max(1e-6, rand())))
      const s = w.reduce((a, b) => a + b, 0)
      return { personality: p(w[0] / s, w[1] / s, w[2] / s, w[3] / s), stunts: false }
    }
    default:
      return { personality: p(0.7, 0, 0, 0.3), stunts: false }
  }
}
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

  /** Holds the bot back above its top speed, and where it breaks new ground on Rainbow Road. */
  readonly caution = new TrailCaution()

  reset(): void {
    this.inner.reset()
    this.caution.reset()
    this.plan = null
  }

  onSpawn(p: GamePhysics): void {
    this.inner.onSpawn(p)
    this.caution.reset()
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

  /** Called after each physics step (stunt tracking for show-off bots). */
  stepHook: (() => void) | null = null

  afterStep(p: GamePhysics): void {
    this.inner.afterStep?.(p)
    this.stepHook?.()
  }

  apply(p: GamePhysics): void {
    const plan = this.plan
    if (plan === null) {
      this.inner.apply(p)
      this.caution.apply(p)
      return
    }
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
  /** Stunt-minded flavor bots report their stunts like players do. */
  stunts: StuntTracker | null
  /** Whether this bot continues onto Rainbow Road after finishing the current map. */
  continueAfterFinish: boolean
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
  /** The furthest anyone has been on this map (file units): up to a little past it, Rainbow Road has settled. */
  private trail = -Infinity
  /** Rainbow Road after the finish (any mode): some bots keep riding past the flag. */
  private readonly rainbow: boolean
  /** Rainbow Road - Next track: this driver appends the pack's next tracks itself (the AI and Markov-style builders' road comes from the server). */
  private readonly rainbowNext: boolean
  /** Checkpoints: bots ride the one long road from checkpoint to checkpoint, on their own (no teacher). */
  private readonly checkpoints: boolean
  private ane: AneInferenceClient | null = null
  private batcher: NeuralBatcher | null = null
  /** Talking bots (config.botTalk): player id -> the kid it plays. */
  readonly kids = new Map<string, Kid>()

  constructor(loader: LevelLoader, match: Match, config: HostConfig, skills = assignSkills(config.bots)) {
    this.loader = loader
    this.match = match
    const mode = modeOf(config)
    this.rainbow = goesPastFinish(mode)
    this.rainbowNext = this.rainbow && mode.road === 'next-tracks'
    this.checkpoints = ridesCheckpoints(mode)
    const neural = config.botMode === 'neural'
    if (neural && skills.length > 0) {
      this.ane = new AneInferenceClient()
      this.batcher = new NeuralBatcher(this.ane, this.scheduler)
    }
    const talk = config.botTalk === 'ru' || config.botTalk === 'en' ? pickKids(config.botTalk, skills.length) : null
    try {
      for (let i = 0; i < skills.length; i++) {
        const hue = hueForSkill(skills[i])
        const flavor = this.ane?.flavors ? flavorForBot(i) : null
        const kid = talk?.[i]
        const name = `Bot ${kid?.handle ?? BOT_NAMES[i % BOT_NAMES.length]}`
        const rec = match.addBot({ name, hue, ...(flavor?.fx ? { fx: flavor.fx } : {}) })
        if (kid !== undefined) this.kids.set(rec.id, kid)
        const sim = new RiderSim(loader)
        sim.physics.setMode(1)
        const mimic = new Mimic(this.board)
        if (neural) mimic.forcedW = 0
        const index = i
        const inner = policyFor(skills[i], this.scheduler, Math.random, mimic, this.ane, this.batcher)
        if (flavor !== null && inner instanceof NeuralPolicy) inner.setFlavor(flavor.personality, Math.floor(Math.random() * STYLE_CODES))
        const policy = new ReplayGate(inner, () => this.planFor(index, mimic))
        if (!neural) {
          policy.caution.topSpeed = topSpeedFor(skills[i])
          policy.caution.mimic = mimic
        }
        const stunts = flavor?.stunts ? new StuntTracker(sim.physics) : null
        if (stunts !== null) policy.stepHook = () => stunts.step()
        const bot: Bot = { rec, skill: skills[i], sim, policy, index, runBestProgress: 0, lastImproveAt: 0, mimic, runMaxX: -Infinity, judgedRunId: 0, stunts, continueAfterFinish: false }
        if (this.rainbow) {
          sim.continueOnFinish = () => bot.continueAfterFinish
        }
        this.bots.push(bot)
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
    if (this.checkpoints) return // a run here starts at any checkpoint: nothing to compare or replay
    this.board.runStart(id, name, runId, persp)
  }

  observeState(id: string, name: string, runId: number, runCs: number, s: GhostSnap, inputs?: string): void {
    if (this.checkpoints) return
    this.board.state(id, name, runId, runCs, s, inputs)
  }

  observeCrash(id: string, runId: number, inputs?: string): void {
    if (this.checkpoints) return
    this.board.crash(id, runId, inputs)
  }

  observeFinish(id: string, runId: number, timeCs: number, inputs?: string): void {
    if (this.checkpoints) return
    this.board.finish(id, runId, timeCs, inputs)
  }

  /** A bot run that ended without finishing: a lesson if the teacher got further. */
  private judgeFail(b: Bot, runId: number): void {
    if (b.judgedRunId === runId || b.runMaxX === -Infinity) return
    b.judgedRunId = runId
    b.mimic.onFail(b.runMaxX)
  }

  onMap(map: MapInfo): void {
    const road = this.checkpoints ? this.loader.loadJoinedTracks(map.level, map.track) : null
    if (road === null) this.loader.loadLevel(map.level, map.track)
    if (this.rainbowNext) {
      this.loader.appendNextTrack()
    }
    this.league = map.league
    this.trail = -Infinity
    for (const b of this.bots) {
      b.sim.setRoad(road?.gates ?? null)
      b.sim.physics.setMotoLeague(map.league)
      b.sim.state = 'waiting'
      b.policy.reset()
      b.runBestProgress = 0
      b.mimic.reset()
      b.runMaxX = -Infinity
      b.continueAfterFinish = this.rainbow && Math.random() < 0.5
    }
    if (this.rainbow && this.bots.length >= 2) {
      const continuers = this.bots.filter((b) => b.continueAfterFinish).length
      if (continuers === 0) {
        this.bots[Math.floor(Math.random() * this.bots.length)].continueAfterFinish = true
      } else if (continuers === this.bots.length) {
        this.bots[Math.floor(Math.random() * this.bots.length)].continueAfterFinish = false
      }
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
    this.updateUrgency()
    if (this.rainbow) this.updateCaution()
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
    if (this.rainbowNext && n > 0) {
      let maxX = -Infinity
      for (const b of this.bots) {
        const front = b.sim.physics.bikeParts[1].motoComponents[5].xF16
        const rear = b.sim.physics.bikeParts[2].motoComponents[5].xF16
        const x = Math.max(front, rear) >> 1
        if (x > maxX) maxX = x
      }
      if (maxX > -Infinity) this.loader.ensureRainbowAhead(maxX)
    }
    this.runPhotoJob(Math.min(PHOTO_JOB_MS, Math.max(0.5, BOT_CPU_BUDGET_MS - this.scheduler.spent())))
  }

  /**
   * Race awareness for flavor bots: a bot behind the leader's best time (or without one while
   * someone has finished) leans toward its speed head; the leader, or anyone while nobody has
   * finished, rides its own personality.
   */
  private updateUrgency(): void {
    let leader: number | null = null
    for (const p of this.match.all()) if (p.bestTimeCs !== null && (leader === null || p.bestTimeCs < leader)) leader = p.bestTimeCs
    for (const b of this.bots) {
      const inner = b.policy.inner
      if (!(inner instanceof NeuralPolicy)) continue
      const own = b.rec.bestTimeCs
      inner.setUrgency(leader !== null && (own === null || own > leader) ? 1 : 0)
    }
  }

  /** Rainbow Road flies into place ahead of the front rider: tells each bot how much settled road it has. */
  private updateCaution(): void {
    const level = this.loader.gameLevel
    if (level === null) return
    for (const p of this.match.all()) {
      if (p.lastSnap !== null) this.trail = Math.max(this.trail, p.lastSnap.p[2] / 16384, p.lastSnap.p[4] / 16384)
    }
    for (const b of this.bots) b.policy.caution.settledAhead = settledRoadAhead(level, readPose(b.sim.physics).fx, this.trail)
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
      } else if (ev.type === 'runStart') b.runMaxX = -Infinity
      events.push(ev)
    }
    if (b.sim.state === 'riding') b.runMaxX = Math.max(b.runMaxX, readPose(b.sim.physics).fx)
    if (b.sim.state === 'riding' && (now - b.lastImproveAt > STUCK_RESPAWN_MS || b.sim.isBehindCheckpoint())) {
      this.judgeFail(b, b.sim.runId)
      b.runMaxX = -Infinity
      b.sim.spawn(now, b.policy, events)
      b.runBestProgress = 0
      b.lastImproveAt = now
    }
    // A respawn this tick may have switched between replaying and riding.
    LevelLoader.isEnabledPerspective = b.policy.perspective(basePersp)
    if (b.stunts !== null) {
      // Stunts completed this tick belong to the current run, unless it was just replaced.
      const reports = b.stunts.takeReports()
      if (!events.some((ev) => ev.type === 'runStart')) for (const rep of reports) this.match.reportStunt(b.rec.id, b.sim.runId, rep, now)
    }
    for (const ev of events) {
      if (ev.type === 'runStart') {
        b.stunts?.reset()
        b.runBestProgress = 0
        b.lastImproveAt = now
        this.match.reportRunStart(b.rec.id, ev.runId)
      } else if (ev.type === 'crash') {
        this.match.reportCrash(b.rec.id, ev.runId, ev.progressF16, now)
      } else if (ev.type === 'segment') {
        this.match.reportSegment(b.rec.id, ev.runId, ev.seg, ev.timeCs, now)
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
