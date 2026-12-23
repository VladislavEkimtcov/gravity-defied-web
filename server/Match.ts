// A match: the clock, the riders and their reports, stunts, records and standings. No I/O (multi.md §6.6).
// Who wins, who is out and where the next map starts is up to the goal (goals/Goal.ts).
import {
  COUNTDOWN_MS,
  FINISH_GRACE_MS,
  MAX_PROGRESS_F16,
  RECONNECT_HOLD_MS,
  RESULTS_MS,
  STUNT_COMBO_GAP_MS,
  STUNT_MIN,
  STUNT_OF_MINUTE_AUTHOR,
  stuntComboText,
  stuntPoints,
  type GhostFx,
  type GhostSnap,
  type HostConfig,
  type Leader,
  type MapInfo,
  type RosterEntry,
  type StuntComboPart,
  type StuntEvent,
  type StuntReport,
  type StuntRow,
  type StuntWinner,
  type StandingRow,
  type Standings,
} from '../src/mp/protocol.ts'
import { MAX_SEGMENTS, joinedTracksPlan, roadPlace, type RoadPlan, type RoadTrack, type SegmentBest, type TrackRef } from '../src/mp/road.ts'
import { modeOf, ridesCheckpoints, type Mode } from '../src/mp/modes.ts'
import type { ChatterEvent } from './bots/chat/types.ts'
import { createGoal, type GoalRules, type Round } from './goals/Goal.ts'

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
  spectating: boolean
  /** Stunt points this map. */
  stuntPoints: number
  /** Checkpoints: the segment this player is on, i.e. how many checkpoints they have passed. */
  seg: number
  /** Checkpoints: this player's time on each segment they completed this map. */
  segmentTimes: Map<number, number>
  /** Battle Royale: knocked out. Rides on unseen by the others until they earn their way back. */
  out: boolean
  /** When they were knocked out; null for riders still in, and for those who joined too late. */
  outAt: number | null
  /** The combo still open for chat updates: its event id, run, parts, points and when it last grew. */
  combo?: StuntCombo
  /** Ghost effect shown to clients (the stunt bot's rainbow). */
  fx?: GhostFx
}

type StuntCombo = { id: string; runId: number; parts: StuntComboPart[]; points: number; endAt: number }

export type MatchEvent =
  | { type: 'map'; map: MapInfo }
  | { type: 'results'; mapSeq: number; winner: Leader | null; rows: StandingRow[]; nextAt: number; stuntWinner: StuntWinner; segments?: SegmentBest[] }
  /** Checkpoints: someone became the fastest on a segment. */
  | { type: 'segments'; mapSeq: number; best: SegmentBest[] }
  | { type: 'stunt'; stunt: StuntEvent }
  /** A stunt changed the tallies: broadcast the new stunt rows. */
  | { type: 'stunts'; stunts: StuntRow[] }
  /** Chat announcement from the server (track records, stunt of the minute). */
  | { type: 'record'; id: string; name: string; hue: number; text: string; at: number }

export class Match {
  readonly config: HostConfig
  private readonly trackNames: string[][]
  private readonly players = new Map<string, PlayerRecord>()
  private nextPlayerNo = 1
  private map: MapInfo
  private resultsEmittedFor = -1
  /** The next whole minute of the race clock (endsAt - k minutes) that announces the stunt of the minute. */
  private nextMinuteMarkAt = Infinity
  /** Best combo (by points) touched since the last minute mark. */
  private minuteBest: { id: string; name: string; hue: number; text: string; points: number } | null = null
  private dirty = false
  private pendingEvents: MatchEvent[] = []
  /** Best finish time seen per track (level+track) this server session. */
  private trackRecords = new Map<string, number>()
  private stuntSeq = 0
  readonly mode: Mode
  private readonly goal: GoalRules
  /** Riders go from checkpoint to checkpoint, each segment is timed, and nobody finishes. */
  readonly checkpoints: boolean
  /** This map's round, as the goal sees it: the riders, and the road from the map's track on. */
  private round!: Round
  /** Checkpoints: the fastest rider of each segment on this map. */
  private readonly segmentBests = new Map<number, SegmentBest>()
  /** Where the next map starts, settled when the results go out. */
  private nextStart: TrackRef | null = null
  /** Hears what happened, for the bots' chat (ChatDirector). */
  onChatter: ((ev: ChatterEvent, now: number) => void) | null = null

  constructor(config: HostConfig, trackNames: string[][], now: number) {
    this.config = config
    this.trackNames = trackNames
    this.mode = modeOf(config)
    this.goal = createGoal(this.mode.goal)
    this.checkpoints = ridesCheckpoints(this.mode)
    this.map = { mapSeq: 0, level: 0, track: 0, trackName: '', league: config.league, startsAt: 0, endsAt: 0, resultsUntil: 0 }
    this.startMap(config.level, config.track, now)
  }

  getMap(): MapInfo {
    return this.map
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
      p.stuntPoints = 0
      p.seg = 0
      p.segmentTimes.clear()
      p.out = false
      p.outAt = null
      p.combo = undefined
    }
    this.segmentBests.clear()
    this.nextStart = null
    this.round = this.openRound(joinedTracksPlan({ level, track: t }, this.trackNames))
    this.goal.start()
    // First whole minute left on the clock after the start (0:00, the end, if the race is shorter).
    this.nextMinuteMarkAt = endsAt - Math.floor((endsAt - startsAt - 1) / 60000) * 60000
    this.minuteBest = null
    this.dirty = true
    this.pendingEvents.push({ type: 'map', map: this.map })
    this.onChatter?.({ k: 'map', map: this.map }, now)
  }

  phase(now: number): Phase {
    if (now < this.map.startsAt) return 'countdown'
    if (now < this.map.endsAt) return 'racing'
    return 'results'
  }

  /** Advances the clock; returns the events to broadcast (in order). */
  update(now: number): MatchEvent[] {
    if (this.phase(now) === 'racing') this.goal.update(this.round, now)
    this.announceStuntOfMinute(now)
    // Wait out the finish grace so a finish accepted just after endsAt is in the broadcast standings.
    if (now >= this.map.endsAt + FINISH_GRACE_MS && this.resultsEmittedFor !== this.map.mapSeq) {
      this.resultsEmittedFor = this.map.mapSeq
      const s = this.standings()
      const stuntWinner = this.stuntWinner()
      this.pendingEvents.push({ type: 'results', mapSeq: this.map.mapSeq, winner: s.leader, rows: s.rows, nextAt: this.map.resultsUntil, stuntWinner, ...(this.checkpoints ? { segments: this.segments() } : {}) })
      this.nextStart = this.goal.nextStart(this.round, s.leader)
      this.onChatter?.({ k: 'results', winnerId: s.leader?.id ?? null, stuntWinnerId: stuntWinner?.id ?? null, stuntPoints: stuntWinner?.points ?? 0 }, now)
    }
    if (now >= this.map.resultsUntil) {
      const next = this.nextStart ?? this.map // always settled by now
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
      spectating: false,
      stuntPoints: 0,
      seg: 0,
      segmentTimes: new Map(),
      out: this.goal.newcomersOut(),
      outAt: null,
    }
    this.players.set(id, rec)
    this.dirty = true
    return rec
  }

  addHuman(o: { clientId: string; name: string; hue: number }, now = 0): PlayerRecord {
    const rec = this.newRecord(o.name, o.hue, false, o.clientId)
    this.onChatter?.({ k: 'join', id: rec.id }, now)
    return rec
  }

  addBot(o: { name: string; hue: number; fx?: GhostFx }): PlayerRecord {
    const rec = this.newRecord(o.name, o.hue, true, null)
    if (o.fx !== undefined) rec.fx = o.fx
    return rec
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
    this.onChatter?.({ k: 'leave', id }, now)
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
    return this.all().map((p) => ({ id: p.id, name: p.name, hue: p.hue, isBot: p.isBot, connected: p.connected, ...(p.fx ? { fx: p.fx } : {}) }))
  }

  // --- reports ---------------------------------------------------------------

  private acceptRun(p: PlayerRecord, runId: number): boolean {
    if (runId < p.currentRunId) return false
    p.currentRunId = runId
    return true
  }

  private updateProgress(p: PlayerRecord, progressF16: number, now: number): void {
    const prog = Math.max(0, Math.min(MAX_PROGRESS_F16, progressF16 | 0))
    if (prog > p.bestProgressF16) {
      p.bestProgressF16 = prog
      p.bestProgressAt = now
      this.dirty = true
    }
  }

  reportRunStart(id: string, runId: number): void {
    const p = this.players.get(id)
    if (p !== undefined) {
      p.spectating = false
      this.acceptRun(p, runId)
    }
  }

  reportSpectate(id: string, on: boolean): void {
    const p = this.players.get(id)
    if (p === undefined) return
    p.spectating = on
    if (on) {
      p.lastSnap = null
      p.lastSnapAt = 0
      p.lastSnapRunId = -1
    }
  }

  reportState(id: string, runId: number, progressF16: number, snap: GhostSnap, now: number): void {
    const p = this.players.get(id)
    if (p === undefined || p.spectating || this.phase(now) !== 'racing' || !this.acceptRun(p, runId)) return
    p.lastSnap = snap
    p.lastSnapAt = now
    p.lastSnapRunId = runId
    this.updateProgress(p, progressF16, now)
  }

  reportCrash(id: string, runId: number, progressF16: number, now: number): void {
    const p = this.players.get(id)
    if (p === undefined || this.phase(now) !== 'racing' || !this.acceptRun(p, runId)) return
    this.updateProgress(p, progressF16, now)
    this.onChatter?.({ k: 'crash', id, pct: Math.min(100, Math.floor(((this.checkpoints ? progressF16 % 65536 : Math.max(0, progressF16)) * 100) / 65536)) }, now)
  }

  /** Returns false when the finish is rejected (late, stale run, or before the start). */
  reportFinish(id: string, runId: number, timeCs: number, now: number): boolean {
    const p = this.players.get(id)
    if (p === undefined || this.checkpoints || now < this.map.startsAt || now > this.map.endsAt + FINISH_GRACE_MS || !this.acceptRun(p, runId) || p.finishedRunId === runId) {
      return false
    }
    p.finishedRunId = runId
    const t = Math.max(0, Math.trunc(timeCs))
    const prevLeader = this.onChatter !== null ? this.leader() : null
    const personalBest = p.bestTimeCs === null || t < p.bestTimeCs
    if (p.bestProgressF16 < 65536) {
      p.bestProgressF16 = 65536
      p.bestProgressAt = now
    }
    if (p.bestTimeCs === null || t < p.bestTimeCs) {
      p.bestTimeCs = t
      p.bestTimeAt = now
    }
    const record = this.noteTrackRecord(p, t, now)
    if (this.onChatter !== null) {
      const lead = this.leader()
      const tookLeadFrom = prevLeader !== null && prevLeader.id !== p.id && lead?.id === p.id ? prevLeader.id : null
      this.onChatter({ k: 'finish', id, timeCs: t, personalBest, tookLeadFrom, record }, now)
    }
    this.dirty = true
    return true
  }

  // --- the goal and its road -----------------------------------------------------------

  /** What the goal sees of this map's round, and can do to it. */
  private openRound(plan: RoadPlan): Round {
    return {
      plan,
      riders: () => this.all(),
      setOut: (p, out, now) => {
        p.out = out
        p.outAt = out ? now : null
        this.dirty = true
      },
      announce: (p, author, text, now) => this.pendingEvents.push({ type: 'record', id: p.id, name: author, hue: p.hue, text, at: now }),
      end: (now) => {
        this.map = { ...this.map, endsAt: now, resultsUntil: now + RESULTS_MS }
        this.nextMinuteMarkAt = now
      },
    }
  }

  /** How far a progress value is, in words: "63%", or "Intro 63%" with checkpoints. */
  placeText(progressF16: number): string {
    if (this.checkpoints) return roadPlace(this.round.plan, progressF16)
    return `${Math.floor((progressF16 * 100) / 65536)}%`
  }

  /** The fastest rider of each segment ridden on this map, in road order. */
  segments(): SegmentBest[] {
    return [...this.segmentBests.values()].sort((a, b) => a.seg - b.seg)
  }

  /**
   * Checkpoints: a rider reached the flag that ends segment `seg`. Nobody goes back past a checkpoint, so
   * each segment counts once per rider. Returns false when rejected.
   */
  reportSegment(id: string, runId: number, seg: number, timeCs: number, now: number): boolean {
    const p = this.players.get(id)
    if (p === undefined || !this.checkpoints || seg < p.seg || seg >= MAX_SEGMENTS) return false
    if (now < this.map.startsAt || now > this.map.endsAt + FINISH_GRACE_MS || !this.acceptRun(p, runId)) return false
    p.seg = seg + 1
    this.updateProgress(p, (seg + 1) * 65536, now)
    const t = Math.max(0, Math.trunc(timeCs))
    p.segmentTimes.set(seg, t)
    if (this.phase(now) === 'racing') this.goal.onSegment(this.round, p, seg, t, now)
    const best = this.segmentBests.get(seg)
    const fastest = best === undefined || t < best.timeCs
    if (fastest) {
      this.segmentBests.set(seg, { seg, id: p.id, name: p.name, timeCs: t })
      this.pendingEvents.push({ type: 'segments', mapSeq: this.map.mapSeq, best: this.segments() })
    }
    const track = this.round.plan.trackOf(seg)
    if (track !== null) {
      const record = this.noteTrackRecord(p, t, now, track)
      this.onChatter?.({ k: 'finish', id, timeCs: t, personalBest: true, tookLeadFrom: null, record }, now)
    }
    return true
  }

  /**
   * Announces a new all-time track time record (time only; distance is visible on screen). With checkpoints,
   * for a track along the road, and only when it beats someone: first times come in all the time.
   */
  private noteTrackRecord(p: PlayerRecord, timeCs: number, now: number, along?: RoadTrack): boolean {
    const { level, track } = along ?? this.map
    const key = `${level}/${track}`
    const prev = this.trackRecords.get(key)
    if (prev !== undefined && prev <= timeCs) return false
    this.trackRecords.set(key, timeCs)
    if (along !== undefined && prev === undefined) return false
    this.onChatter?.({ k: 'record', id: p.id, timeCs, prevCs: prev ?? null }, now)
    this.pendingEvents.push({
      type: 'record',
      id: p.id,
      name: p.name,
      hue: p.hue,
      text: `${p.name} set ${prev === undefined ? 'the first' : 'a new'} ${along === undefined ? 'track' : along.name} record: ${stuntTimeText(timeCs)}!`,
      at: now,
    })
    return true
  }

  consumeDirty(): boolean {
    const d = this.dirty
    this.dirty = false
    return d
  }

  // --- stunts ------------------------------------------------------------------

  /**
   * Scores a reported stunt, adds it to the player's tally and queues the broadcast events.
   * A stunt that starts within STUNT_COMBO_GAP_MS of the player's previous one (same run) joins
   * that combo; the best combo of each minute is announced in chat (announceStuntOfMinute).
   * Reports outside racing, with a stale run id, or below the minimum are ignored.
   */
  reportStunt(id: string, runId: number, report: StuntReport, now: number): StuntEvent | null {
    const p = this.players.get(id)
    if (p === undefined || this.phase(now) !== 'racing' || !this.acceptRun(p, runId)) return null
    if (report.count < STUNT_MIN[report.kind]) return null
    const points = stuntPoints(report.kind, report.count)
    p.stuntPoints += points
    // Reports arrive as a stunt ends; its duration says when it began.
    const startAt = now - (report.kind === 'flip' ? report.airMs : report.count)
    let combo = p.combo
    if (combo === undefined || combo.runId !== runId || startAt - combo.endAt > STUNT_COMBO_GAP_MS) {
      combo = { id: `s${++this.stuntSeq}`, runId, parts: [], points: 0, endAt: now }
      p.combo = combo
    }
    // Every piece of a kind adds to that kind's total: air to air, wheelie to wheelie.
    const part = combo.parts.find((x) => x.kind === report.kind)
    if (part !== undefined) {
      part.count += report.count
      part.times++
    } else {
      combo.parts.push({ kind: report.kind, count: report.count, times: 1 })
    }
    combo.points += points
    combo.endAt = now
    const ev: StuntEvent = {
      id: combo.id,
      playerId: p.id,
      name: p.name,
      kind: report.kind,
      points: combo.points,
      count: report.count,
      airMs: report.airMs,
      at: now,
      text: `${p.name}: ${stuntComboText(combo.parts, combo.points)}`,
    }
    if (this.minuteBest === null || combo.points > this.minuteBest.points) {
      this.minuteBest = { id: p.id, name: p.name, hue: p.hue, text: stuntComboText(combo.parts, combo.points), points: combo.points }
    }
    this.pendingEvents.push({ type: 'stunt', stunt: ev })
    this.onChatter?.({ k: 'stunt', id: p.id, combo: combo.id, text: stuntComboText(combo.parts, combo.points), points: combo.points }, now)
    this.pendingEvents.push({ type: 'stunts', stunts: this.stuntRows() })
    return ev
  }

  /**
   * At each whole minute left on the race clock (2:00, 1:00, and 0:00 at the end), announces the
   * best combo landed since the previous mark, if any.
   */
  private announceStuntOfMinute(now: number): void {
    if (now < this.nextMinuteMarkAt) return
    const at = this.nextMinuteMarkAt
    this.nextMinuteMarkAt = at >= this.map.endsAt ? Infinity : at + 60000
    const best = this.minuteBest
    this.minuteBest = null
    if (best === null) return
    this.pendingEvents.push({ type: 'record', id: best.id, name: STUNT_OF_MINUTE_AUTHOR, hue: best.hue, text: `${best.name} — ${best.text}`, at: now })
    this.onChatter?.({ k: 'stuntMinute', id: best.id, text: best.text, points: best.points }, now)
  }

  /** Stunt points this map, most first; empty rows are omitted. */
  stuntRows(): StuntRow[] {
    const rows = this.all()
      .filter((p) => p.stuntPoints > 0)
      .map((p) => ({ id: p.id, name: p.name, isBot: p.isBot, points: p.stuntPoints }))
    rows.sort((a, b) => b.points - a.points || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    return rows
  }

  /** The player with the most stunt points this map, or null when nobody scored. */
  stuntWinner(): StuntWinner {
    const rows = this.stuntRows()
    const top = rows[0]
    if (top === undefined) return null
    return { id: top.id, name: top.name, points: top.points }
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
      progressAt: p.bestProgressAt,
      ...(p.out ? { out: true as const } : {}),
      ...(p.outAt !== null ? { outAt: p.outAt } : {}),
    }))
    rows.sort((a, b) => this.goal.compare(a, b))
    const leader = leaderOf(rows)
    const times = leader !== null && rows.some((r) => r.out) ? this.players.get(leader.id)?.segmentTimes : undefined
    return { leader, rows, ...(times !== undefined ? { leaderTimes: [...times].map(([seg, timeCs]) => ({ seg, timeCs })) } : {}) }
  }

  leader(): Leader | null {
    return this.standings().leader
  }
}

export function leaderOf(rows: StandingRow[]): Leader | null {
  const top = rows[0]
  if (top === undefined) return null
  if (top.bestTimeCs !== null) return { kind: 'time', id: top.id, name: top.name, timeCs: top.bestTimeCs }
  if (top.bestProgressF16 > 0) return { kind: 'distance', id: top.id, name: top.name, progressF16: top.bestProgressF16 }
  return null
}

/** `m:ss.cc` of a centisecond time, for the record announcement. */
function stuntTimeText(cs: number): string {
  const total = Math.max(0, Math.trunc(cs))
  const seconds = Math.trunc(total / 100)
  const centis = total % 100
  const ss = seconds % 60
  return `${Math.trunc(seconds / 60)}:${ss < 10 ? '0' : ''}${ss}.${centis < 10 ? '0' : ''}${centis}`
}
