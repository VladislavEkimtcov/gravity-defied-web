import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { HostedServer } from './GameServer.ts'
import { PROTOCOL_VERSION, parseS2C, type S2C } from '../src/mp/protocol.ts'
import { repoRoot } from './testUtil.ts'

const pack = new Uint8Array(fs.readFileSync(path.join(repoRoot, 'src/assets/levels.mrg')))

type Client = { ws: WebSocket; next(t: S2C['t'], timeoutMs?: number): Promise<S2C>; send(o: unknown): void; seen: S2C[] }

async function connect(port: number): Promise<Client> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/`)
  const seen: S2C[] = []
  const waiters: Array<{ t: string; resolve: (m: S2C) => void }> = []
  ws.on('message', (data) => {
    const m = parseS2C(data.toString())
    assert.ok(m, `server sent an invalid frame: ${data.toString().slice(0, 120)}`)
    seen.push(m)
    for (let i = 0; i < waiters.length; i++) {
      if (waiters[i].t === m.t) {
        waiters.splice(i, 1)[0].resolve(m)
        i--
      }
    }
  })
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve())
    ws.once('error', reject)
  })
  return {
    ws,
    seen,
    send: (o) => ws.send(JSON.stringify(o)),
    next: (t, timeoutMs = 6000) =>
      new Promise<S2C>((resolve, reject) => {
        const hit = seen.find((m) => m.t === t)
        if (hit !== undefined) {
          seen.splice(seen.indexOf(hit), 1)
          resolve(hit)
          return
        }
        const timer = setTimeout(() => reject(new Error(`timeout waiting for ${t}`)), timeoutMs)
        waiters.push({
          t,
          resolve: (m) => {
            clearTimeout(timer)
            seen.splice(seen.indexOf(m), 1)
            resolve(m)
          },
        })
      }),
  }
}

test('hosted server end to end', { timeout: 30000 }, async () => {
  const server = await HostedServer.start({ serverName: 'Test LAN', timeLimitS: 60, bots: 2, level: 0, track: 0, league: 1 }, pack, { log: () => {} })
  try {
    // Version mismatch is rejected.
    const old = await connect(server.port)
    old.send({ t: 'hello', v: PROTOCOL_VERSION + 1, name: 'Old', clientId: 'old1' })
    const err = await old.next('error')
    assert.equal(err.t === 'error' && err.code, 'version')

    const a = await connect(server.port)
    a.send({ t: 'hello', v: PROTOCOL_VERSION, name: 'Alice', clientId: 'tabA', hostToken: server.hostToken })
    const w = await a.next('welcome')
    assert.ok(w.t === 'welcome')
    assert.equal(w.isHost, true)
    assert.equal(w.server.name, 'Test LAN')
    assert.equal(w.roster.filter((r) => r.isBot).length, 2)
    assert.equal(w.map.trackName.length > 0, true)
    assert.ok(w.pack.b64.length > 1000)

    const b = await connect(server.port)
    b.send({ t: 'hello', v: PROTOCOL_VERSION, name: 'Alice', clientId: 'tabB' })
    const wb = await b.next('welcome')
    assert.ok(wb.t === 'welcome')
    assert.equal(wb.isHost, false)
    const me = wb.roster.find((r) => r.id === wb.playerId)
    assert.equal(me?.name, 'Alice 2', 'duplicate names get a suffix')

    a.send({ t: 'ping', id: 1, clientSentAt: 42 })
    const pong = await a.next('pong')
    assert.ok(pong.t === 'pong' && pong.clientSentAt === 42)

    // Unicode chat broadcasts to all clients and persists in welcome history.
    const chatText = 'Привет! 🏍️ 日本語 مرحبا'
    a.send({ t: 'chat', text: chatText })
    const chatA = await a.next('chat')
    const chatB = await b.next('chat')
    assert.ok(chatA.t === 'chat' && chatA.msg.text === chatText && chatA.msg.name === 'Alice')
    assert.ok(chatB.t === 'chat' && chatB.msg.text === chatText && chatB.msg.id === w.playerId)

    const c = await connect(server.port)
    c.send({ t: 'hello', v: PROTOCOL_VERSION, name: 'Bob', clientId: 'tabC' })
    const wc = await c.next('welcome')
    assert.ok(wc.t === 'welcome' && wc.chat?.length === 1 && wc.chat[0].text === chatText)
    c.ws.close()

    // Bots start riding at startsAt; their ghosts reach both clients.
    const ghosts = await a.next('ghosts', 8000)
    assert.ok(ghosts.t === 'ghosts' && ghosts.g.length > 0 && ghosts.g.every((g) => g.id !== w.playerId))

    // A finish makes Alice the leader by time.
    a.send({ t: 'runStart', runId: 1 })
    a.send({ t: 'finish', runId: 1, timeCs: 1234 })
    let leaderOk = false
    for (let i = 0; i < 10 && !leaderOk; i++) {
      const s = await b.next('standings')
      leaderOk = s.t === 'standings' && s.standings.leader?.kind === 'time' && s.standings.leader.id === w.playerId
    }
    assert.ok(leaderOk, 'standings show Alice leading by time')

    // A scored stunt is tallied, broadcast and announced in chat to everyone.
    a.send({ t: 'runStart', runId: 7 })
    a.send({ t: 'stunt', runId: 7, s: { kind: 'flip', count: 2, airMs: 1900 } })
    const stuntA = await a.next('stunt')
    assert.ok(stuntA.t === 'stunt' && stuntA.stunt.playerId === w.playerId && stuntA.stunt.points === 60)
    const stuntsB = await b.next('stunts')
    assert.ok(stuntsB.t === 'stunts' && stuntsB.stunts.some((r) => r.id === w.playerId && r.points === 60))
    let announced = false
    for (let i = 0; i < 5 && !announced; i++) {
      const m = await b.next('chat')
      announced = m.t === 'chat' && m.msg.text.includes('double flip')
    }
    assert.ok(announced, 'stunt announcement reached the other client')

    // Only the host can stop the server.
    b.send({ t: 'admin', op: 'stop' })
    await new Promise((r) => setTimeout(r, 200))
    assert.equal(server.isStopped(), false)
    a.send({ t: 'admin', op: 'stop' })
    const closed = await b.next('closed')
    assert.ok(closed.t === 'closed' && closed.reason === 'stopped')
    assert.equal(server.isStopped(), true)
    for (const c of [old, a, b]) c.ws.close()
  } finally {
    server.stop('stopped')
  }
})
