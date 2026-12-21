import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { PROTOCOL_VERSION, clampHostConfig, parseS2C, type S2C } from '../src/mp/protocol.ts'
import { rainbowLevelDeltas, rainbowSeedDeltas, type RainbowDelta } from '../src/mp/rainbowAi.ts'
import { HostedServer, loaderFromPack } from './GameServer.ts'
import { RAINBOW_AI_CHUNK_SEGS, RAINBOW_AI_MARGIN, trackStyle } from './RainbowAi.ts'
import type { TrackBuilderClient, TrackGenRequest } from './bots/TrackBuilderClient.ts'
import { openLoader, repoRoot } from './testUtil.ts'

const pack = new Uint8Array(fs.readFileSync(path.join(repoRoot, 'src/assets/levels.mrg')))
const j = (o: unknown) => JSON.stringify(o)

test('rainbowChunk frames are validated', () => {
  const ok = parseS2C(j({ t: 'rainbowChunk', mapSeq: 2, from: 64, deltas: [[1, -128], [127, 127], [16, 0]] }))
  assert.deepEqual(ok, { t: 'rainbowChunk', mapSeq: 2, from: 64, deltas: [[1, -128], [127, 127], [16, 0]] })
  for (const deltas of [[], [[0, 0]], [[128, 0]], [[5, -129]], [[5, 128]], [[1.5, 0]], [[5]], [[5, 0, 1]], 'x']) {
    assert.equal(parseS2C(j({ t: 'rainbowChunk', mapSeq: 2, from: 0, deltas })), null, j(deltas))
  }
  assert.equal(parseS2C(j({ t: 'rainbowChunk', mapSeq: -1, from: 0, deltas: [[1, 0]] })), null)
  assert.equal(parseS2C(j({ t: 'rainbowChunk', mapSeq: 0, from: -1, deltas: [[1, 0]] })), null)
})

test('host config keeps the AI builder', () => {
  assert.equal(clampHostConfig({ afterFinish: 'rainbow-ai' }, [5, 5, 5]).afterFinish, 'rainbow-ai')
  assert.equal(clampHostConfig({ afterFinish: 'rainbow-next' }, [5, 5, 5]).afterFinish, 'rainbow-next')
  assert.equal(clampHostConfig({ afterFinish: 'rainbow-xyz' }, [5, 5, 5]).afterFinish, undefined)
})

test('AI segments append in file units and seed the next chunk', () => {
  const loader = openLoader()
  loader.loadLevel(0, 0)
  const level = loader.gameLevel!
  const n = level.pointsCount
  const [lx, ly] = level.pointPositions[n - 1]
  const seed = rainbowSeedDeltas(level)
  assert.ok(seed.length > 0 && seed.length <= 63)
  // The seed is the track's own tail.
  let x = lx
  for (let i = seed.length - 1; i >= 0; i--) x -= seed[i][0] << 13
  assert.equal(x, level.pointPositions[n - 1 - seed.length][0])

  assert.ok(loader.appendRainbowDeltas([[10, 5], [20, -3]]))
  assert.equal(level.pointsCount, n + 2)
  assert.equal(level.rainbowStartIndex, n - 1)
  assert.deepEqual(level.pointPositions[n + 1].slice(0, 2), [lx + (30 << 13), ly + (2 << 13)])
  assert.deepEqual(rainbowSeedDeltas(level).slice(-2), [[10, 5], [20, -3]])
  // A second chunk keeps the seam where the road started.
  assert.ok(loader.appendRainbowDeltas([[1, -128]]))
  assert.equal(level.rainbowStartIndex, n - 1)

  const style = trackStyle(rainbowLevelDeltas(level))
  assert.ok(style.meanDx >= 1 && style.meanDx <= 127)
  assert.ok(style.roughness >= 0)
})

/** A stand-in for the native worker: deterministic chunks, every request recorded. */
function fakeBuilder(requests: TrackGenRequest[]): TrackBuilderClient {
  return {
    backend: 'fake',
    isDead: () => false,
    gen: async (req: TrackGenRequest) => {
      requests.push(req)
      const deltas: RainbowDelta[] = []
      for (let i = 0; i < req.count; i++) deltas.push([8 + ((req.seed + i) % 17), ((req.seed >>> 3) + i * 7) % 41 - 20])
      return { deltas, ms: 1, backend: 'fake' }
    },
    close: () => {},
  } as unknown as TrackBuilderClient
}

type Client = { ws: WebSocket; seen: S2C[]; next(t: S2C['t'], ms?: number): Promise<S2C> }

async function connect(port: number): Promise<Client> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/`)
  const seen: S2C[] = []
  ws.on('message', (d) => {
    const m = parseS2C(d.toString())
    assert.ok(m, `invalid frame ${d.toString().slice(0, 100)}`)
    seen.push(m)
  })
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve())
    ws.once('error', reject)
  })
  const next = async (t: S2C['t'], ms = 8000): Promise<S2C> => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const i = seen.findIndex((m) => m.t === t)
      if (i !== -1) return seen.splice(i, 1)[0]
      await new Promise((r) => setTimeout(r, 10))
    }
    throw new Error(`timeout waiting for ${t}`)
  }
  return { ws, seen, next }
}

test('server grows the AI road ahead of the leader and replays it to late joiners', { timeout: 30000 }, async () => {
  const requests: TrackGenRequest[] = []
  const server = await HostedServer.start(
    { serverName: 'Rainbow AI', timeLimitS: 60, bots: 0, level: 0, track: 0, league: 1, afterFinish: 'rainbow-ai' },
    pack,
    { log: () => {}, trackBuilder: async () => fakeBuilder(requests) },
  )
  try {
    const a = await connect(server.port)
    a.ws.send(j({ t: 'hello', v: PROTOCOL_VERSION, name: 'Alice', clientId: 'tabA' }))
    const w = await a.next('welcome')
    assert.ok(w.t === 'welcome')
    assert.equal(w.server.afterFinish, 'rainbow-ai')

    const ref = loaderFromPack(pack)
    ref.loadLevel(w.map.level, w.map.track)
    const before = ref.gameLevel!.pointsCount
    const endX = ref.gameLevel!.pointPositions[before - 1][0]
    const chunks: RainbowDelta[][] = []
    const roadX = () => endX / 8192 + chunks.flat().reduce((s, d) => s + d[0], 0)
    const take = async () => {
      const m = await a.next('rainbowChunk')
      assert.ok(m.t === 'rainbowChunk')
      assert.equal(m.mapSeq, w.map.mapSeq)
      assert.equal(m.from, chunks.flat().length)
      assert.equal(m.deltas.length, RAINBOW_AI_CHUNK_SEGS)
      chunks.push(m.deltas)
    }
    const settle = async () => {
      let n = -1
      while (n !== requests.length) {
        n = requests.length
        await new Promise((r) => setTimeout(r, 250))
      }
      while (chunks.length < requests.length) await take()
    }

    // Built-in tracks are short: the road grows a margin past x = 0 before anyone rides.
    await settle()
    assert.ok(chunks.length > 0)
    assert.ok(roadX() >= RAINBOW_AI_MARGIN)
    assert.ok(roadX() - chunks[chunks.length - 1].reduce((s, d) => s + d[0], 0) < RAINBOW_AI_MARGIN)
    // Requests are seeded with the road's own tail, conditioned on the map's level, starting at the seam.
    assert.equal(requests[0].level, w.map.level)
    assert.ok(requests[0].seedDeltas.length > 0)
    assert.equal(requests[0].anchorY, ref.gameLevel!.pointPositions[before - 1][1] / 8192)
    assert.equal(requests[0].targetY, requests[0].anchorY)

    // Alice rides out onto the road: it keeps a margin ahead of her.
    await new Promise((r) => setTimeout(r, Math.max(0, w.map.startsAt - Date.now()) + 50))
    const at = (fileX: number) => ({ p: [0, 0, (fileX * 8192) << 1, 0, (fileX * 8192) << 1, 0, 0, 0, 0, 0, 0, 0], w: [0, 0], r: 0, c: 0 })
    const riderX = Math.floor(roadX()) - 10
    a.ws.send(j({ t: 'runStart', runId: 1 }))
    a.ws.send(j({ t: 'state', runId: 1, runCs: 100, progressF16: 65536, s: at(riderX) }))
    const had = chunks.length
    await take()
    await settle()
    assert.ok(chunks.length > had)
    assert.ok(roadX() - riderX >= RAINBOW_AI_MARGIN)
    // Each chunk is seeded with the road's tail, which by now is the previous chunk.
    assert.deepEqual(requests[1].seedDeltas, chunks[0].slice(1))

    // A late joiner gets the whole road in one replay, and ends up with the same geometry.
    const b = await connect(server.port)
    b.ws.send(j({ t: 'hello', v: PROTOCOL_VERSION, name: 'Bob', clientId: 'tabB' }))
    await b.next('welcome')
    const replay = await b.next('rainbowChunk')
    assert.ok(replay.t === 'rainbowChunk')
    assert.equal(replay.from, 0)
    const live = chunks.flat()
    assert.deepEqual(replay.deltas.slice(0, live.length), live)

    const viaChunks = loaderFromPack(pack)
    viaChunks.loadLevel(w.map.level, w.map.track)
    for (const c of chunks) viaChunks.appendRainbowDeltas(c)
    const viaReplay = loaderFromPack(pack)
    viaReplay.loadLevel(w.map.level, w.map.track)
    viaReplay.appendRainbowDeltas(replay.deltas.slice(0, live.length))
    const pts = (l: typeof viaChunks) => l.gameLevel!.pointPositions.slice(0, l.gameLevel!.pointsCount).map((p) => `${p[0]},${p[1]}`)
    assert.deepEqual(pts(viaReplay), pts(viaChunks))
    assert.equal(viaChunks.gameLevel!.rainbowStartIndex, before - 1)
    a.ws.close()
    b.ws.close()
  } finally {
    server.stop('stopped')
  }
})
