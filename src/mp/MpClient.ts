// WebSocket client for one game server: validation, clock sync and auto-reconnect (multi.md §7.3).
import { PROTOCOL_VERSION, isLoopbackHost, parseS2C, type C2S, type S2C, type Welcome } from './protocol.ts'

const CONNECT_TIMEOUT_MS = 4000
const PING_INTERVAL_MS = 2000
const FAST_PINGS = 5
const FAST_PING_INTERVAL_MS = 120
const CLOCK_SAMPLES = 8
const RECONNECT_DELAYS_MS = [1000, 2000, 4000]

export type HelloInfo = { name: string; clientId: string; hostToken?: string }

type Events = {
  [K in S2C['t']]: Extract<S2C, { t: K }>
} & {
  reconnecting: { attempt: number }
  reconnected: Welcome
  lost: { reason: string }
}
type EventName = keyof Events

export class MpConnectError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export class MpClient {
  private ws: WebSocket | null = null
  private url = ''
  private endpoint: { address: string; port: number } | null = null
  private hello: HelloInfo | null = null
  private readonly listeners = new Map<EventName, Set<(ev: never) => void>>()
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private fastPingTimer: ReturnType<typeof setInterval> | null = null
  private pingId = 0
  private samples: Array<{ rtt: number; offset: number }> = []
  private offsetMs = 0
  private closedByUs = false
  private serverClosed = false
  private reconnecting = false
  rttMs = 0

  serverNow(): number {
    return Date.now() + this.offsetMs
  }

  isReconnecting(): boolean {
    return this.reconnecting
  }

  getEndpoint(): { address: string; port: number } | null {
    return this.endpoint
  }

  on<K extends EventName>(type: K, cb: (ev: Events[K]) => void): () => void {
    let set = this.listeners.get(type)
    if (set === undefined) {
      set = new Set()
      this.listeners.set(type, set)
    }
    set.add(cb as (ev: never) => void)
    return () => set.delete(cb as (ev: never) => void)
  }

  private emit<K extends EventName>(type: K, ev: Events[K]): void {
    const set = this.listeners.get(type)
    if (set === undefined) return
    for (const cb of set) (cb as (e: Events[K]) => void)(ev)
  }

  async connect(address: string, port: number, hello: HelloInfo): Promise<Welcome> {
    // The launcher reports its own server as 127.0.0.1; a page opened from another device reaches it via the page's host.
    if (isLoopbackHost(address) && !isLoopbackHost(location.hostname)) address = location.hostname
    const host = address.includes(':') && !address.startsWith('[') ? `[${address}]` : address
    this.endpoint = { address, port }
    this.url = `ws://${host}:${port}/`
    this.hello = hello
    this.closedByUs = false
    this.serverClosed = false
    return await this.open()
  }

  private open(): Promise<Welcome> {
    return new Promise<Welcome>((resolve, reject) => {
      let ws: WebSocket
      try {
        ws = new WebSocket(this.url)
      } catch (err) {
        reject(new MpConnectError('connect', (err as Error).message))
        return
      }
      let welcomed = false
      const timer = setTimeout(() => {
        if (!welcomed) {
          ws.close()
          reject(new MpConnectError('timeout', 'Could not connect'))
        }
      }, CONNECT_TIMEOUT_MS)
      ws.onopen = () => {
        const h = this.hello
        if (h === null) return
        const msg: C2S = { t: 'hello', v: PROTOCOL_VERSION, name: h.name, clientId: h.clientId, ...(h.hostToken !== undefined ? { hostToken: h.hostToken } : {}) }
        ws.send(JSON.stringify(msg))
      }
      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return
        const msg = parseS2C(ev.data)
        if (msg === null) return
        if (!welcomed) {
          if (msg.t === 'welcome') {
            welcomed = true
            clearTimeout(timer)
            this.ws = ws
            this.offsetMs = msg.serverNow - Date.now()
            this.samples = []
            this.startPings()
            resolve(msg)
          } else if (msg.t === 'error') {
            clearTimeout(timer)
            this.serverClosed = true
            ws.close()
            reject(new MpConnectError(msg.code, msg.message))
          }
          return
        }
        if (msg.t === 'pong') this.onPong(msg.clientSentAt, msg.serverNow)
        if (msg.t === 'closed') this.serverClosed = true
        this.emit(msg.t, msg as never)
      }
      ws.onclose = (ev) => {
        clearTimeout(timer)
        // 4002: another socket with our clientId took over; reconnecting would just fight it.
        const replaced = ev.code === 4002 && welcomed
        if (!welcomed) {
          reject(new MpConnectError('connect', 'Could not connect'))
          return
        }
        if (this.ws === ws) this.ws = null
        this.stopPings()
        if (replaced && !this.closedByUs) {
          this.serverClosed = true
          this.emit('lost', { reason: 'Replaced by another tab' })
          return
        }
        if (!this.closedByUs && !this.serverClosed) void this.reconnect()
      }
      ws.onerror = () => {
        /* onclose follows */
      }
    })
  }

  private async reconnect(): Promise<void> {
    if (this.reconnecting) return
    this.reconnecting = true
    for (let i = 0; i < RECONNECT_DELAYS_MS.length; i++) {
      this.emit('reconnecting', { attempt: i + 1 })
      await new Promise((r) => setTimeout(r, RECONNECT_DELAYS_MS[i]))
      if (this.closedByUs) {
        this.reconnecting = false
        return
      }
      try {
        const w = await this.open()
        this.reconnecting = false
        this.emit('reconnected', w)
        return
      } catch (err) {
        if (err instanceof MpConnectError && (err.code === 'version' || err.code === 'full' || err.code === 'rejected')) break
      }
    }
    this.reconnecting = false
    if (!this.closedByUs) this.emit('lost', { reason: 'Connection lost' })
  }

  private startPings(): void {
    this.stopPings()
    let fast = 0
    this.sendPing()
    this.fastPingTimer = setInterval(() => {
      this.sendPing()
      if (++fast >= FAST_PINGS - 1 && this.fastPingTimer !== null) {
        clearInterval(this.fastPingTimer)
        this.fastPingTimer = null
      }
    }, FAST_PING_INTERVAL_MS)
    this.pingTimer = setInterval(() => this.sendPing(), PING_INTERVAL_MS)
  }

  private stopPings(): void {
    if (this.pingTimer !== null) clearInterval(this.pingTimer)
    if (this.fastPingTimer !== null) clearInterval(this.fastPingTimer)
    this.pingTimer = null
    this.fastPingTimer = null
  }

  private sendPing(): void {
    this.send({ t: 'ping', id: ++this.pingId, clientSentAt: Date.now() })
  }

  /** offset = serverNow − (clientSentAt + rtt/2); keep the lowest-RTT sample of the last 8. */
  private onPong(clientSentAt: number, serverNow: number): void {
    const rtt = Math.max(0, Date.now() - clientSentAt)
    this.samples.push({ rtt, offset: serverNow - (clientSentAt + rtt / 2) })
    if (this.samples.length > CLOCK_SAMPLES) this.samples.shift()
    let best = this.samples[0]
    for (const s of this.samples) if (s.rtt < best.rtt) best = s
    this.offsetMs = best.offset
    this.rttMs = best.rtt
  }

  send(msg: C2S): void {
    if (this.ws !== null && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  close(): void {
    this.closedByUs = true
    this.stopPings()
    const ws = this.ws
    this.ws = null
    if (ws !== null) {
      try {
        ws.close(1000, 'bye')
      } catch {
        /* ignore */
      }
    }
  }
}
