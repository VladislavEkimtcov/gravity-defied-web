// Pure match rules: clock, rotation, standings. No I/O (multi.md §6.6).
import {
  COUNTDOWN_MS,
  FINISH_GRACE_MS,
  RECONNECT_HOLD_MS,
  RESULTS_MS,
  nextTrack,
  type GhostSnap,
  type HostConfig,
  type Leader,
  type MapInfo,
  type RosterEntry,
  type StandingRow,
  type Standings,
} from '../src/mp/protocol.ts'

export type Phase = 'countdown' | 'racing' | 'results'

export type PlayerRecord = {
  id: string
  clientId: string | null
  name: string
  hue: number
  isBot: boolean
  connected: boolean
  disconnectedAt: number
  currentRunId: number
  finishedRunId: number
  bestTimeCs: number | null
  bestTimeAt: number
  bestProgressF16: number
  bestProgressAt: number
  lastSnap: GhostSnap | null
  lastSnapAt: number
  lastSnapRunId: number
}

export type MatchEvent =
  | { type: 'map'; map: MapInfo }
  | { type: 'results'; mapSeq: number; winner: Leader | null; rows: StandingRow[]; nextAt: number }

export class Match {
  readonly config: HostConfig
  private readonly trackNames: string[][]
  private readonly players = new Map<string, PlayerRecord>()
  private nextPlayerNo = 1
  private map: MapInfo
  private resultsEmittedFor = -1
  private dirty = false
  private pendingEvents: MatchEvent[] = []

  constructor(config: HostConfig, trackNames: string[][], now: number) {
    this.config = config
    this.trackNames = trackNames
    this.map = { mapSeq: 0, level: 0, track: 0, trackName: '', league: config.league, startsAt: 0, endsAt: 0, resultsUntil: 0 }
    this.startMap(config.level, config.track, now)
  }

  getMap(): MapInfo {
    return this.map
  }

  trackCounts(): number[] {
    return this.trackNames.map((names) => names.length)
  }

  startMap(level: number, track: number, now: number): void {
    const count = this.trackNames[level]?.length ?? 0
    const t = track >= 0 && track < count ? track : 0
    const startsAt = now + COUNTDOWN_MS
    const endsAt = startsAt + this.config.timeLimitS * 1000
    this.map = {
      mapSeq: this.map.mapSeq + 1,
      level,
      track: t,
      trackName: this.trackNames[level]?.[t] ?? '---',
      league: this.config.league,
      startsAt,
      endsAt,
      resultsUntil: endsAt + RESULTS_MS,
    }
    for (const p of this.players.values()) {
      p.bestTimeCs = null
      p.bestTimeAt = 0
      p.bestProgressF16 = 0
      p.bestProgressAt = 0
      p.lastSnap = null
      p.lastSnapAt = 0
      p.finishedRunId = -1
    }
    this.dirty = true
    this.pendingEvents.push({ type: 'map', map: this.map })
  }

  phase(now: number): Phase {
    if (now < this.map.startsAt) return 'countdown'
    if (now < this.map.endsAt) return 'racing'
    return 'results'
  }

  /** Advances the clock; returns the events to broadcast (in order). */
  update(now: number): MatchEvent[] {
    // Wait out the finish grace so a finish accepted just after endsAt is in the broadcast standings.
    if (now >= this.map.endsAt + FINISH_GRACE_MS && this.resultsEmittedFor !== this.map.mapSeq) {
      this.resultsEmittedFor = this.map.mapSeq
      const s = this.standings()
      this.pendingEvents.push({ type: 'results', mapSeq: this.map.mapSeq, winner: s.leader, rows: s.rows, nextAt: this.map.resultsUntil })
    }
    if (now >= this.map.resultsUntil) {
      const next = nextTrack(this.map.level, this.map.track, this.trackCounts())
      this.startMap(next.level, next.track, now)
    }
    const out = this.pendingEvents
    this.pendingEvents = []
    return out
  }

  /** Drains events produced outside update() (e.g. the constructor's first map). */
  takeEvents(): MatchEvent[] {
    const out = this.pendingEvents
    this.pendingEvents = []
    return out
  }

  // --- players ---------------------------------------------------------------

  private newRecord(name: string, hue: number, isBot: boolean, clientId: string | null): PlayerRecord {
    const id = `${isBot ? 'b' : 'p'}${this.nextPlayerNo++}`
    const rec: PlayerRecord = {
      id,
      clientId,
      name,
      hue,
      isBot,
      connected: true,
      disconnectedAt: 0,
      currentRunId: -1,
      finishedRunId: -1,
      bestTimeCs: null,
      bestTimeAt: 0,
      bestProgressF16: 0,
      bestProgressAt: 0,
      lastSnap: null,
      lastSnapAt: 0,
      lastSnapRunId: -1,
    }
    this.players.set(id, rec)
    this.dirty = true
    return rec
  }

  addHuman(o: { clientId: string; name: string; hue: number }): PlayerRecord {
    return this.newRecord(o.name, o.hue, false, o.clientId)
  }

  addBot(o: { name: string; hue: number }): PlayerRecord {
    return this.newRecord(o.name, o.hue, true, null)
  }

  get(id: string): PlayerRecord | undefined {
    return this.players.get(id)
  }

  all(): PlayerRecord[] {
    return [...this.players.values()]
  }

  connectedHumans(): number {
    let n = 0
    for (const p of this.players.values()) {
      if (!p.isBot && p.connected) n++
    }
    return n
  }

  disconnect(id: string, now: number): void {
    const p = this.players.get(id)
    if (p === undefined || p.isBot) return
    p.connected = false
    p.disconnectedAt = now
    p.lastSnap = null
  }

  /** Reattaches a held (disconnected) record for this clientId, or returns null. */
  reattach(clientId: string): PlayerRecord | null {
    for (const p of this.players.values()) {
      if (!p.isBot && p.clientId === clientId && !p.connected) {
        p.connected = true
        p.disconnectedAt = 0
        // A reloaded tab keeps its clientId but restarts runId at 0; forget the old run counters.
        p.currentRunId = -1
        p.finishedRunId = -1
        p.lastSnapRunId = -1
        return p
      }
    }
    return null
  }

  /** Drops held records older than RECONNECT_HOLD_MS; returns their ids. */
  purgeHeld(now: number): string[] {
    const removed: string[] = []
    for (const p of this.players.values()) {
      if (!p.isBot && !p.connected && now - p.disconnectedAt >= RECONNECT_HOLD_MS) {
        removed.push(p.id)
      }
    }
    for (const id of removed) this.players.delete(id)
    if (removed.length > 0) this.dirty = true
    return removed
  }

  rosterEntries(): RosterEntry[] {
    return this.all().map((p) => ({ id: p.id, name: p.name, hue: p.hue, isBot: p.isBot, connected: p.connected }))
  }

  // --- reports ---------------------------------------------------------------

  private acceptRun(p: PlayerRecord, runId: number): boolean {
    if (runId < p.currentRunId) return false
    p.currentRunId = runId
    return true
  }

  private updateProgress(p: PlayerRecord, progressF16: number, now: number): void {
    const prog = Math.max(0, Math.min(65536, progressF16 | 0))
    if (prog > p.bestProgressF16) {
      p.bestProgressF16 = prog
      p.bestProgressAt = now
      this.dirty = true
    }
  }

  reportRunStart(id: string, runId: number): void {
    const p = this.players.get(id)
    if (p !== undefined) this.acceptRun(p, runId)
  }

  reportState(id: string, runId: number, progressF16: number, snap: GhostSnap, now: number): void {
    const p = this.players.get(id)
    if (p === undefined || this.phase(now) !== 'racing' || !this.acceptRun(p, runId)) return
    p.lastSnap = snap
    p.lastSnapAt = now
    p.lastSnapRunId = runId
    this.updateProgress(p, progressF16, now)
  }

  reportCrash(id: string, runId: number, progressF16: number, now: number): void {
    const p = this.players.get(id)
    if (p === undefined || this.phase(now) !== 'racing' || !this.acceptRun(p, runId)) return
    this.updateProgress(p, progressF16, now)
  }

  /** Returns false when the finish is rejected (late, stale run, or before the start). */
  reportFinish(id: string, runId: number, timeCs: number, now: number): boolean {
    const p = this.players.get(id)
    if (p === undefined || now < this.map.startsAt || now > this.map.endsAt + FINISH_GRACE_MS || !this.acceptRun(p, runId) || p.finishedRunId === runId) {
      return false
    }
    p.finishedRunId = runId
    const t = Math.max(0, Math.trunc(timeCs))
    if (p.bestProgressF16 < 65536) {
      p.bestProgressF16 = 65536
      p.bestProgressAt = now
    }
    if (p.bestTimeCs === null || t < p.bestTimeCs) {
      p.bestTimeCs = t
      p.bestTimeAt = now
    }
    this.dirty = true
    return true
  }

  consumeDirty(): boolean {
    const d = this.dirty
    this.dirty = false
    return d
  }

  // --- standings -------------------------------------------------------------

  standings(): Standings {
    const rows: StandingRow[] = this.all().map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      bestTimeCs: p.bestTimeCs,
      bestProgressF16: p.bestProgressF16,
      achievedAt: p.bestTimeCs !== null ? p.bestTimeAt : p.bestProgressAt,
    }))
    rows.sort(compareRows)
    return { leader: leaderOf(rows), rows }
  }

  leader(): Leader | null {
    return this.standings().leader
  }
}

/** §1.5: finishers by time then earlier; others by progress desc then earlier; ties by name. */
export function compareRows(a: StandingRow, b: StandingRow): number {
  if (a.bestTimeCs !== null || b.bestTimeCs !== null) {
    if (a.bestTimeCs === null) return 1
    if (b.bestTimeCs === null) return -1
    if (a.bestTimeCs !== b.bestTimeCs) return a.bestTimeCs - b.bestTimeCs
    return a.achievedAt - b.achievedAt
  }
  if (a.bestProgressF16 !== b.bestProgressF16) return b.bestProgressF16 - a.bestProgressF16
  if (a.bestProgressF16 > 0 && a.achievedAt !== b.achievedAt) return a.achievedAt - b.achievedAt
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

export function leaderOf(rows: StandingRow[]): Leader | null {
  const top = rows[0]
  if (top === undefined) return null
  if (top.bestTimeCs !== null) return { kind: 'time', id: top.id, name: top.name, timeCs: top.bestTimeCs }
  if (top.bestProgressF16 > 0) return { kind: 'distance', id: top.id, name: top.name, progressF16: top.bestProgressF16 }
  return null
}
