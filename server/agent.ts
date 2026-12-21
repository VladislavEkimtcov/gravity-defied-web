// Per-launcher control channel for the local browser: discovery relay and hosting (multi.md §6.2).
import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import {
  BEACON_TTL_MS,
  MAX_PACK_BYTES,
  PROTOCOL_VERSION,
  REMOTE_HOST_ERROR,
  base64ToBytes,
  isLoopbackHost,
  clampHostConfig,
  parseB2A,
  type A2B,
  type B2A,
  type DiscoveredServer,
} from '../src/mp/protocol.ts'
import { DiscoveryListener } from './discovery.ts'
import { HostedServer, loaderFromPack } from './GameServer.ts'
import { probeAne, probeAneWithAutoBuild } from './bots/AneClient.ts'
import { markovBankAvailable } from './bots/MarkovBuilder.ts'
import { clearTrackBuilderProbeCache, probeTrackBuilder } from './bots/TrackBuilderClient.ts'

const DISCOVERY_RELEASE_MS = 30000
const PUSH_INTERVAL_MS = 250

export type Agent = {
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void
  dispose(): void
  getHosted(): HostedServer | null
}

/** Accept only pages served from this machine (or from the same host the agent is served on). */
export function isAllowedOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (origin === undefined) return false
  let hostname: string
  let originHost: string
  try {
    const u = new URL(origin)
    hostname = u.hostname
    originHost = u.host
  } catch {
    return false
  }
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1') return true
  // Same-host fallback only for IP-literal hosts: a DNS-rebinding page uses a hostname, never a bare IP.
  const bare = hostname.replace(/^\[|\]$/g, '')
  return host !== undefined && originHost === host && isIP(bare) !== 0
}

export function createAgent(): Agent {
  const wss = new WebSocketServer({ noServer: true, maxPayload: Math.ceil(MAX_PACK_BYTES / 3) * 4 + 65536 })
  const browsers = new Set<WebSocket>()
  /** Browsers on this machine. Pages opened from other LAN devices can discover and join, not host. */
  const localBrowsers = new WeakSet<WebSocket>()
  const subscribers = new Set<WebSocket>()
  let discovery: DiscoveryListener | null = null
  let releaseTimer: NodeJS.Timeout | null = null
  let hosted: HostedServer | null = null
  let hostPending: Promise<HostedServer> | null = null
  let pushTimer: NodeJS.Timeout | null = null
  let lastPushAt = 0
  /** Our own beacons can still be in flight (or cached) right after a stop. */
  const recentlyStopped = new Map<string, number>()
  let aneAvailable = probeAne().available
  let trackAiAvailable = probeTrackBuilder().available

  const send = (ws: WebSocket, msg: A2B) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
  }

  const hostingInfo = () => (hosted === null ? null : { serverId: hosted.serverId, port: hosted.port, hostToken: hosted.hostToken, name: hosted.name })

  const serverList = (): DiscoveredServer[] => {
    const now = Date.now()
    for (const [id, at] of recentlyStopped) if (now - at > BEACON_TTL_MS + 1000) recentlyStopped.delete(id)
    const list = (discovery?.list() ?? []).filter((s) => s.serverId !== hosted?.serverId && !recentlyStopped.has(s.serverId))
    if (hosted !== null) {
      list.push({ ...hosted.beaconPayload(), address: '127.0.0.1', firstSeenAt: hosted.startedAt, lastSeenAt: now, isLocal: true })
    }
    return list.sort((a, b) => a.firstSeenAt - b.firstSeenAt)
  }

  const pushServersNow = () => {
    pushTimer = null
    lastPushAt = Date.now()
    const msg: A2B = { t: 'servers', list: serverList() }
    for (const ws of subscribers) send(ws, msg)
  }

  const pushServers = () => {
    if (subscribers.size === 0 || pushTimer !== null) return
    const wait = Math.max(0, PUSH_INTERVAL_MS - (Date.now() - lastPushAt))
    pushTimer = setTimeout(pushServersNow, wait)
  }

  const ensureDiscovery = () => {
    if (releaseTimer !== null) {
      clearTimeout(releaseTimer)
      releaseTimer = null
    }
    if (discovery !== null && !discovery.running) discovery = null
    if (discovery === null) {
      discovery = new DiscoveryListener()
      discovery.on('change', pushServers)
      discovery.start()
    }
  }

  const releaseDiscoveryLater = () => {
    if (subscribers.size > 0 || releaseTimer !== null) return
    releaseTimer = setTimeout(() => {
      releaseTimer = null
      if (subscribers.size === 0) {
        discovery?.stop()
        discovery = null
      }
    }, DISCOVERY_RELEASE_MS)
  }

  const helloFor = (ws: WebSocket): A2B => ({
    t: 'agent',
    v: PROTOCOL_VERSION,
    hosting: localBrowsers.has(ws) ? hostingInfo() : null,
    ...(localBrowsers.has(ws) && aneAvailable ? { ane: true } : {}),
    ...(localBrowsers.has(ws) && trackAiAvailable ? { trackAi: true } : {}),
  })

  const broadcastAgentHello = () => {
    for (const ws of browsers) send(ws, helloFor(ws))
  }

  if (!aneAvailable) {
    void probeAneWithAutoBuild().then((res) => {
      if (res.available && !aneAvailable) {
        aneAvailable = true
        // The same build makes the track builder worker.
        clearTrackBuilderProbeCache()
        trackAiAvailable = probeTrackBuilder().available
        broadcastAgentHello()
      }
    })
  }

  // Subscribers also see the local server's player count change.
  const refreshTimer = setInterval(() => {
    if (hosted !== null) pushServers()
  }, 1000)

  const startHosting = async (ws: WebSocket, msg: Extract<B2A, { t: 'host' }>) => {
    if (!localBrowsers.has(ws)) {
      send(ws, { t: 'hostError', message: REMOTE_HOST_ERROR })
      return
    }
    if (hosted !== null) {
      send(ws, { t: 'hosted', serverId: hosted.serverId, port: hosted.port, hostToken: hosted.hostToken })
      return
    }
    if (hostPending !== null) {
      try {
        const h = await hostPending
        send(ws, { t: 'hosted', serverId: h.serverId, port: h.port, hostToken: h.hostToken })
      } catch (err) {
        send(ws, { t: 'hostError', message: (err as Error).message })
      }
      return
    }
    let bytes: Uint8Array
    let trackCounts: number[]
    try {
      if (msg.pack.b64.length > Math.ceil(MAX_PACK_BYTES / 3) * 4) throw new Error('too large')
      bytes = base64ToBytes(msg.pack.b64)
      if (bytes.length === 0 || bytes.length > MAX_PACK_BYTES) throw new Error('bad size')
      trackCounts = loaderFromPack(bytes).levelNames.map((n) => n.length)
    } catch {
      send(ws, { t: 'hostError', message: 'Invalid level pack' })
      return
    }
    const config = clampHostConfig(msg.config, trackCounts)
    if (config.botMode === 'neural' && !aneAvailable) delete config.botMode
    // Without the track builder (not Apple Silicon, not built, no weights) the road comes from the pack.
    if (config.afterFinish === 'rainbow-ai' && !trackAiAvailable) config.afterFinish = 'rainbow-next'
    if (config.afterFinish === 'rainbow-markov' && !markovBankAvailable()) config.afterFinish = 'rainbow-next'
    hostPending = HostedServer.start(config, bytes, {
      onStopped: () => {
        if (hosted !== null) recentlyStopped.set(hosted.serverId, Date.now())
        hosted = null
        broadcastAgentHello()
        pushServers()
      },
    })
    try {
      hosted = await hostPending
      send(ws, { t: 'hosted', serverId: hosted.serverId, port: hosted.port, hostToken: hosted.hostToken })
      broadcastAgentHello()
      pushServers()
    } catch (err) {
      send(ws, { t: 'hostError', message: (err as Error).message })
    } finally {
      hostPending = null
    }
  }

  const onMessage = (ws: WebSocket, raw: string) => {
    const msg = parseB2A(raw)
    if (msg === null) return
    switch (msg.t) {
      case 'discover':
        if (msg.on) {
          subscribers.add(ws)
          ensureDiscovery()
          pushServersNow()
        } else {
          subscribers.delete(ws)
          releaseDiscoveryLater()
        }
        return
      case 'host':
        void startHosting(ws, msg)
        return
      case 'stopHost':
        if (localBrowsers.has(ws)) hosted?.stop('stopped')
        return
    }
  }

  wss.on('connection', (ws, req: IncomingMessage) => {
    browsers.add(ws)
    if (isLoopbackHost(req.socket.remoteAddress ?? '')) localBrowsers.add(ws)
    send(ws, helloFor(ws))
    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        try {
          onMessage(ws, data.toString())
        } catch (err) {
          console.error('[gdmp] agent message error:', err)
        }
      }
    })
    ws.on('close', () => {
      browsers.delete(ws)
      subscribers.delete(ws)
      releaseDiscoveryLater()
    })
    ws.on('error', () => {})
  })

  return {
    handleUpgrade(req, socket, head) {
      if (!isAllowedOrigin(req.headers.origin, req.headers.host)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
        socket.destroy()
        return
      }
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
    },
    dispose() {
      clearInterval(refreshTimer)
      if (pushTimer !== null) clearTimeout(pushTimer)
      if (releaseTimer !== null) clearTimeout(releaseTimer)
      hosted?.stop('stopped')
      hosted = null
      discovery?.stop()
      discovery = null
      for (const ws of browsers) ws.close(1001, 'launcher exiting')
      wss.close()
    },
    getHosted() {
      return hosted
    },
  }
}
