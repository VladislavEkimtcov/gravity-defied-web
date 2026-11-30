// Receives LAN beacons and keeps the list of discovered servers (multi.md §6.3).
import dgram from 'node:dgram'
import { EventEmitter } from 'node:events'
import os from 'node:os'
import { BEACON_TTL_MS, DISCOVERY_PORT, parseBeacon, type DiscoveredServer } from '../src/mp/protocol.ts'

function localAddresses(): Set<string> {
  const out = new Set<string>(['127.0.0.1', '::1'])
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) out.add(ni.address)
  }
  return out
}

function isLinkLocal(addr: string): boolean {
  return addr.startsWith('169.254.') || addr.toLowerCase().startsWith('fe80:')
}

export class DiscoveryListener extends EventEmitter {
  private socket: dgram.Socket | null = null
  private sweepTimer: NodeJS.Timeout | null = null
  private readonly servers = new Map<string, DiscoveredServer>()
  private locals = localAddresses()

  /** False after a socket error (or stop()); the owner should create a fresh listener. */
  get running(): boolean {
    return this.socket !== null
  }

  start(): void {
    if (this.socket !== null) return
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    this.socket = socket
    socket.on('error', (err) => {
      console.warn(`[gdmp] discovery unavailable (udp ${DISCOVERY_PORT}): ${err.message}`)
      this.stop()
    })
    socket.on('message', (msg, rinfo) => this.onMessage(msg, rinfo.address))
    socket.bind(DISCOVERY_PORT)
    this.sweepTimer = setInterval(() => this.sweep(), 1000)
  }

  private onMessage(msg: Buffer, address: string): void {
    if (msg.length > 4096) return
    let parsed: unknown
    try {
      parsed = JSON.parse(msg.toString('utf8'))
    } catch {
      return
    }
    const beacon = parseBeacon(parsed)
    if (beacon === null) return
    const now = Date.now()
    const prev = this.servers.get(beacon.serverId)
    let addr = address
    if (prev !== undefined && isLinkLocal(address) && !isLinkLocal(prev.address)) {
      addr = prev.address
    }
    this.servers.set(beacon.serverId, {
      ...beacon,
      address: addr,
      firstSeenAt: prev?.firstSeenAt ?? now,
      lastSeenAt: now,
      isLocal: this.locals.has(addr),
    })
    this.emit('change')
  }

  private sweep(): void {
    const now = Date.now()
    let changed = false
    for (const [id, s] of this.servers) {
      if (now - s.lastSeenAt > BEACON_TTL_MS) {
        this.servers.delete(id)
        changed = true
      }
    }
    this.locals = localAddresses()
    if (changed) this.emit('change')
  }

  list(): DiscoveredServer[] {
    return [...this.servers.values()].sort((a, b) => a.firstSeenAt - b.firstSeenAt)
  }

  stop(): void {
    if (this.sweepTimer !== null) clearInterval(this.sweepTimer)
    this.sweepTimer = null
    try {
      this.socket?.close()
    } catch {
      /* already closed */
    }
    this.socket = null
  }
}
