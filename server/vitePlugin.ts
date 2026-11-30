// Mounts the LAN multiplayer agent on the Vite dev/preview server (multi.md §6.1).
import type { Server as HttpServer } from 'node:http'
import type { Duplex } from 'node:stream'
import type { Plugin } from 'vite'
import { AGENT_WS_PATH } from '../src/mp/protocol.ts'
import { createAgent, type Agent } from './agent.ts'
import { shareMiddleware } from './share.ts'

const liveAgents = new Set<Agent>()
let signalsHooked = false

/** On Ctrl-C, tell connected players the server closed, then exit as Node would have. */
function hookSignals(): void {
  if (signalsHooked) return
  signalsHooked = true
  const onSignal = (signal: NodeJS.Signals) => {
    for (const a of liveAgents) a.dispose()
    liveAgents.clear()
    setTimeout(() => process.exit(signal === 'SIGINT' ? 130 : 143), 150)
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)
}

function attach(httpServer: HttpServer | null | undefined): void {
  if (httpServer === null || httpServer === undefined) return
  const agent: Agent = createAgent()
  liveAgents.add(agent)
  hookSignals()
  httpServer.on('upgrade', (req, socket: Duplex, head: Buffer) => {
    let pathname = ''
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname
    } catch {
      return
    }
    // Other paths (Vite's HMR socket) are left to their own handlers.
    if (pathname === AGENT_WS_PATH) agent.handleUpgrade(req, socket, head)
  })
  httpServer.on('close', () => {
    liveAgents.delete(agent)
    agent.dispose()
  })
}

export function gdmpPlugin(): Plugin {
  return {
    name: 'gdmp-lan-multiplayer',
    configureServer(server) {
      server.middlewares.use(shareMiddleware)
      attach(server.httpServer as HttpServer | null)
    },
    configurePreviewServer(server) {
      server.middlewares.use(shareMiddleware)
      attach(server.httpServer as HttpServer | null)
    },
  }
}
