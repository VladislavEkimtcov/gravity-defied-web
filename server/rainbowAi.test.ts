import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { PROTOCOL_VERSION, clampHostConfig, parseS2C, type MapInfo, type S2C } from '../src/mp/protocol.ts'
import { rainbowLevelDeltas, rainbowSeedDeltas, type RainbowDelta } from '../src/mp/rainbowAi.ts'
import { HostedServer, loaderFromPack } from './GameServer.ts'
import {
  RAINBOW_AI_BRIDGE,
  RAINBOW_AI_CHUNK_SEGS,
  RAINBOW_AI_LANDING,
  RAINBOW_AI_MARGIN,
  RAINBOW_AI_SERVE_SEED,
  RainbowAi,
  pickChunk,
  targetDifficulty,
  trackStyle,
} from './RainbowAi.ts'
import { judgePiece, type Judgement } from './bots/RoadJudge.ts'
import type { JudgeRequest } from './bots/RoadJudgePool.ts'
import type { TrackBuilderClient, TrackGenRequest } from './bots/TrackBuilderClient.ts'
import { openLoader, repoRoot } from './testUtil.ts'

const pack = new Uint8Array(fs.readFileSync(path.join(repoRoot, 'src/assets/levels.mrg')))
const j = (o: unknown) => JSON.stringify(o)

test('rainbowChunk frames are validated', () => {
  const ok = parseS2C(j({ t: 'rainbowChunk', mapSeq: 2, from: 64, deltas: [[1, -128], [127, 127], [16, 0]], d: [0, 55, 100] }))
  assert.deepEqual(ok, { t: 'rainbowChunk', mapSeq: 2, from: 64, deltas: [[1, -128], [127, 127], [16, 0]], d: [0, 55, 100] })
  for (const deltas of [[], [[0, 0]], [[128, 0]], [[5, -129]], [[5, 128]], [[1.5, 0]], [[5]], [[5, 0, 1]], 'x']) {
    assert.equal(parseS2C(j({ t: 'rainbowChunk', mapSeq: 2, from: 0, deltas, d: [0] })), null, j(deltas))
  }
  // One difficulty (an int 0..100) per segment.
  for (const d of [undefined, [], [0, 0], [101], [-1], [0.5], ['x']]) {
    assert.equal(parseS2C(j({ t: 'rainbowChunk', mapSeq: 2, from: 0, deltas: [[1, 0]], d })), null, j(d))
  }
  assert.equal(parseS2C(j({ t: 'rainbowChunk', mapSeq: -1, from: 0, deltas: [[1, 0]], d: [0] })), null)
  assert.equal(parseS2C(j({ t: 'rainbowChunk', mapSeq: 0, from: -1, deltas: [[1, 0]], d: [0] })), null)
})

test('host config keeps the AI builder', () => {
  assert.equal(clampHostConfig({ afterFinish: 'rainbow-ai' }, [5, 5, 5]).afterFinish, 'rainbow-ai')
  assert.equal(clampHostConfig({ afterFinish: 'rainbow-next' }, [5, 5, 5]).afterFinish, 'rainbow-next')
  assert.equal(clampHostConfig({ afterFinish: 'rainbow-xyz' }, [5, 5, 5]).afterFinish, undefined)
})

test('AI segments append in file units with their difficulty, and seed the next chunk', () => {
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

  assert.ok(loader.appendRainbowDeltas([[10, 5], [20, -3]], [30, 30]))
  assert.equal(level.pointsCount, n + 2)
  assert.equal(level.rainbowStartIndex, n - 1)
  assert.deepEqual(level.pointPositions[n + 1].slice(0, 2), [lx + (30 << 13), ly + (2 << 13)])
  assert.deepEqual(rainbowSeedDeltas(level).slice(-2), [[10, 5], [20, -3]])
  // A second chunk keeps the seam where the road started; difficulty is per segment from the seam.
  assert.ok(loader.appendRainbowDeltas([[1, -128]], [90]))
  assert.equal(level.rainbowStartIndex, n - 1)
  assert.deepEqual(level.rainbowDifficulty, [30, 30, 90])
  // Reloading the track forgets the road.
  loader.loadLevel(0, 0)
  assert.deepEqual(loader.gameLevel!.rainbowDifficulty, [])

  const style = trackStyle(rainbowLevelDeltas(level))
  assert.ok(style.meanDx >= 1 && style.meanDx <= 127)
  assert.ok(style.roughness >= 0)
})

test('target difficulty follows the level and varies along the road', () => {
  const mean = (lv: number) => Array.from({ length: 50 }, (_, i) => targetDifficulty(lv, i)).reduce((a, b) => a + b) / 50
  assert.ok(mean(0) < mean(1) && mean(1) < mean(2))
  const easy = Array.from({ length: 20 }, (_, i) => targetDifficulty(0, i))
  assert.ok(Math.max(...easy) - Math.min(...easy) > 0.2)
  for (let i = 0; i < 100; i++) for (let lv = 0; lv < 3; lv++) assert.ok(targetDifficulty(lv, i) >= 0 && targetDifficulty(lv, i) <= 0.8)
})

test('the bot panel passes flat road and the bridge, and rejects a comb of tall spikes', () => {
  const bridge = judgePiece(RAINBOW_AI_BRIDGE, { secs: 15 })
  assert.equal(bridge.passable, true)
  assert.ok(bridge.difficulty < 0.2)

  const flat: RainbowDelta[] = Array.from({ length: 24 }, () => [15, 0])
  const easy = judgePiece(flat, { secs: 15 })
  assert.equal(easy.passable, true)
  assert.equal(easy.difficulty, 0)
  assert.ok(easy.rides.every((r) => r.done))

  const comb: RainbowDelta[] = []
  for (let i = 0; i < 8; i++) comb.push([1, 127], [1, -128], [10, 0])
  const spikes = judgePiece(comb, { secs: 15 })
  assert.equal(spikes.passable, false)
  assert.ok(spikes.difficulty > 0.9)
})

/** A stand-in for the native worker: deterministic chunks, every request recorded. */
function fakeBuilder(requests: TrackGenRequest[], takesDifficulty = false): TrackBuilderClient {
  return {
    backend: 'fake',
    takesDifficulty,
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

/** A stand-in panel: the verdict comes from the piece's first segment, so tests can steer it. */
function fakeJudge(verdict: (piece: RainbowDelta[]) => { passable: boolean; difficulty: number }, calls: JudgeRequest[] = []) {
  return async (req: JudgeRequest): Promise<Judgement> => {
    calls.push(req)
    return { ...verdict(req.piece), rides: [] }
  }
}

const mapInfo = (mapSeq = 1, level = 1): MapInfo => ({ mapSeq, level, track: 0, trackName: 't', league: 1, startsAt: 0, endsAt: 1e12, resultsUntil: 0 })

async function growOne(ai: RainbowAi, before: number): Promise<void> {
  ai.tick(0)
  for (let i = 0; i < 200 && ai.segments() === before; i++) await new Promise((r) => setTimeout(r, 5))
}

test('the server never serves a chunk the strongest bot cannot pass, and bridges when none pass', async () => {
  const loader = openLoader()
  loader.loadLevel(0, 0)
  const sent: S2C[] = []
  const calls: JudgeRequest[] = []
  const ai = new RainbowAi({
    loader,
    client: Promise.resolve(fakeBuilder([])),
    judge: fakeJudge(() => ({ passable: false, difficulty: 1 }), calls),
    broadcast: (m) => sent.push(m),
    log: () => {},
  })
  await new Promise((r) => setTimeout(r, 0))
  ai.onMap(mapInfo())
  await growOne(ai, 0)
  const m = sent[0]
  assert.ok(m?.t === 'rainbowChunk')
  // Every round's candidates were judged, none passed: the gentle bridge goes in instead, as easy.
  assert.equal(calls.length, 8)
  assert.deepEqual(m.deltas, RAINBOW_AI_BRIDGE)
  assert.ok(m.d.every((d) => d === 0))
  // The bots rode in from the road's own tail.
  assert.equal(calls[0].lead.length, RAINBOW_AI_SERVE_SEED)
  assert.equal(calls[0].league, 1)
})

test('when the road before the piece is what stops the bots, the Markov road bridges after one round', async () => {
  for (const [quitIfLeadBlocks, judged] of [[true, 2], [false, 8]] as const) {
    let calls = 0
    const blocked = { skill: 1, done: false, reach: 0, attempts: 3, entered: false, falls: [], stall: null, ms: 15000, feel: { ms: 0, airMs: 0, flips: 0, speedSwing: 0 } }
    const pick = await pickChunk({
      gen: async () => [[10, 0]],
      judge: async () => {
        calls++
        // A weaker rider getting there doesn't count.
        return { passable: false, difficulty: 1, rides: [{ ...blocked, skill: 0.1, entered: true }, blocked] }
      },
      lead: [],
      league: 1,
      target: 0.4,
      quitIfLeadBlocks,
    })
    assert.equal(pick?.bridge, true)
    assert.equal(calls, judged)
  }
})

test('the server takes the passable candidate nearest its target difficulty', async () => {
  const loader = openLoader()
  loader.loadLevel(0, 0)
  const sent: S2C[] = []
  const requests: TrackGenRequest[] = []
  // Passable with difficulty from the piece's first dx (8..24 -> 0.08..0.24), impassable when dx is odd.
  const ai = new RainbowAi({
    loader,
    client: Promise.resolve(fakeBuilder(requests)),
    judge: fakeJudge((p) => ({ passable: p[0][0] % 2 === 0, difficulty: p[0][0] / 100 })),
    broadcast: (m) => sent.push(m),
    log: () => {},
  })
  await new Promise((r) => setTimeout(r, 0))
  ai.onMap(mapInfo(1, 1))
  await growOne(ai, 0)
  const m = sent[0]
  assert.ok(m?.t === 'rainbowChunk')
  assert.equal(m.deltas.length, RAINBOW_AI_CHUNK_SEGS)
  assert.equal(m.deltas[0][0] % 2, 0, 'an impassable candidate was served')
  assert.ok(m.d.every((d) => d === m.deltas[0][0]))
  // Seeded with the road's tail, not the whole context.
  assert.equal(requests[0].seedDeltas.length, RAINBOW_AI_SERVE_SEED)
})

test('with difficulty-trained weights the server asks for its target and shows it', async () => {
  const loader = openLoader()
  loader.loadLevel(0, 0)
  const sent: S2C[] = []
  const requests: TrackGenRequest[] = []
  const ai = new RainbowAi({
    loader,
    client: Promise.resolve(fakeBuilder(requests, true)),
    // The panel agrees with whatever was asked for, give or take 0.05.
    judge: async () => ({ passable: true, difficulty: (requests.at(-1)?.difficulty ?? 0) + 0.05, rides: [] }),
    broadcast: (m) => sent.push(m),
    log: () => {},
  })
  await new Promise((r) => setTimeout(r, 0))
  ai.onMap(mapInfo(1, 2))
  await growOne(ai, 0)
  const m = sent[0]
  assert.ok(m?.t === 'rainbowChunk')
  const target = targetDifficulty(2, 0)
  assert.equal(requests[0].difficulty, target)
  assert.ok(m.d.every((d) => d === Math.round(target * 100)))
})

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

test('the Markov-style builder grows the road from the shipped bank, with no model', { timeout: 30000 }, async () => {
  const log: string[] = []
  const server = await HostedServer.start(
    { serverName: 'Markov', timeLimitS: 60, bots: 0, level: 0, track: 0, league: 1, afterFinish: 'rainbow-markov' },
    pack,
    { log: (l) => log.push(l), roadJudge: fakeJudge(() => ({ passable: true, difficulty: 0.25 })) },
  )
  try {
    const a = await connect(server.port)
    a.ws.send(j({ t: 'hello', v: PROTOCOL_VERSION, name: 'Alice', clientId: 'tabA' }))
    const w = await a.next('welcome')
    assert.ok(w.t === 'welcome')
    assert.equal(w.server.afterFinish, 'rainbow-markov')
    const m = await a.next('rainbowChunk')
    assert.ok(m.t === 'rainbowChunk')
    assert.equal(m.from, 0)
    assert.ok(m.deltas.length > 0 && m.deltas.length <= RAINBOW_AI_CHUNK_SEGS)
    assert.ok(log.some((l) => l.includes('rainbow-markov: track builder ready (cpu')), log.join('\n'))
    a.ws.close()
  } finally {
    server.stop('stopped')
  }
})

test('server grows the AI road ahead of the leader and replays it to late joiners', { timeout: 30000 }, async () => {
  const requests: TrackGenRequest[] = []
  const server = await HostedServer.start(
    { serverName: 'Rainbow AI', timeLimitS: 60, bots: 0, level: 0, track: 0, league: 1, afterFinish: 'rainbow-ai' },
    pack,
    { log: () => {}, trackBuilder: async () => fakeBuilder(requests), roadJudge: fakeJudge(() => ({ passable: true, difficulty: 0.25 })) },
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
    const chunks: { deltas: RainbowDelta[]; d: number[] }[] = []
    const roadX = () => endX / 8192 + chunks.flatMap((c) => c.deltas).reduce((s, d) => s + d[0], 0)
    const take = async () => {
      const m = await a.next('rainbowChunk')
      assert.ok(m.t === 'rainbowChunk')
      assert.equal(m.mapSeq, w.map.mapSeq)
      assert.equal(m.from, chunks.flatMap((c) => c.deltas).length)
      // The fifth of every five pieces is the breather, which comes with the landing strip.
      const strip = chunks.length % 5 === 4 ? RAINBOW_AI_LANDING : []
      assert.equal(m.deltas.length, strip.length + RAINBOW_AI_CHUNK_SEGS)
      assert.deepEqual(m.deltas.slice(0, strip.length), strip)
      assert.ok(m.d.every((d) => d === 25))
      chunks.push({ deltas: m.deltas, d: m.d })
    }
    const settle = async () => {
      let n = -1
      while (n !== a.seen.length + chunks.length) {
        n = a.seen.length + chunks.length
        await new Promise((r) => setTimeout(r, 250))
      }
      while (a.seen.some((m) => m.t === 'rainbowChunk')) await take()
    }

    // Built-in tracks are short: the road grows a margin past x = 0 before anyone rides.
    await settle()
    assert.ok(chunks.length > 0)
    assert.ok(roadX() >= RAINBOW_AI_MARGIN)
    // Requests are conditioned on the map's level and anchored at the seam.
    assert.equal(requests[0].level, w.map.level)
    assert.equal(requests[0].anchorY, ref.gameLevel!.pointPositions[before - 1][1] / 8192)
    assert.equal(requests[0].targetY, requests[0].anchorY)

    // Alice rides out onto the road: it keeps a margin ahead of her.
    await new Promise((r) => setTimeout(r, Math.max(0, w.map.startsAt - Date.now()) + 50))
    const at = (fileX: number) => ({ p: [0, 0, (fileX * 8192) << 1, 0, (fileX * 8192) << 1, 0, 0, 0, 0, 0, 0, 0], w: [0, 0], r: 0, c: 0 })
    const riderX = Math.floor(roadX()) - 10
    const had = chunks.length
    a.ws.send(j({ t: 'runStart', runId: 1 }))
    a.ws.send(j({ t: 'state', runId: 1, runCs: 100, progressF16: 65536, s: at(riderX) }))
    await take()
    await settle()
    assert.ok(chunks.length > had)
    assert.ok(roadX() - riderX >= RAINBOW_AI_MARGIN)

    // A late joiner gets the whole road in one replay, difficulty included, with the same geometry.
    const b = await connect(server.port)
    b.ws.send(j({ t: 'hello', v: PROTOCOL_VERSION, name: 'Bob', clientId: 'tabB' }))
    await b.next('welcome')
    const replay = await b.next('rainbowChunk')
    assert.ok(replay.t === 'rainbowChunk')
    assert.equal(replay.from, 0)
    const live = chunks.flatMap((c) => c.deltas)
    assert.deepEqual(replay.deltas.slice(0, live.length), live)
    assert.deepEqual(replay.d.slice(0, live.length), chunks.flatMap((c) => c.d))

    const viaChunks = loaderFromPack(pack)
    viaChunks.loadLevel(w.map.level, w.map.track)
    for (const c of chunks) viaChunks.appendRainbowDeltas(c.deltas, c.d)
    const viaReplay = loaderFromPack(pack)
    viaReplay.loadLevel(w.map.level, w.map.track)
    viaReplay.appendRainbowDeltas(replay.deltas.slice(0, live.length), replay.d.slice(0, live.length))
    const pts = (l: typeof viaChunks) => l.gameLevel!.pointPositions.slice(0, l.gameLevel!.pointsCount).map((p) => `${p[0]},${p[1]}`)
    assert.deepEqual(pts(viaReplay), pts(viaChunks))
    assert.deepEqual(viaReplay.gameLevel!.rainbowDifficulty, viaChunks.gameLevel!.rainbowDifficulty)
    assert.equal(viaChunks.gameLevel!.rainbowStartIndex, before - 1)
    a.ws.close()
    b.ws.close()
  } finally {
    server.stop('stopped')
  }
})
