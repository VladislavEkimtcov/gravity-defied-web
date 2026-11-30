// UDP broadcast beacon announcing a hosted server on the LAN (multi.md §6.4).
import dgram from 'node:dgram'
import os from 'node:os'
import { BEACON_INTERVAL_MS, DISCOVERY_PORT, type Beacon as BeaconPayload } from '../src/mp/protocol.ts'

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => ((acc << 8) | (Number(part) & 255)) >>> 0, 0)
}

function intToIpv4(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

/** Directed broadcast address (addr | ~netmask) of every non-internal IPv4 interface. */
export function directedBroadcastAddresses(): string[] {
  const out = new Set<string>()
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== 'IPv4' || ni.internal || ni.netmask === undefined) continue
      const bcast = (ipv4ToInt(ni.address) | (~ipv4ToInt(ni.netmask) >>> 0)) >>> 0
      out.add(intToIpv4(bcast))
    }
  }
  return [...out]
}

export class Beacon {
  private socket: dgram.Socket | null = null
  private timer: NodeJS.Timeout | null = null
  private targets: string[] = []
  private targetsAt = 0

  start(getBeacon: () => BeaconPayload): void {
    if (this.socket !== null) return
    const socket = dgram.createSocket({ type: 'udp4' })
    this.socket = socket
    socket.on('error', (err) => {
      console.warn(`[gdmp] beacon socket error: ${err.message}`)
    })
    socket.bind(0, () => {
      try {
        socket.setBroadcast(true)
      } catch (err) {
        console.warn(`[gdmp] cannot enable broadcast: ${(err as Error).message}`)
      }
      const send = () => {
        if (this.socket === null) return
        const now = Date.now()
        if (now - this.targetsAt > 10000) {
          this.targets = ['255.255.255.255', ...directedBroadcastAddresses()]
          this.targetsAt = now
        }
        const msg = Buffer.from(JSON.stringify(getBeacon()))
        for (const addr of this.targets) {
          socket.send(msg, DISCOVERY_PORT, addr, () => {
            /* unreachable broadcast targets are expected on some interfaces */
          })
        }
      }
      send()
      this.timer = setInterval(send, BEACON_INTERVAL_MS)
    })
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    try {
      this.socket?.close()
    } catch {
      /* already closed */
    }
    this.socket = null
  }
}
