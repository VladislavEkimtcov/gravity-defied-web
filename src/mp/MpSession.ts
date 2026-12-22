// Client-side multiplayer controller owned by app.ts (multi.md §7.4).
import type { GameCanvas } from '../GameCanvas.ts'
import type { GamePhysics } from '../GamePhysics.ts'
import { LevelLoader } from '../LevelLoader.ts'
import type { MenuManager, SpState } from '../MenuManager.ts'
import { Micro } from '../Micro.ts'
import { AgentClient } from './AgentClient.ts'
import { getClientId, getPlayerName } from './Cookies.ts'
import { GhostStore } from './GhostStore.ts'
import { MpClient, MpConnectError } from './MpClient.ts'
import { MpRenderer } from './MpRenderer.ts'
import { StuntTracker } from './StuntTracker.ts'
import type { RainbowDelta } from './rainbowAi.ts'
import { careerPlace, careerSegmentName, isBehindGate, type CareerRoad, type SegmentBest } from './career.ts'
import { goesPastFinish, isBuiltRoad, modeOf, ridesCheckpoints, type Mode } from './modes.ts'
import {
  CHAT_HISTORY_LIMIT,
  COUNTDOWN_MS,
  GHOST_INTERP_DELAY_MS,
  MAX_INPUT_CHUNK,
  SNAPSHOT_INTERVAL_MS,
  base64ToBytes,
  bytesToBase64,
  sanitizeChatText,
  type ChatMessage,
  type GhostSnap,
  type HostConfig,
  type MapInfo,
  type ResultsMsg,
  type RosterEntry,
  type ServerInfo,
  type StuntRow,
  type StuntWinner,
  type Standings,
  type Welcome,
} from './protocol.ts'

export type ChatEntry = ChatMessage & { receivedAt: number }

export type SessionState = 'idle' | 'connecting' | 'countdown' | 'racing' | 'results'
export type LeaveReason = 'user' | 'stopped' | 'idle' | 'lost' | 'unload'
export type SpectateMode = 'normal' | 'frontier' | 'speedster'

const SPECTATE_MODES: readonly SpectateMode[] = ['normal', 'frontier', 'speedster']
const SPECTATE_MODE_LABELS: Record<SpectateMode, string> = {
  normal: 'normal',
  frontier: 'furthest',
  speedster: 'fastest',
}
const SPECTATE_BANNER_MS = 2000
const CHECKPOINT_BANNER_MS = 3000
const BATTLE_BANNER_MS = 4000
/** How long the HUD keeps showing the time of the segment just completed. */
const SPLIT_SHOWN_MS = 5000
const SPEEDSTER_SWITCH_COOLDOWN_MS = 750
const SPEEDSTER_HYSTERESIS = 1.05

function cloneSnap(s: GhostSnap): GhostSnap {
  return { p: s.p.slice(), w: [s.w[0], s.w[1]], r: s.r, c: s.c }
}

function riderTrackX(s: GhostSnap): number {
  return s.c === 1 ? s.p[0] : Math.max(s.p[2], s.p[4])
}

export type MpSessionDeps = {
  micro: Micro
  levelLoader: LevelLoader
  gamePhysics: GamePhysics
  gameCanvas: GameCanvas
  menuManager: MenuManager
  restart(showName: boolean): void
}

export type ResultsView = { winner: ResultsMsg['winner']; rows: ResultsMsg['rows']; nextAt: number; stuntWinner: StuntWinner; segments: SegmentBest[] }

const LEAVE_ALERTS: Partial<Record<LeaveReason, string>> = {
  stopped: 'Server closed',
  idle: 'Server stopped (idle)',
  lost: 'Connection lost',
}

export class MpSession {
  readonly agent = new AgentClient()
  readonly ghosts = new GhostStore()
  readonly renderer: MpRenderer
  private readonly deps: MpSessionDeps
  private state: SessionState = 'idle'
  private client: MpClient | null = null
  private playerId = ''
  private hostFlag = false
  private server: ServerInfo | null = null
  private map: MapInfo | null = null
  /** Rainbow Road built by the server: segments of it applied on the current map. */
  private serverRoadSegments = 0
  /** Career Runner: the road, the segment the local rider is on, and the fastest rider of each segment. */
  private career: CareerRoad | null = null
  private careerSeg = 0
  private segmentBests: SegmentBest[] = []
  private lastSplit: { seg: number; timeCs: number; at: number } | null = null
  private standings: Standings = { leader: null, rows: [] }
  private roster: RosterEntry[] = []
  private results: ResultsView | null = null
  private chatMessages: ChatEntry[] = []
  private spState: SpState | null = null
  private runId = 0
  private lastStateSentAt = 0
  private runVoided = false
  private spectating = false
  private spectateMode: SpectateMode = 'normal'
  private spectateTargetId: string | null = null
  private frontierX = -Infinity
  private frontierId: string | null = null
  private frontierSnap: GhostSnap | null = null
  private frontierHolding = false
  private frontierReached100 = false
  private lastSpeedsterSwitchAt = 0
  /** Input bits of the current run not yet sent (one hex digit per physics step). */
  private pendingInputs = ''
  /** Local stunt detection for the current run. */
  private stunts: StuntTracker | null = null
  /** Stunt points this map, most first. */
  private stuntRows: StuntRow[] = []
  private unsubscribers: Array<() => void> = []
  private readonly standingsListeners = new Set<() => void>()
  private readonly chatListeners = new Set<() => void>()

  constructor(deps: MpSessionDeps) {
    this.deps = deps
    this.renderer = new MpRenderer(this, deps.gameCanvas, deps.levelLoader, deps.gamePhysics)
  }

  // --- joining / hosting ---------------------------------------------------------

  async join(target: { address: string; port: number }, name = getPlayerName(), hostToken?: string): Promise<void> {
    if (this.state !== 'idle') throw new Error('Already in a game')
    this.state = 'connecting'
    const client = new MpClient()
    let welcome: Welcome
    try {
      welcome = await client.connect(target.address, target.port, { name, clientId: getClientId(), ...(hostToken !== undefined ? { hostToken } : {}) })
    } catch (err) {
      this.state = 'idle'
      throw err
    }
    this.client = client
    this.bindClient(client)
    this.enter(welcome)
    this.deps.menuManager.closeMenusForMultiplayer()
    this.deps.micro.menuToGame()
  }

  async hostAndJoin(config: HostConfig, name = getPlayerName()): Promise<void> {
    const bytes = this.deps.levelLoader.getPackBytes()
    const pack = { hash: LevelLoader.hashPack(bytes), b64: bytesToBase64(bytes) }
    const hosted = await this.agent.host(config, pack)
    await this.join({ address: '127.0.0.1', port: hosted.port }, name, hosted.hostToken)
  }

  /** Rejoins this launcher's hosted server with host controls. */
  async rejoinHosted(name = getPlayerName()): Promise<void> {
    const h = this.agent.hosting
    if (h === null) throw new Error('Not hosting')
    await this.join({ address: '127.0.0.1', port: h.port }, name, h.hostToken)
  }

  static describeError(err: unknown): string {
    if (err instanceof MpConnectError) {
      if (err.code === 'version') return 'Different game version'
      if (err.code === 'full') return 'Server full'
    }
    return 'Could not connect'
  }

  private bindClient(client: MpClient): void {
    for (const u of this.unsubscribers) u()
    this.unsubscribers = [
      client.on('map', (m) => this.applyMap(m.map)),
      client.on('roster', (m) => this.setRoster(m.roster)),
      client.on('standings', (m) => {
        const wasOut = this.isOut()
        this.setStandings(m.standings)
        if (this.state === 'racing' && !this.spectating && this.isOut() !== wasOut) {
          this.deps.gameCanvas.scheduleGameTimerTask(wasOut ? 'Back from the afterlife!' : "You're out!", BATTLE_BANNER_MS)
        }
      }),
      client.on('ghosts', (m) => {
        for (const g of m.g) this.ghosts.push(g.id, g.runId, g.at, g.s)
      }),
      client.on('stunts', (m) => {
        this.stuntRows = m.stunts
      }),
      client.on('segments', (m) => {
        if (this.map === null || m.mapSeq !== this.map.mapSeq) return
        this.segmentBests = m.best
        for (const cb of this.standingsListeners) cb()
      }),
      client.on('results', (m) => {
        if (this.map !== null && m.mapSeq === this.map.mapSeq) {
          this.results = { winner: m.winner, rows: m.rows, nextAt: m.nextAt, stuntWinner: m.stuntWinner, segments: m.segments ?? [] }
          this.state = 'results'
        }
      }),
      client.on('chat', (m) => this.pushChat(m.msg)),
      client.on('rainbowChunk', (m) => this.applyRainbowChunk(m.mapSeq, m.from, m.deltas, m.d)),
      client.on('closed', (m) => this.leave(m.reason === 'idle' ? 'idle' : m.reason === 'stopped' ? 'stopped' : 'lost')),
      client.on('lost', () => this.leave('lost')),
      client.on('reconnected', (w) => this.onReconnected(w)),
    ]
  }

  private setStandings(standings: Standings): void {
    this.standings = standings
    // Riders in the afterlife vanish at once rather than when their last position goes stale.
    for (const r of standings.rows) if (r.out) this.ghosts.remove(r.id)
    for (const cb of this.standingsListeners) cb()
  }

  private setRoster(roster: RosterEntry[]): void {
    const keep = new Set(roster.map((r) => r.id))
    for (const id of this.ghosts.ids()) if (!keep.has(id)) this.ghosts.remove(id)
    this.roster = roster
  }

  private enter(w: Welcome): void {
    const { levelLoader, gamePhysics, gameCanvas, menuManager } = this.deps
    this.spState ??= menuManager.captureSpState() // keep the original single-player state when re-entering after a server swap
    if (w.pack.hash !== LevelLoader.hashPack(levelLoader.getPackBytes())) {
      const bytes = base64ToBytes(w.pack.b64)
      levelLoader.loadFromBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
    }
    gamePhysics.disableGenerateInputAI()
    this.playerId = w.playerId
    this.hostFlag = w.isHost
    this.server = w.server
    this.setStandings(w.standings)
    this.setRoster(w.roster)
    this.setChatHistory(w.chat)
    this.stuntRows = w.stunts ?? []
    gameCanvas.setMultiplayerRenderer(this.renderer)
    this.applyMap(w.map)
    this.resumeCareer(w)
    if (this.serverNow() >= w.map.endsAt) {
      this.state = 'results'
      this.results = { winner: w.standings.leader, rows: w.standings.rows, nextAt: w.map.resultsUntil, stuntWinner: this.stuntWinnerOf(), segments: this.segmentBests }
    }
  }

  private onReconnected(w: Welcome): void {
    // A different server (or pack) on the same address is a new match, not a continuation.
    if (this.server !== null && (w.server.serverId !== this.server.serverId || w.pack.hash !== LevelLoader.hashPack(this.deps.levelLoader.getPackBytes()))) {
      this.enter(w)
      return
    }
    this.playerId = w.playerId
    this.hostFlag = w.isHost
    this.server = w.server
    this.setStandings(w.standings)
    this.setRoster(w.roster)
    if (w.stunts !== undefined) this.stuntRows = w.stunts
    if (w.chat !== undefined) this.setChatHistory(w.chat)
    if (this.map === null || this.map.mapSeq !== w.map.mapSeq) {
      this.applyMap(w.map)
      this.resumeCareer(w)
      return
    }
    this.map = w.map // Battle Royale may have ended it early
    if (w.segments !== undefined) this.segmentBests = w.segments
    if (this.spectating) {
      this.client?.send({ t: 'spectate', on: true })
    } else if (this.state === 'racing') {
      this.client?.send({ t: 'runStart', runId: this.runId, persp: LevelLoader.isEnabledPerspective ? 1 : 0 })
    }
  }

  /** Career Runner: back on this map (a reloaded tab), go on from the last checkpoint. */
  private resumeCareer(w: Welcome): void {
    if (this.career === null) return
    this.segmentBests = w.segments ?? []
    this.enterSegment(w.careerSeg ?? 0)
    this.deps.restart(false)
  }

  /** Career Runner: moves the local rider's flags and respawn point to a segment of the road. */
  private enterSegment(seg: number): void {
    if (this.career === null) return
    this.careerSeg = Math.min(seg, this.career.gates.length - 1)
    this.deps.gamePhysics.setGate(this.career.gates[this.careerSeg])
  }

  private applyMap(map: MapInfo): void {
    const { levelLoader, gamePhysics, gameCanvas } = this.deps
    this.map = map
    this.results = null
    this.stuntRows = []
    this.spectateTargetId = null
    this.resetFrontier()
    // The start time is the same for everyone, so everyone sees the same random track colors.
    this.career = this.isCareer() ? levelLoader.loadCareerRoad(map.level, map.track, map.startsAt) : null
    this.segmentBests = []
    this.lastSplit = null
    gamePhysics.setGate(null)
    this.enterSegment(0)
    if (this.career === null) levelLoader.loadLevel(map.level, map.track)
    this.serverRoadSegments = 0
    if (this.isRainbowNext()) {
      levelLoader.appendNextTrack()
    }
    gamePhysics.setMotoLeague(map.league)
    this.stunts = new StuntTracker(gamePhysics)
    this.deps.restart(false)
    gameCanvas.scheduleGameTimerTask(map.trackName, COUNTDOWN_MS)
    this.state = 'countdown'
    this.ghosts.clear()
  }

  // --- per-frame -----------------------------------------------------------------

  update(now: number): void {
    void now
    if (!this.isActive() || this.map === null) return
    const sn = this.serverNow()
    if (this.state === 'countdown' && sn >= this.map.startsAt) {
      if (sn >= this.map.endsAt) {
        this.state = 'results'
      } else {
        this.state = 'racing'
        this.startLocalRun()
      }
    } else if (this.state === 'racing' && sn >= this.map.endsAt) {
      // Freeze the local run; the authoritative winner arrives in the results message.
      this.state = 'results'
      if (this.results === null) this.results = { winner: this.standings.leader, rows: this.standings.rows, nextAt: this.map.resultsUntil, stuntWinner: this.stuntWinnerOf(), segments: this.segmentBests }
    } else if (this.state === 'racing') {
      if (this.spectating) {
        this.updateSpectateTarget()
      }
      if (this.isRainbow()) {
        this.updateRainbowRoad(sn)
      }
      this.keepAheadOfCheckpoint()
    }
  }

  /** Career Runner: rolling back past the last checkpoint puts the rider on it again. */
  private keepAheadOfCheckpoint(): void {
    const { gamePhysics } = this.deps
    const gate = gamePhysics.getGate()
    if (gate === null || this.runVoided || Micro.isInGameMenu || gamePhysics.isBikeCrashed()) return
    if (isBehindGate(gate, gamePhysics.bikeParts[0].motoComponents[5].xF16)) this.respawn()
  }

  private updateRainbowRoad(sn: number): void {
    const { levelLoader, gamePhysics } = this.deps
    const level = levelLoader.gameLevel
    if (level === null || level.rainbowStartIndex === -1) return
    if (!level.rainbowRevealActive) {
      if (this.standings.rows.some((r) => r.bestTimeCs !== null || r.bestProgressF16 >= 65536)) {
        level.rainbowRevealActive = true
      }
    }
    let leaderX = 0
    if (!this.spectating) {
      const front = gamePhysics.bikeParts[1].motoComponents[5].xF16
      const rear = gamePhysics.bikeParts[2].motoComponents[5].xF16
      leaderX = Math.max(front, rear) >> 1
    }
    for (const r of this.standings.rows) {
      if (r.bestProgressF16 > 0) {
        const rx = level.progressToLevelX(r.bestProgressF16)
        if (rx > leaderX) leaderX = rx
      }
    }
    for (const entry of this.roster) {
      if (entry.id === this.playerId) continue
      const snap = this.ghosts.sample(entry.id, sn - 100, sn)
      if (snap !== null) {
        const gx = Math.max(snap.p[2], snap.p[4]) >> 1
        if (gx > leaderX) leaderX = gx
      }
    }
    if (leaderX > level.rainbowLeaderX) {
      level.rainbowLeaderX = leaderX
    }
    // A server-built road arrives from the server (applyRainbowChunk) instead.
    if (level.rainbowRevealActive && this.isRainbowNext()) {
      levelLoader.ensureRainbowAhead(level.rainbowLeaderX)
    }
  }

  /** Current stunt points leader, or null; used until the authoritative results arrive. */
  private stuntWinnerOf(): StuntWinner {
    const top = this.stuntRows[0]
    return top === undefined ? null : { id: top.id, name: top.name, points: top.points }
  }

  private startLocalRun(): void {
    if (this.spectating) {
      this.runVoided = true
      this.client?.send({ t: 'spectate', on: true })
      this.updateSpectateTarget()
      return
    }
    this.deps.restart(false)
    this.onLocalRunStart()
  }

  enterSpectate(): void {
    if (!this.isActive()) return
    this.spectating = true
    this.runVoided = true
    this.spectateMode = 'normal'
    this.spectateTargetId = null
    this.resetFrontier()
    this.client?.send({ t: 'spectate', on: true })
    this.updateSpectateTarget()
  }

  exitSpectate(): void {
    if (!this.spectating) return
    this.spectating = false
    this.spectateTargetId = null
    this.resetFrontier()
    this.client?.send({ t: 'spectate', on: false })
  }

  cycleSpectateMode(dir: -1 | 1): void {
    if (!this.spectating) return
    const idx = SPECTATE_MODES.indexOf(this.spectateMode)
    const next = SPECTATE_MODES[(idx + dir + SPECTATE_MODES.length) % SPECTATE_MODES.length]
    this.spectateMode = next
    this.lastSpeedsterSwitchAt = 0
    if (this.state === 'racing') {
      this.updateSpectateTarget()
    }
    const target = this.spectateTargetId === null ? undefined : this.roster.find((e) => e.id === this.spectateTargetId)
    const label = SPECTATE_MODE_LABELS[next]
    this.deps.gameCanvas.scheduleGameTimerTask(target === undefined ? `Spectating: ${label}` : `Spectating: ${target.name} (${label})`, SPECTATE_BANNER_MS)
  }

  cycleSpectate(dir: -1 | 1): void {
    if (!this.spectating) return
    if (this.spectateMode !== 'normal') {
      this.spectateMode = 'normal'
      this.frontierHolding = false
    }
    const active = this.getSpectateCandidates(false)
    const pool = active.length > 0 ? active : this.getSpectateCandidates(true)
    if (pool.length === 0) {
      this.setSpectateTarget(null, false)
      return
    }
    const curIdx = pool.findIndex((e) => e.id === this.spectateTargetId)
    const nextIdx = curIdx === -1 ? (dir > 0 ? 0 : pool.length - 1) : (curIdx + dir + pool.length) % pool.length
    this.setSpectateTarget(pool[nextIdx], true)
  }

  private resetFrontier(): void {
    this.frontierX = -Infinity
    this.frontierId = null
    this.frontierSnap = null
    this.frontierHolding = false
    this.frontierReached100 = false
  }

  private updateSpectateTarget(): void {
    if (this.spectateMode === 'frontier') {
      this.updateFrontierTarget()
      return
    }
    if (this.spectateMode === 'speedster') {
      this.updateSpeedsterTarget()
      return
    }
    this.frontierHolding = false
    const sn = this.serverNow()
    const renderAt = sn - GHOST_INTERP_DELAY_MS
    const curId = this.spectateTargetId
    const curEntry = curId === null ? undefined : this.roster.find((e) => e.id === curId && e.connected && e.id !== this.playerId)
    const curSnap = curEntry === undefined ? null : this.ghosts.sample(curEntry.id, renderAt, sn)

    // Still actively riding: keep watching.
    if (curEntry !== undefined && curSnap !== null && curSnap.c === 0) return

    // Pick a different actively riding player if one is available.
    const active = this.getSpectateCandidates(false).filter((e) => e.id !== curId)
    if (active.length > 0) {
      this.setSpectateTarget(active[0], true)
      return
    }

    // No other actively riding player: keep watching current if still visible, else fall back to any visible rider.
    if (curEntry !== undefined && curSnap !== null) return
    const anyVisible = this.getSpectateCandidates(true)
    this.setSpectateTarget(anyVisible[0] ?? null, anyVisible.length > 0)
  }

  private updateFrontierTarget(): void {
    const sn = this.serverNow()
    const renderAt = sn - GHOST_INTERP_DELAY_MS
    const openEnded = this.isRainbow() || this.isCareer()
    const hundredAlready = !openEnded && (this.frontierReached100 || this.standings.rows.some((r) => r.bestTimeCs !== null || r.bestProgressF16 >= 65536))

    let bestLive: { entry: RosterEntry; snap: GhostSnap; x: number; prog: number } | null = null
    for (const entry of this.roster) {
      if (entry.id === this.playerId || !entry.connected) continue
      const snap = this.ghosts.sample(entry.id, renderAt, sn)
      if (snap === null) continue
      const x = riderTrackX(snap)
      const prog = this.deps.levelLoader.getProgressF16(x)
      if (snap.c === 0 && (bestLive === null || x > bestLive.x)) {
        bestLive = { entry, snap, x, prog }
      }
      // If we're watching the frontier rider live and they just crashed, freeze at this point.
      if (!this.frontierHolding && this.frontierId === entry.id && snap.c === 1) {
        if (x >= this.frontierX) {
          this.frontierX = x
          this.frontierSnap = cloneSnap(snap)
        }
        this.frontierHolding = true
      }
    }

    // Non-rainbow track with 100% achieved: freeze at the furthest point.
    if (hundredAlready) {
      this.frontierReached100 = true
      if (bestLive !== null && bestLive.prog >= 65536 && this.frontierSnap === null) {
        this.frontierX = bestLive.x
        this.frontierId = bestLive.entry.id
        this.frontierSnap = cloneSnap(bestLive.snap)
        this.frontierHolding = true
        this.setSpectateTarget(bestLive.entry, true)
      } else if (this.frontierSnap !== null) {
        this.frontierHolding = true
      } else if (bestLive !== null) {
        this.frontierX = bestLive.x
        this.frontierId = bestLive.entry.id
        this.frontierSnap = cloneSnap(bestLive.snap)
        this.frontierHolding = false
        this.setSpectateTarget(bestLive.entry, true)
      }
      return
    }

    // Live rider surpassed the previous furthest point (or no frontier planted yet).
    if (bestLive !== null && (this.frontierSnap === null || bestLive.x > this.frontierX)) {
      const switched = this.frontierId !== bestLive.entry.id || this.spectateTargetId !== bestLive.entry.id
      this.frontierX = bestLive.x
      this.frontierId = bestLive.entry.id
      this.frontierSnap = cloneSnap(bestLive.snap)
      this.frontierHolding = !openEnded && bestLive.prog >= 65536
      if (this.frontierHolding) this.frontierReached100 = true
      if (switched) this.setSpectateTarget(bestLive.entry, true)
      else this.spectateTargetId = bestLive.entry.id
      return
    }

    // Nobody surpassed the frontier: if our frontier rider is gone or crashed, stay frozen at the furthest point.
    if (this.frontierId !== null && this.frontierSnap !== null) {
      const curSnap = this.ghosts.sample(this.frontierId, renderAt, sn)
      if (curSnap === null || curSnap.c === 1) {
        this.frontierHolding = true
      } else {
        const curX = riderTrackX(curSnap)
        if (curX >= this.frontierX) {
          this.frontierX = curX
          this.frontierSnap = cloneSnap(curSnap)
          this.frontierHolding = false
        } else {
          // Rider respawned behind their furthest point: keep watching the furthest point.
          this.frontierHolding = true
        }
      }
    }
  }

  private updateSpeedsterTarget(): void {
    this.frontierHolding = false
    const sn = this.serverNow()
    const renderAt = sn - GHOST_INTERP_DELAY_MS
    let best: { entry: RosterEntry; speed: number } | null = null
    let curSpeed: number | null = null
    const curId = this.spectateTargetId
    let curValid = false

    for (const entry of this.roster) {
      if (entry.id === this.playerId || !entry.connected) continue
      const snap = this.ghosts.sample(entry.id, renderAt, sn)
      if (snap === null || snap.c === 1) continue
      const sp = this.ghosts.speed(entry.id, sn)
      if (entry.id === curId) {
        curValid = true
        curSpeed = sp
      }
      if (sp !== null && (best === null || sp > best.speed)) {
        best = { entry, speed: sp }
      }
    }

    if (best === null) {
      if (!curValid) {
        const anyVisible = this.getSpectateCandidates(false)
        this.setSpectateTarget(anyVisible[0] ?? null, anyVisible.length > 0)
      }
      return
    }

    if (!curValid || curId === null) {
      this.lastSpeedsterSwitchAt = sn
      this.setSpectateTarget(best.entry, true)
      return
    }

    if (best.entry.id !== curId && sn - this.lastSpeedsterSwitchAt >= SPEEDSTER_SWITCH_COOLDOWN_MS && (curSpeed === null || best.speed > curSpeed * SPEEDSTER_HYSTERESIS)) {
      this.lastSpeedsterSwitchAt = sn
      this.setSpectateTarget(best.entry, true)
    }
  }

  private getSpectateCandidates(includeCrashed: boolean): RosterEntry[] {
    const sn = this.serverNow()
    const renderAt = sn - GHOST_INTERP_DELAY_MS
    const out: RosterEntry[] = []
    for (const entry of this.roster) {
      if (entry.id === this.playerId || !entry.connected) continue
      const snap = this.ghosts.sample(entry.id, renderAt, sn)
      if (snap !== null && (includeCrashed || snap.c === 0)) {
        out.push(entry)
      }
    }
    return out
  }

  private setSpectateTarget(entry: RosterEntry | null, announce: boolean): void {
    const nextId = entry?.id ?? null
    if (nextId === this.spectateTargetId && !announce) return
    this.spectateTargetId = nextId
    if (announce && entry !== null) {
      this.deps.gameCanvas.scheduleGameTimerTask(`Spectating: ${entry.name} (${SPECTATE_MODE_LABELS[this.spectateMode]})`, SPECTATE_BANNER_MS)
    }
  }

  onLocalRunStart(): void {
    ++this.runId
    this.runVoided = false
    this.lastStateSentAt = 0
    this.pendingInputs = ''
    this.stunts?.reset()
    this.client?.send({ t: 'runStart', runId: this.runId, persp: LevelLoader.isEnabledPerspective ? 1 : 0 })
  }

  /** Called right before each run physics step with what that step will read (bots learn from it). */
  recordInput(bits: number): void {
    if (this.state !== 'racing' || this.runVoided || this.isCareer()) return // bots don't study career runs
    this.pendingInputs += bits.toString(16)
  }

  /** One physics step of the local run finished: detect stunts and report them. */
  afterPhysicsStep(): void {
    if (this.state !== 'racing' || this.runVoided) return
    const stunts = this.stunts
    if (stunts === null) return
    stunts.step()
    for (const s of stunts.takeReports()) {
      this.client?.send({ t: 'stunt', runId: this.runId, s })
    }
  }

  private takeInputs(): { in?: string } {
    if (this.pendingInputs.length === 0) return {}
    const chunk = this.pendingInputs.slice(0, MAX_INPUT_CHUNK)
    this.pendingInputs = this.pendingInputs.slice(chunk.length)
    return { in: chunk }
  }

  afterPhysics(now: number): void {
    if (this.state !== 'racing' || Micro.isInGameMenu || this.runVoided || this.spectating) return
    if (now - this.lastStateSentAt < SNAPSHOT_INTERVAL_MS) return
    this.lastStateSentAt = now
    const { gamePhysics, micro } = this.deps
    this.client?.send({
      t: 'state',
      runId: this.runId,
      runCs: Math.trunc(micro.gameTimeMs / 10),
      progressF16: gamePhysics.getRunProgressF16(),
      s: gamePhysics.getRenderSnapshot(),
      ...this.takeInputs(),
    })
  }

  onLocalCrash(): void {
    if (this.state !== 'racing' || this.runVoided) return
    this.client?.send({ t: 'crash', runId: this.runId, progressF16: this.deps.gamePhysics.getRunProgressF16(), ...this.takeInputs() })
  }

  onLocalFinish(timeCs: number): void {
    if (this.state !== 'racing' || this.runVoided) return
    if (this.isRainbow() && this.deps.levelLoader.gameLevel !== null) {
      this.deps.levelLoader.gameLevel.rainbowRevealActive = true
    }
    this.client?.send({ t: 'finish', runId: this.runId, timeCs: Math.max(0, Math.trunc(timeCs)), ...this.takeInputs() })
  }

  /** Career Runner: the local rider reached the flag at the end of their segment and rides on into the next. */
  onCheckpoint(timeCs: number): void {
    if (this.career === null || this.state !== 'racing' || this.runVoided) return
    const t = Math.max(0, Math.trunc(timeCs))
    this.client?.send({ t: 'segment', runId: this.runId, seg: this.careerSeg, timeCs: t })
    this.lastSplit = { seg: this.careerSeg, timeCs: t, at: performance.now() }
    if (this.careerSeg + 1 >= this.career.gates.length) return // the end of the road
    this.enterSegment(this.careerSeg + 1)
    this.deps.gameCanvas.scheduleGameTimerTask(this.getRunName(), CHECKPOINT_BANNER_MS)
  }

  /** The "Finished" goal loop ended: respawn instead of opening the Finished menu. */
  onGoalLoopEnded(): void {
    if (this.state === 'racing') {
      if (this.isRainbow()) {
        return
      }
      this.deps.restart(true)
      this.onLocalRunStart()
    } else {
      this.deps.restart(false)
    }
  }

  /** Crash auto-respawn. */
  respawn(): void {
    this.deps.restart(true)
    if (this.state === 'racing') this.onLocalRunStart()
  }

  retryNow(): void {
    if (this.state !== 'racing') return
    this.exitSpectate()
    this.deps.restart(true)
    this.onLocalRunStart()
  }

  onPauseOpened(): void {
    this.runVoided = true
  }

  onPauseResumed(): void {
    if (this.spectating) return
    if (this.state === 'racing') this.retryNow()
  }

  // --- queries -----------------------------------------------------------------

  isActive(): boolean {
    return this.state !== 'idle' && this.state !== 'connecting'
  }

  getState(): SessionState {
    return this.state
  }

  isHost(): boolean {
    return this.hostFlag
  }

  getPlayerId(): string {
    return this.playerId
  }

  getTrackName(): string {
    return this.map?.trackName ?? ''
  }

  /** What the local rider is riding: the track, or in Career Runner their segment of the road. */
  getRunName(): string {
    return this.career === null ? this.getTrackName() : this.getSegmentName(this.careerSeg)
  }

  /** The server's goal and road. */
  getMode(): Mode {
    return modeOf(this.server ?? {})
  }

  /** Career Runner after the finish: one road through the whole career, every flag a checkpoint. */
  isCareer(): boolean {
    return ridesCheckpoints(this.getMode())
  }

  getCareer(): CareerRoad | null {
    return this.career
  }

  /** Career Runner: "Intro" on a track, "Intro -> Shorty" between two. */
  getSegmentName(seg: number): string {
    return careerSegmentName(seg, (i) => this.careerTrackName(i))
  }

  /** Career Runner: how far a progress value is, "Intro 63%". */
  getPlaceText(progressF16: number): string {
    return careerPlace(progressF16, (i) => this.careerTrackName(i))
  }

  private careerTrackName(i: number): string {
    return this.career?.tracks[i]?.name ?? '---'
  }

  /** Career Runner: the fastest rider of each segment so far, in road order. */
  getSegmentBests(): readonly SegmentBest[] {
    return this.segmentBests
  }

  /** Career Runner: the local rider's time on the segment just completed, for a few seconds. */
  getLastSplit(): { seg: number; timeCs: number } | null {
    const s = this.lastSplit
    return s !== null && performance.now() - s.at < SPLIT_SHOWN_MS ? s : null
  }

  getMap(): MapInfo | null {
    return this.map
  }

  getServer(): ServerInfo | null {
    return this.server
  }

  /** Rainbow Road after the finish: riders keep going on road appended past the flag. */
  isRainbow(): boolean {
    return goesPastFinish(this.getMode())
  }

  /** Rainbow Road - Next track: every client appends the pack's next tracks itself. */
  isRainbowNext(): boolean {
    return this.isRainbow() && this.getMode().road === 'next-tracks'
  }

  /**
   * Rainbow Road built by the server (AI or Markov-style builder): appends its segments for this map. Chunks come in order;
   * a replay (after joining or reconnecting) starts at 0, so the part already applied is skipped.
   */
  private applyRainbowChunk(mapSeq: number, from: number, deltas: RainbowDelta[], difficulty: number[]): void {
    if (!isBuiltRoad(this.getMode().road) || this.map === null || mapSeq !== this.map.mapSeq) return
    const skip = this.serverRoadSegments - from
    if (skip < 0 || skip >= deltas.length) return
    const fresh = deltas.slice(skip)
    if (this.deps.levelLoader.appendRainbowDeltas(fresh, difficulty.slice(skip))) this.serverRoadSegments += fresh.length
  }

  getServerEndpoint(): string | null {
    const ep = this.client?.getEndpoint()
    if (ep == null) return null
    const host = ep.address.includes(':') && !ep.address.startsWith('[') ? `[${ep.address}]` : ep.address
    return `${host}:${ep.port}`
  }

  /** Battle Royale: the local rider is in the afterlife, where only they see themselves. */
  isOut(): boolean {
    return this.standings.rows.some((r) => r.id === this.playerId && r.out === true)
  }

  getStandings(): Standings {
    return this.standings
  }

  onStandings(cb: () => void): () => void {
    this.standingsListeners.add(cb)
    return () => this.standingsListeners.delete(cb)
  }

  getChatMessages(): readonly ChatEntry[] {
    return this.chatMessages
  }

  onChat(cb: () => void): () => void {
    this.chatListeners.add(cb)
    return () => this.chatListeners.delete(cb)
  }

  sendChat(raw: string): boolean {
    if (!this.isActive() || this.client === null) return false
    const text = sanitizeChatText(raw)
    if (text === null) return false
    this.client.send({ t: 'chat', text })
    return true
  }

  getRoster(): RosterEntry[] {
    return this.roster
  }

  /** Stunt points this map, most first. */
  getStuntRows(): StuntRow[] {
    return this.stuntRows
  }

  getResults(): ResultsView | null {
    return this.results
  }

  isReconnecting(): boolean {
    return this.client?.isReconnecting() ?? false
  }

  serverNow(): number {
    return this.client?.serverNow() ?? Date.now()
  }

  getTimeLeftMs(): number {
    const m = this.map
    if (m === null || this.server === null) return 0
    if (this.state === 'countdown') return this.server.timeLimitS * 1000
    if (this.state === 'results') return 0
    return Math.max(0, m.endsAt - this.serverNow())
  }

  isSpectating(): boolean {
    return this.spectating
  }

  getSpectateMode(): SpectateMode {
    return this.spectateMode
  }

  getSpectateTargetId(): string | null {
    return this.spectating ? this.spectateTargetId : null
  }

  /** Frozen snapshot held by Furthest frontier mode (crashed or 100% reached), or null when watching live. */
  getHeldSpectateSnap(): GhostSnap | null {
    return this.spectating && this.spectateMode === 'frontier' && this.frontierHolding ? this.frontierSnap : null
  }

  shouldStepPhysics(): boolean {
    return this.state === 'racing' && !Micro.isInGameMenu && !this.spectating
  }

  // --- leaving -------------------------------------------------------------------

  leave(reason: LeaveReason): void {
    if (this.state === 'idle') return
    const wasActive = this.isActive()
    this.state = 'idle'
    this.spectating = false
    this.spectateTargetId = null
    this.resetFrontier()
    for (const u of this.unsubscribers) u()
    this.unsubscribers = []
    if (this.client !== null) {
      this.client.send({ t: 'bye' })
      this.client.close()
      this.client = null
    }
    this.ghosts.clear()
    this.map = null
    this.results = null
    this.career = null
    this.segmentBests = []
    this.deps.gamePhysics.setGate(null)
    this.stuntRows = []
    this.chatMessages = []
    this.notifyChat()
    this.hostFlag = false
    const { gameCanvas, menuManager } = this.deps
    gameCanvas.setMultiplayerRenderer(null)
    if (!wasActive || reason === 'unload') return
    if (this.spState !== null) menuManager.restoreSpState(this.spState)
    this.spState = null
    this.deps.restart(false)
    menuManager.openMultiplayerMenuAfterLeave()
    const alert = LEAVE_ALERTS[reason]
    if (alert !== undefined) menuManager.showAlert(alert, alert, null)
  }

  private setChatHistory(history?: ChatMessage[]): void {
    const now = performance.now()
    this.chatMessages = (history ?? []).slice(-CHAT_HISTORY_LIMIT).map((m) => ({ ...m, receivedAt: now - 8000 }))
    this.notifyChat()
  }

  private pushChat(msg: ChatMessage): void {
    this.chatMessages.push({ ...msg, receivedAt: performance.now() })
    if (this.chatMessages.length > CHAT_HISTORY_LIMIT) {
      this.chatMessages.splice(0, this.chatMessages.length - CHAT_HISTORY_LIMIT)
    }
    this.notifyChat()
  }

  private notifyChat(): void {
    for (const cb of this.chatListeners) cb()
  }

  stopServer(): void {
    if (!this.hostFlag) return
    this.client?.send({ t: 'admin', op: 'stop' })
    void this.agent.stopHost()
    this.leave('user')
  }
}
