// Runs the server's bots headlessly and feeds them into the match (multi.md §10.1).
import type { LevelLoader } from '../../src/LevelLoader.ts'
import type { HostConfig, MapInfo } from '../../src/mp/protocol.ts'
import type { Match, PlayerRecord } from '../Match.ts'
import { assignHue } from '../names.ts'
import { RiderSim, type BotPolicy, type RiderEvent } from '../RiderSim.ts'
import { assignSkills, policyFor } from './skill.ts'

export const BOT_NAMES = ['Rusty', 'Sprocket', 'Throttle', 'Wheelie', 'Nitro', 'Flux', 'Apex'] as const
export const BOT_CPU_BUDGET_MS = 8
/** A bot whose run has not improved its progress for this long gives up and respawns. */
const STUCK_RESPAWN_MS = 15000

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
  policy: BotPolicy
  runBestProgress: number
  lastImproveAt: number
}

export class BotDriver {
  private readonly loader: LevelLoader
  private readonly match: Match
  private readonly bots: Bot[] = []
  readonly scheduler = new BotScheduler()
  private rr = 0

  constructor(loader: LevelLoader, match: Match, config: HostConfig, skills = assignSkills(config.bots)) {
    this.loader = loader
    this.match = match
    const hues = match.all().map((p) => p.hue)
    for (let i = 0; i < skills.length; i++) {
      const hue = assignHue(hues)
      hues.push(hue)
      const rec = match.addBot({ name: `Bot ${BOT_NAMES[i % BOT_NAMES.length]}`, hue })
      const sim = new RiderSim(loader)
      sim.physics.setMode(1)
      this.bots.push({ rec, skill: skills[i], sim, policy: policyFor(skills[i], this.scheduler), runBestProgress: 0, lastImproveAt: 0 })
    }
  }

  getBots(): ReadonlyArray<{ id: string; skill: number }> {
    return this.bots.map((b) => ({ id: b.rec.id, skill: b.skill }))
  }

  onMap(map: MapInfo): void {
    this.loader.loadLevel(map.level, map.track)
    for (const b of this.bots) {
      b.sim.physics.setMotoLeague(map.league)
      b.sim.state = 'waiting'
      b.policy.reset()
      b.runBestProgress = 0
    }
  }

  tick(now: number): void {
    const phase = this.match.phase(now)
    if (phase !== 'racing') {
      for (const b of this.bots) b.sim.state = 'waiting'
      return
    }
    this.scheduler.beginTick()
    const n = this.bots.length
    this.rr = (this.rr + 1) % Math.max(1, n)
    for (let k = 0; k < n; k++) {
      const b = this.bots[(this.rr + k) % n]
      const events: RiderEvent[] = []
      if (b.sim.state === 'waiting') {
        b.sim.spawn(now, b.policy, events)
        b.runBestProgress = 0
        b.lastImproveAt = now
      }
      events.push(...b.sim.tick(now, b.policy))
      if (b.sim.state === 'riding' && now - b.lastImproveAt > STUCK_RESPAWN_MS) {
        b.sim.spawn(now, b.policy, events)
        b.runBestProgress = 0
        b.lastImproveAt = now
      }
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
}
