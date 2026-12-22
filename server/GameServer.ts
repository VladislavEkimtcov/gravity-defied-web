// Authoritative LAN game server: sockets, match clock, ghosts and beacon (multi.md §6.5).
import { randomBytes } from 'node:crypto'
import http from 'node:http'
import { WebSocket, WebSocketServer, type RawData } from 'ws'
import { LevelLoader } from '../src/LevelLoader.ts'
import { FileStream } from '../src/utils/FileStream.ts'
import {
  CHAT_HISTORY_LIMIT,
  GAME_PORT_RANGE,
  GHOST_STALE_MS,
  IDLE_SHUTDOWN_MS,
  MAX_HUMANS,
  PLAYER_NAME_MAX,
  PROTOCOL_VERSION,
  SNAPSHOT_INTERVAL_MS,
  TICK_MS,
  afterFinishField,
  bytesToBase64,
  isServerRoadMode,
  parseC2S,
  type Beacon as BeaconPayload,
  type C2S,
  type ChatMessage,
  type ClosedReason,
  type GhostFrame,
  type HostConfig,
  type MapInfo,
  type PackPayload,
  type S2C,
  type ServerInfo,
  type StuntEvent,
} from '../src/mp/protocol.ts'
import { Beacon } from './beacon.ts'
import { Match, type MatchEvent } from './Match.ts'
import { assignHue, uniqueName } from './names.ts'
import { BotDriver } from './bots/BotDriver.ts'
import { ChatDirector } from './bots/chat/ChatDirector.ts'
import { ChatGovernor, DEFAULT_LIMITS } from './bots/chat/Governor.ts'
import { LineBank } from './bots/chat/LineBank.ts'
import { ModelClient, probeChatModel } from './bots/chat/ModelClient.ts'
import type { Judgement } from './bots/RoadJudge.ts'
import { RoadCritic } from './bots/RoadCritic.ts'
import { RoadJudgePool, type JudgeRequest } from './bots/RoadJudgePool.ts'
import { MarkovBuilder, markovBankAvailable } from './bots/MarkovBuilder.ts'
import { MixedBuilder } from './bots/MixedBuilder.ts'
import { TrackBuilderClient, type RoadBuilder } from './bots/TrackBuilderClient.ts'
import { RainbowAi } from './RainbowAi.ts'

export { assignHue, uniqueName } from './names.ts'

const HELLO_TIMEOUT_MS = 5000
const RATE_LIMIT_PER_S = 60
const WS_PING_MS = 5000
const WS_DEAD_MS = 15000
const STANDINGS_MIN_INTERVAL_MS = 250
const MAX_CATCHUP_TICKS = 5
const CHAT_WINDOW_MS = 4000
const CHAT_MAX_PER_WINDOW = 5

type Conn = {
  ws: WebSocket
  playerId: string | null
  isHost: boolean
  windowStart: number
  windowCount: number
  chatSentAt: number[]
  lastPongAt: number
  helloTimer: NodeJS.Timeout | null
}

export type HostedServerOptions = {
  /** Called once after the server has fully stopped. */
  onStopped?: (reason: ClosedReason) => void
  log?: (line: string) => void
  /** false: talking bots use canned lines only (tests). */
  chatModel?: boolean
  /** Rainbow Road built by the server: how to start the AI or Markov-style builder (tests pass a fake). */
  trackBuilder?: () => Promise<RoadBuilder>
  /** Rainbow Road built by the server: the bot panel that judges chunks (tests pass a fake; null = unjudged). */
  roadJudge?: ((req: JudgeRequest) => Promise<Judgement>) | null
}

/** Builds a LevelLoader from raw pack bytes; throws on an invalid pack. */
export function loaderFromPack(bytes: Uint8Array): LevelLoader {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const loader = new LevelLoader(new FileStream(buf))
  loader.loadFromBuffer(buf.slice(0))
  return loader
}

async function listenFirstFree(server: http.Server, host: string): Promise<number> {
  for (let port = GAME_PORT_RANGE[0]; port <= GAME_PORT_RANGE[1]; port++) {
    const ok = await new Promise<boolean>((resolve) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.off('listening', onListening)
        if (err.code === 'EADDRINUSE' || err.code === 'EACCES') resolve(false)
        else resolve(false)
      }
      const onListening = () => {
        server.off('error', onError)
        resolve(true)
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(port, host)
    })
    if (ok) return port
  }
  throw new Error(`No free game port in ${GAME_PORT_RANGE[0]}-${GAME_PORT_RANGE[1]}`)
}

/** The AI builder's model, with the Markov-style builder drafting next to it when its bank is there. */
async function startAiBuilder(): Promise<RoadBuilder> {
  const model = await TrackBuilderClient.start()
  return markovBankAvailable() ? new MixedBuilder(model, await MarkovBuilder.start()) : model
}

export class HostedServer {
  readonly serverId: string
  readonly hostToken: string
  readonly name: string
  readonly config: HostConfig
  readonly startedAt: number
  port = 0

  private readonly loader: LevelLoader
  private readonly match: Match
  private readonly bots: BotDriver | null
  /** Rainbow Road built here (config.afterFinish 'rainbow-ai' or 'rainbow-markov'), or null. */
  private readonly rainbowAi: RainbowAi | null = null
  private readonly judgePool: RoadJudgePool | null = null
  /** The talking bots' chat (config.botTalk), or null. */
  readonly chat: ChatDirector | null = null
  private readonly chatGovernor: ChatGovernor | null = null
  private chatModel: ModelClient | null = null
  private readonly pack: PackPayload
  private readonly http: http.Server
  private readonly wss: WebSocketServer
  private readonly beacon = new Beacon()
  private readonly conns = new Set<Conn>()
  private readonly byPlayer = new Map<string, Conn>()
  private readonly chatHistory: ChatMessage[] = []
  private readonly opts: HostedServerOptions
  private tickTimer: NodeJS.Timeout | null = null
  private pingTimer: NodeJS.Timeout | null = null
  private lastTickPerf = 0
  private tickAccumulator = 0
  private lastGhostsAt = 0
  private lastStandingsAt = 0
  private standingsDirty = false
  private lastHumanSeenAt: number
  private stopped = false

  private constructor(config: HostConfig, packBytes: Uint8Array, opts: HostedServerOptions) {
    this.serverId = randomBytes(8).toString('hex')
    this.hostToken = randomBytes(16).toString('hex')
    this.config = config
    this.name = config.serverName
    this.opts = opts
    this.startedAt = Date.now()
    this.lastHumanSeenAt = this.startedAt
    this.loader = loaderFromPack(packBytes)
    this.pack = { hash: LevelLoader.hashPack(packBytes), b64: bytesToBase64(packBytes) }
    this.match = new Match(config, this.loader.levelNames, this.startedAt)
    this.match.takeEvents()
    this.bots = config.bots > 0 ? new BotDriver(this.loader, this.match, config) : null
    this.bots?.onMap(this.match.getMap())
    if (isServerRoadMode(config.afterFinish)) {
      const markov = config.afterFinish === 'rainbow-markov'
      let judge = opts.roadJudge
      if (judge === undefined) {
        const pool = new RoadJudgePool(2)
        this.judgePool = pool
        judge = (req) => pool.judge(req)
      }
      // The AI builder drafts many pieces and lets the critic choose which ones the bots ride.
      let critic: RoadCritic | null = null
      if (!markov && opts.roadJudge === undefined) {
        try {
          critic = RoadCritic.load()
        } catch (err) {
          this.log(`rainbow-ai: no road critic, the bots ride every draft: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
      this.rainbowAi = new RainbowAi({
        loader: this.loader,
        ...(markov ? { name: 'rainbow-markov', quitIfLeadBlocks: true } : {}),
        // The AI road is planned in sections, which the model and pieces of real tracks compete to fill.
        ...(markov ? {} : { sections: true }),
        client: (opts.trackBuilder ?? (() => (markov ? MarkovBuilder.start() : startAiBuilder())))(),
        ...(judge !== null ? { judge } : {}),
        ...(critic !== null ? { critic } : {}),
        broadcast: (msg) => this.broadcast(msg),
        log: (l) => this.log(l),
      })
      this.onRainbowMap(this.match.getMap())
    }
    if (this.bots !== null && this.bots.kids.size > 0 && (config.botTalk === 'ru' || config.botTalk === 'en')) {
      this.chatGovernor = new ChatGovernor()
      this.chat = new ChatDirector({
        match: this.match,
        talkers: this.bots.kids,
        lang: config.botTalk,
        mat: config.botSwear === true,
        governor: this.chatGovernor,
        bank: new LineBank(),
        post: (id, text) => this.postBotChat(id, text),
        log: (l) => this.log(l),
      })
      const chat = this.chat
      this.match.onChatter = (ev, now) => chat.onEvent(ev, now)
      this.log(`bots talk ${config.botTalk}${config.botSwear === true ? ' (swearing on)' : ''}: ${[...this.bots.kids.values()].map((k) => k.handle).join(', ')}`)
      if (opts.chatModel !== false) this.startChatModel()
    }
    if (this.bots !== null) {
      this.bots.board.onNewTeacher = (t) =>
        this.log(`bots now studying ${t.name}'s run (${t.finished ? `finished, ${t.timeCs} cs` : `reached x=${Math.round(t.reachX)}`})`)
      this.bots.onPhotoFinish = (t, o) =>
        this.log(o.ok ? `bots can replay ${t.name}'s run: photo finish at ${o.photo.plans[0].timeCs} cs vs ${t.timeCs} cs` : `${t.name}'s run cannot be replayed: ${o.reason}`)
    }
    this.http = http.createServer((_req, res) => {
      res.writeHead(426, { 'content-type': 'text/plain' })
      res.end('Gravity Defied LAN game server (WebSocket only)\n')
    })
    this.wss = new WebSocketServer({ server: this.http, maxPayload: 65536 })
    this.wss.on('error', () => {})
    this.wss.on('connection', (ws) => this.onConnection(ws))
  }

  /** Brings the chat model up in the background; the kids use canned lines until (unless) it passes. */
  private startChatModel(): void {
    const probe = probeChatModel()
    const gov = this.chatGovernor
    const chat = this.chat
    if (gov === null || chat === null) return
    if (!probe.ok) {
      this.log(`[chat] canned lines only: ${probe.reason}`)
      return
    }
    ModelClient.start(probe, (l) => this.log(l), DEFAULT_LIMITS.msPerToken.min)
      .then(({ client, msPerToken }) => {
        if (this.stopped) {
          client.close()
          return
        }
        this.chatModel = client
        client.onDown = (reason) => {
          this.log(`[chat] model down (${reason}): canned lines`)
          gov.modelDown(Date.now())
          chat.setModel(null)
        }
        chat.setModel(client)
        gov.modelUp(msPerToken, Date.now())
      })
      .catch((err: Error) => this.log(`[chat] canned lines only: ${err.message}`))
  }

  static async start(config: HostConfig, packBytes: Uint8Array, opts: HostedServerOptions = {}): Promise<HostedServer> {
    const s = new HostedServer(config, packBytes, opts)
    s.port = await listenFirstFree(s.http, '0.0.0.0')
    s.beacon.start(() => s.beaconPayload())
    s.lastTickPerf = performance.now()
    s.tickTimer = setInterval(() => s.safeTick(), TICK_MS)
    s.pingTimer = setInterval(() => s.pingAll(), WS_PING_MS)
    s.log(`hosting "${s.name}" on port ${s.port} (${config.bots}${config.botMode === 'neural' ? ' ANE neural' : ''} bots, ${config.timeLimitS}s per map)`)
    s.logMap()
    return s
  }

  private log(line: string): void {
    ;(this.opts.log ?? ((l: string) => console.log(`[gdmp] ${l}`)))(line)
  }

  private logMap(): void {
    const m = this.match.getMap()
    this.log(`map ${m.mapSeq}: ${m.trackName} (level ${m.level}, track ${m.track})`)
  }

  humans(): number {
    return this.match.connectedHumans()
  }

  beaconPayload(): BeaconPayload {
    const m = this.match.getMap()
    return {
      proto: 'gdmp',
      v: 1,
      serverId: this.serverId,
      name: this.name,
      port: this.port,
      humans: this.humans(),
      bots: this.config.bots,
      ...(this.config.botMode === 'neural' ? { botMode: 'neural' as const } : {}),
      ...afterFinishField(this.config.afterFinish),
      maxHumans: MAX_HUMANS,
      trackName: m.trackName,
      level: m.level,
      league: m.league,
      timeLimitS: this.config.timeLimitS,
    }
  }

  private serverInfo(): ServerInfo {
    return {
      serverId: this.serverId,
      name: this.name,
      timeLimitS: this.config.timeLimitS,
      maxHumans: MAX_HUMANS,
      bots: this.config.bots,
      ...(this.config.botMode === 'neural' ? { botMode: 'neural' as const } : {}),
      ...afterFinishField(this.config.afterFinish),
    }
  }

  // --- tick loop ---------------------------------------------------------------

  private safeTick(): void {
    try {
      const nowPerf = performance.now()
      this.tickAccumulator += nowPerf - this.lastTickPerf
      this.lastTickPerf = nowPerf
      let ticks = 0
      while (this.tickAccumulator >= TICK_MS && ticks < MAX_CATCHUP_TICKS) {
        this.tickAccumulator -= TICK_MS
        this.tick(Date.now())
        ticks++
        if (this.stopped) return
      }
      if (this.tickAccumulator > TICK_MS * MAX_CATCHUP_TICKS) this.tickAccumulator = 0
    } catch (err) {
      console.error('[gdmp] tick error:', err)
    }
  }

  private tick(now: number): void {
    const t0 = performance.now()
    for (const ev of this.match.update(now)) this.onMatchEvent(ev)
    this.bots?.tick(now)
    if (this.rainbowAi !== null && this.match.phase(now) !== 'results') this.rainbowAi.tick(this.frontierLevelX(), now)
    this.chatGovernor?.noteTick(performance.now() - t0)
    this.chat?.tick(now)

    if (now - this.lastGhostsAt >= SNAPSHOT_INTERVAL_MS) {
      this.lastGhostsAt = now
      this.broadcastGhosts(now)
    }

    if (this.match.consumeDirty()) this.standingsDirty = true
    if (this.standingsDirty && now - this.lastStandingsAt >= STANDINGS_MIN_INTERVAL_MS) {
      this.standingsDirty = false
      this.lastStandingsAt = now
      this.broadcast({ t: 'standings', standings: this.match.standings() })
    }

    const purged = this.match.purgeHeld(now)
    if (purged.length > 0) this.broadcastRoster()

    if (this.humans() > 0) {
      this.lastHumanSeenAt = now
    } else if (now - this.lastHumanSeenAt >= IDLE_SHUTDOWN_MS) {
      this.stop('idle')
    }
  }

  private onMatchEvent(ev: MatchEvent): void {
    if (ev.type === 'results') {
      const w = ev.winner
      this.log(`results map ${ev.mapSeq}: ${w === null ? 'no winner' : w.kind === 'time' ? `${w.name} (${w.timeCs} cs)` : `${w.name} (${this.match.placeText(w.progressF16)})`}`)
      if (ev.stuntWinner !== null) this.log(`stunt winner: ${ev.stuntWinner.name} (${ev.stuntWinner.points} pts)`)
      this.broadcast({ t: 'results', mapSeq: ev.mapSeq, winner: ev.winner, rows: ev.rows, nextAt: ev.nextAt, stuntWinner: ev.stuntWinner, ...(ev.segments !== undefined ? { segments: ev.segments } : {}) })
    } else if (ev.type === 'segments') {
      this.broadcast({ t: 'segments', mapSeq: ev.mapSeq, best: ev.best })
    } else if (ev.type === 'stunt') {
      this.pushStunt(ev.stunt)
    } else if (ev.type === 'stunts') {
      this.broadcast({ t: 'stunts', stunts: ev.stunts })
    } else if (ev.type === 'record') {
      this.pushChatMessage({ id: ev.id, name: ev.name, hue: ev.hue, text: ev.text, at: ev.at })
    } else {
      this.logMap()
      this.bots?.onMap(ev.map)
      this.broadcast({ t: 'map', map: ev.map })
      if (this.rainbowAi !== null) this.onRainbowMap(ev.map)
      this.standingsDirty = true
    }
  }

  /** Rainbow Road built here: the road restarts from the end of the new map's track. */
  private onRainbowMap(map: MapInfo): void {
    // The bots' driver loads the map into the shared loader; without bots nothing else does.
    if (this.bots === null) this.loader.loadLevel(map.level, map.track)
    this.rainbowAi?.onMap(map)
  }

  /** Level-space x (file units << 13) of the frontmost rider, human or bot, from their latest states. */
  private frontierLevelX(): number {
    let x = 0
    for (const p of this.match.all()) {
      const s = p.lastSnap
      if (s !== null) x = Math.max(x, s.p[2] >> 1, s.p[4] >> 1)
    }
    return x
  }

  /** Broadcasts a scored stunt (chat only gets the stunt of the minute, from Match). */
  private pushStunt(stunt: StuntEvent): void {
    this.log(`[stunt] ${stunt.text}`)
    this.broadcast({ t: 'stunt', stunt })
  }

  /** Stores and broadcasts a chat message (server announcements reuse the chat history). */
  private pushChatMessage(entry: ChatMessage): void {
    this.chatHistory.push(entry)
    if (this.chatHistory.length > CHAT_HISTORY_LIMIT) this.chatHistory.shift()
    this.broadcast({ t: 'chat', msg: entry })
  }

  private broadcastGhosts(now: number): void {
    const phase = this.match.phase(now)
    if (phase === 'results') return
    const frames: GhostFrame[] = []
    for (const p of this.match.all()) {
      // Riders in Battle Royale's afterlife are seen by nobody but themselves.
      if (p.lastSnap !== null && !p.out && now - p.lastSnapAt < GHOST_STALE_MS) {
        frames.push({ id: p.id, runId: p.lastSnapRunId, at: p.lastSnapAt, s: p.lastSnap })
      }
    }
    if (frames.length === 0) return
    for (const c of this.conns) {
      if (c.playerId === null) continue
      const g = frames.filter((f) => f.id !== c.playerId)
      if (g.length > 0) this.send(c, { t: 'ghosts', serverNow: now, g })
    }
  }

  // --- connections -------------------------------------------------------------

  private onConnection(ws: WebSocket): void {
    const conn: Conn = { ws, playerId: null, isHost: false, windowStart: Date.now(), windowCount: 0, chatSentAt: [], lastPongAt: Date.now(), helloTimer: null }
    this.conns.add(conn)
    conn.helloTimer = setTimeout(() => {
      if (conn.playerId === null) {
        this.send(conn, { t: 'error', code: 'badHello', message: 'No hello received' })
        ws.close(4000, 'no hello')
      }
    }, HELLO_TIMEOUT_MS)
    ws.on('pong', () => {
      conn.lastPongAt = Date.now()
    })
    ws.on('message', (data: RawData, isBinary: boolean) => {
      try {
        this.onMessage(conn, data, isBinary)
      } catch (err) {
        console.error('[gdmp] message handler error:', err)
      }
    })
    ws.on('close', () => this.onClose(conn))
    ws.on('error', () => {
      /* close follows */
    })
  }

  private onMessage(conn: Conn, data: RawData, isBinary: boolean): void {
    const now = Date.now()
    if (now - conn.windowStart >= 1000) {
      conn.windowStart = now
      conn.windowCount = 0
    }
    if (++conn.windowCount > RATE_LIMIT_PER_S || isBinary) return
    const msg = parseC2S(data.toString())
    if (msg === null) {
      if (conn.playerId === null) {
        this.send(conn, { t: 'error', code: 'badHello', message: 'Malformed hello' })
        conn.ws.close(4000, 'bad hello')
      }
      return
    }
    if (conn.playerId === null) {
      if (msg.t !== 'hello') {
        this.send(conn, { t: 'error', code: 'badHello', message: 'Expected hello' })
        conn.ws.close(4000, 'bad hello')
        return
      }
      this.onHello(conn, msg, now)
      return
    }
    this.onPlayerMessage(conn, conn.playerId, msg, now)
  }

  private onHello(conn: Conn, msg: Extract<C2S, { t: 'hello' }>, now: number): void {
    if (conn.helloTimer !== null) clearTimeout(conn.helloTimer)
    conn.helloTimer = null
    if (msg.v !== PROTOCOL_VERSION) {
      this.send(conn, { t: 'error', code: 'version', message: 'Different game version' })
      conn.ws.close(4001, 'version')
      return
    }
    // A second socket for the same tab (e.g. a reconnect racing the old close) replaces the first.
    const existing = this.match.all().find((p) => !p.isBot && p.clientId === msg.clientId && p.connected)
    if (existing !== undefined) {
      const old = this.byPlayer.get(existing.id)
      if (old !== undefined) {
        old.playerId = null
        this.byPlayer.delete(existing.id)
        old.ws.close(4002, 'replaced')
      }
      this.match.disconnect(existing.id, now)
    }
    let rec = this.match.reattach(msg.clientId)
    if (rec === null) {
      if (this.humans() >= MAX_HUMANS) {
        this.send(conn, { t: 'error', code: 'full', message: 'Server full' })
        conn.ws.close(4003, 'full')
        return
      }
      const all = this.match.all()
      rec = this.match.addHuman({
        clientId: msg.clientId,
        name: uniqueName(msg.name, all.map((p) => p.name), PLAYER_NAME_MAX),
        hue: assignHue(all.map((p) => p.hue)),
      }, now)
      this.log(`${rec.name} joined`)
    } else {
      this.log(`${rec.name} rejoined`)
    }
    conn.playerId = rec.id
    conn.isHost = msg.hostToken !== undefined && msg.hostToken === this.hostToken
    this.byPlayer.set(rec.id, conn)
    this.send(conn, {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      playerId: rec.id,
      isHost: conn.isHost,
      server: this.serverInfo(),
      pack: this.pack,
      roster: this.match.rosterEntries(),
      map: this.match.getMap(),
      standings: this.match.standings(),
      ...(this.match.stuntRows().length > 0 ? { stunts: this.match.stuntRows() } : {}),
      ...(this.chatHistory.length > 0 ? { chat: this.chatHistory } : {}),
      ...(this.match.career ? { segments: this.match.segments(), careerSeg: rec.careerSeg } : {}),
      serverNow: now,
    })
    const road = this.rainbowAi?.replay()
    if (road != null) this.send(conn, road)
    this.broadcastRoster()
  }

  private onPlayerMessage(conn: Conn, id: string, msg: C2S, now: number): void {
    switch (msg.t) {
      case 'ping':
        this.send(conn, { t: 'pong', id: msg.id, clientSentAt: msg.clientSentAt, serverNow: Date.now() })
        return
      case 'runStart':
        this.match.reportRunStart(id, msg.runId)
        this.bots?.observeRunStart(id, this.playerName(id), msg.runId, msg.persp)
        return
      case 'state':
        this.match.reportState(id, msg.runId, msg.progressF16, msg.s, now)
        if (this.match.phase(now) === 'racing') this.bots?.observeState(id, this.playerName(id), msg.runId, msg.runCs, msg.s, msg.in)
        return
      case 'crash':
        this.match.reportCrash(id, msg.runId, msg.progressF16, now)
        this.bots?.observeCrash(id, msg.runId, msg.in)
        return
      case 'finish':
        if (this.match.reportFinish(id, msg.runId, msg.timeCs, now)) this.bots?.observeFinish(id, msg.runId, msg.timeCs, msg.in)
        else this.bots?.observeCrash(id, msg.runId, msg.in)
        return
      case 'segment':
        this.match.reportSegment(id, msg.runId, msg.seg, msg.timeCs, now)
        return
      case 'stunt':
        this.match.reportStunt(id, msg.runId, msg.s, now)
        return
      case 'spectate':
        this.match.reportSpectate(id, msg.on)
        return
      case 'chat':
        this.onChat(conn, id, msg.text, now)
        return
      case 'admin':
        if (conn.isHost && msg.op === 'stop') this.stop('stopped')
        return
      case 'bye':
        conn.ws.close(1000, 'bye')
        return
      case 'hello':
        return
    }
  }

  private onChat(conn: Conn, id: string, text: string, now: number): void {
    while (conn.chatSentAt.length > 0 && now - conn.chatSentAt[0] >= CHAT_WINDOW_MS) {
      conn.chatSentAt.shift()
    }
    if (conn.chatSentAt.length >= CHAT_MAX_PER_WINDOW) return
    conn.chatSentAt.push(now)
    const rec = this.match.get(id)
    if (rec === undefined) return
    const entry: ChatMessage = { id: rec.id, name: rec.name, hue: rec.hue, text, at: now }
    this.chatHistory.push(entry)
    if (this.chatHistory.length > CHAT_HISTORY_LIMIT) this.chatHistory.shift()
    this.log(`[chat] ${rec.name}: ${text}`)
    this.broadcast({ t: 'chat', msg: entry })
    this.chat?.onChat(id, text, now)
  }

  /** A talking bot's line. */
  private postBotChat(id: string, text: string): void {
    const rec = this.match.get(id)
    if (rec === undefined) return
    this.log(`[chat] ${rec.name}: ${text}`)
    this.pushChatMessage({ id: rec.id, name: rec.name, hue: rec.hue, text, at: Date.now() })
  }

  private playerName(id: string): string {
    return this.match.get(id)?.name ?? 'someone'
  }

  private onClose(conn: Conn): void {
    if (conn.helloTimer !== null) clearTimeout(conn.helloTimer)
    this.conns.delete(conn)
    const id = conn.playerId
    if (id === null || this.stopped) return
    if (this.byPlayer.get(id) === conn) this.byPlayer.delete(id)
    this.match.disconnect(id, Date.now())
    this.log(`${this.match.get(id)?.name ?? id} left`)
    this.broadcastRoster()
  }

  private pingAll(): void {
    const now = Date.now()
    for (const c of this.conns) {
      if (now - c.lastPongAt > WS_DEAD_MS) {
        c.ws.terminate()
        continue
      }
      try {
        c.ws.ping()
      } catch {
        /* closing */
      }
    }
  }

  private send(conn: Conn, msg: S2C): void {
    if (conn.ws.readyState === WebSocket.OPEN) conn.ws.send(JSON.stringify(msg))
  }

  private broadcast(msg: S2C): void {
    const raw = JSON.stringify(msg)
    for (const c of this.conns) {
      if (c.playerId !== null && c.ws.readyState === WebSocket.OPEN) c.ws.send(raw)
    }
  }

  private broadcastRoster(): void {
    this.broadcast({ t: 'roster', roster: this.match.rosterEntries() })
  }

  // --- lifecycle ---------------------------------------------------------------

  isStopped(): boolean {
    return this.stopped
  }

  stop(reason: ClosedReason): void {
    if (this.stopped) return
    this.stopped = true
    this.log(`stopping (${reason})`)
    const raw = JSON.stringify({ t: 'closed', reason } satisfies S2C)
    for (const c of this.conns) {
      try {
        if (c.ws.readyState === WebSocket.OPEN) c.ws.send(raw)
        c.ws.close(1001, reason)
      } catch {
        /* ignore */
      }
    }
    if (this.tickTimer !== null) clearInterval(this.tickTimer)
    if (this.pingTimer !== null) clearInterval(this.pingTimer)
    this.bots?.dispose()
    this.rainbowAi?.dispose()
    this.judgePool?.close()
    this.chatGovernor?.close()
    this.chatModel?.close()
    this.beacon.stop()
    // Give the close frames a moment to flush before tearing the sockets down.
    setTimeout(() => {
      for (const c of this.conns) c.ws.terminate()
      this.wss.close()
      this.http.close()
    }, 200)
    this.opts.onStopped?.(reason)
  }
}
