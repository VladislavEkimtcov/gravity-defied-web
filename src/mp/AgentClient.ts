// Same-origin control channel to this machine's launcher (multi.md §7.2).
import { AGENT_WS_PATH, parseA2B, type DiscoveredServer, type HostConfig, type HostingInfo, type PackPayload } from './protocol.ts'

const CONNECT_TIMEOUT_MS = 1500
const HOST_TIMEOUT_MS = 15000

export class AgentClient {
  hosting: HostingInfo | null = null
  aneAvailable = false
  /** The local agent can run the Rainbow Road AI builder (track builder model on the ANE). */
  trackAiAvailable = false
  private ws: WebSocket | null = null
  private connecting: Promise<boolean> | null = null
  private subscribed = false
  private readonly serverListeners = new Set<(list: DiscoveredServer[]) => void>()
  private readonly hostingListeners = new Set<(h: HostingInfo | null) => void>()
  private pendingHost: { resolve: (h: { serverId: string; port: number; hostToken: string }) => void; reject: (e: Error) => void } | null = null
  lastServers: DiscoveredServer[] = []

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN
  }

  /** Opens (or reuses) the agent socket. Resolves false when there is no launcher (e.g. the static build). */
  connect(): Promise<boolean> {
    if (this.isConnected()) return Promise.resolve(true)
    if (this.connecting !== null) return this.connecting
    this.connecting = new Promise<boolean>((resolve) => {
      let settled = false
      const done = (ok: boolean) => {
        if (settled) return
        settled = true
        this.connecting = null
        resolve(ok)
      }
      let ws: WebSocket
      try {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
        ws = new WebSocket(`${proto}//${location.host}${AGENT_WS_PATH}`)
      } catch {
        done(false)
        return
      }
      const timer = setTimeout(() => {
        ws.close()
        done(false)
      }, CONNECT_TIMEOUT_MS)
      ws.onmessage = (ev) => {
        const msg = typeof ev.data === 'string' ? parseA2B(ev.data) : null
        if (msg === null) return
        switch (msg.t) {
          case 'agent':
            this.hosting = msg.hosting
            this.aneAvailable = msg.ane === true
            this.trackAiAvailable = msg.trackAi === true
            for (const cb of this.hostingListeners) cb(this.hosting)
            clearTimeout(timer)
            this.ws = ws
            if (this.subscribed) ws.send(JSON.stringify({ t: 'discover', on: true }))
            done(true)
            return
          case 'servers':
            this.lastServers = msg.list
            for (const cb of this.serverListeners) cb(msg.list)
            return
          case 'hosted':
            this.hosting = { serverId: msg.serverId, port: msg.port, hostToken: msg.hostToken, name: this.hosting?.name ?? '' }
            this.pendingHost?.resolve({ serverId: msg.serverId, port: msg.port, hostToken: msg.hostToken })
            this.pendingHost = null
            return
          case 'hostError':
            this.pendingHost?.reject(new Error(msg.message))
            this.pendingHost = null
            return
        }
      }
      ws.onclose = () => {
        clearTimeout(timer)
        if (this.ws === ws) this.ws = null
        this.pendingHost?.reject(new Error('Launcher disconnected'))
        this.pendingHost = null
        done(false)
      }
      ws.onerror = () => {
        /* onclose follows */
      }
    })
    return this.connecting
  }

  subscribe(on: boolean): void {
    this.subscribed = on
    if (this.isConnected()) this.ws?.send(JSON.stringify({ t: 'discover', on }))
  }

  onServers(cb: (list: DiscoveredServer[]) => void): () => void {
    this.serverListeners.add(cb)
    return () => this.serverListeners.delete(cb)
  }

  onHostingChange(cb: (h: HostingInfo | null) => void): () => void {
    this.hostingListeners.add(cb)
    return () => this.hostingListeners.delete(cb)
  }

  async host(config: HostConfig, pack: PackPayload): Promise<{ serverId: string; port: number; hostToken: string }> {
    if (!(await this.connect()) || this.ws === null) throw new Error('No launcher')
    if (this.pendingHost !== null) throw new Error('Already starting a server')
    const ws = this.ws
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingHost = null
        reject(new Error('Timed out starting the server'))
      }, HOST_TIMEOUT_MS)
      this.pendingHost = {
        resolve: (h) => {
          clearTimeout(timer)
          resolve(h)
        },
        reject: (e) => {
          clearTimeout(timer)
          reject(e)
        },
      }
      ws.send(JSON.stringify({ t: 'host', config, pack }))
    })
  }

  async stopHost(): Promise<void> {
    if (await this.connect()) this.ws?.send(JSON.stringify({ t: 'stopHost' }))
  }
}
