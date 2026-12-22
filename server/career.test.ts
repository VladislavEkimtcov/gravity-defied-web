import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { HostedServer } from './GameServer.ts'
import { Match, type MatchEvent } from './Match.ts'
import { RiderSim, type RiderEvent } from './RiderSim.ts'
import { policyFor } from './bots/skill.ts'
import { mulberry32, openLoader, readPack } from './testUtil.ts'
import { MAX_PROGRESS_F16, PROTOCOL_VERSION, clampHostConfig, isRainbowMode, parseC2S, parseS2C, type GhostSnap, type HostConfig, type S2C } from '../src/mp/protocol.ts'
import {
  CAREER_LINK_MAX_UP,
  blendHue,
  careerHues,
  careerPlace,
  careerProgressToLevelX,
  careerRgb,
  careerSegmentName,
  careerTrackAt,
  luminance,
} from '../src/mp/career.ts'

const NAMES = [['E1', 'E2', 'E3'], ['M1', 'M2'], ['P1']]
const SNAP: GhostSnap = { p: new Array(12).fill(0), w: [0, 0], r: 32768, c: 0 }
const cfg = (over: Partial<HostConfig> = {}): HostConfig => ({ serverName: 'Test', timeLimitS: 60, bots: 0, level: 0, track: 0, league: 1, afterFinish: 'career-runner', ...over })
const at = (seg: number, fraction = 0) => Math.floor((seg + fraction) * 65536)

test('career order wraps, and segments are named after their tracks', () => {
  const counts = [3, 2, 1]
  const order = Array.from({ length: 7 }, (_, i) => careerTrackAt(0, 1, i, counts)).map((t) => NAMES[t.level][t.track])
  assert.deepEqual(order, ['E2', 'E3', 'M1', 'M2', 'P1', 'E1', 'E2'])
  const name = (i: number) => order[i]
  assert.equal(careerSegmentName(0, name), 'E2')
  assert.equal(careerSegmentName(1, name), 'E2 -> E3')
  assert.equal(careerPlace(at(1, 0.255), name), 'E2 -> E3 25%')
})

for (const pack of ['src/assets/levels.mrg', 'src/assets/alt-career.mrg']) {
  test(`career road of ${pack}: tracks intact, flags in order, gentle in between`, () => {
    const loader = openLoader(pack)
    const road = loader.loadCareerRoad(1, 4, 7)
    const level = loader.gameLevel!
    assert.equal(road.tracks[0].name, loader.levelNames[1][4])
    assert.ok(road.tracks.length > 30, 'more than one lap of the career')
    assert.equal(road.gates.length, road.tracks.length * 2 - 1)
    for (let k = 1; k < road.flagX.length; k++) assert.ok(road.flagX[k] > road.flagX[k - 1], `flag ${k}`)
    for (const [k, g] of road.gates.entries()) {
      assert.ok(g.spawnX + 229376 < g.startX, `respawn ${k} has the front wheel before its flag`)
      assert.ok(g.startX - g.spawnX < 120 << 14, `respawn ${k} is right before its flag`)
    }
    // Between flags the ground is each track's own.
    const single = openLoader(pack)
    for (const i of [0, 1, 17, 29]) {
      const t = road.tracks[i]
      single.loadLevel(t.level, t.track)
      const own = single.gameLevel!
      const from = road.flagPoints[i * 2]
      const n = own.finishFlagPoint - own.startFlagPoint
      assert.equal(road.flagPoints[i * 2 + 1] - from, n)
      for (let j = 1; j <= n; j++) {
        for (const axis of [0, 1]) {
          assert.equal(level.pointPositions[from + j][axis] - level.pointPositions[from][axis], own.pointPositions[own.startFlagPoint + j][axis] - own.pointPositions[own.startFlagPoint][axis])
        }
      }
    }
    for (let k = 1; k < road.flagPoints.length - 1; k += 2) {
      for (let p = road.flagPoints[k]; p < road.flagPoints[k + 1]; p++) {
        const [a, b] = [level.pointPositions[p], level.pointPositions[p + 1]]
        assert.ok((b[1] - a[1]) / (b[0] - a[0]) <= CAREER_LINK_MAX_UP + 1e-6)
      }
    }
    // Progress: whole numbers of 65536 at the flags, and back again.
    assert.equal(level.getProgressF16(road.flagX[5]), at(5))
    const x = Math.round((road.flagX[8] + road.flagX[9]) / 2)
    assert.ok(Math.abs(careerProgressToLevelX(road, level.getProgressF16(x)) - x) < 8192)
    // Loading a plain track afterwards leaves nothing behind.
    loader.loadLevel(0, 0)
    assert.equal(loader.gameLevel!.career, null)
  })
}

test('track colors: random but shared, apart from their neighbours, readable on both backgrounds', () => {
  const hues = careerHues(200, 12345)
  assert.deepEqual(hues, careerHues(200, 12345))
  assert.notDeepEqual(hues, careerHues(200, 12346))
  for (let i = 1; i < hues.length; i++) assert.ok(Math.abs(((hues[i] - hues[i - 1] + 540) % 360) - 180) >= 59)
  for (let h = 0; h < 360; h++) {
    for (const far of [false, true]) {
      assert.ok(1.05 / (luminance(careerRgb(h, false, far)) + 0.05) >= 2.5, `hue ${h} on white`)
      assert.ok((luminance(careerRgb(h, true, far)) + 0.05) / 0.058 >= 4, `hue ${h} on dark`)
    }
  }
  assert.equal(blendHue(350, 30, 0.5), 10)
  assert.equal(blendHue(30, 350, 1), 350)
})

test('match: fastest rider per segment, no going back, one top explorer', () => {
  const m = new Match(cfg(), NAMES, 0)
  m.takeEvents()
  const s = m.getMap().startsAt
  const a = m.addHuman({ clientId: 'ca', name: 'A', hue: 0 })
  const b = m.addHuman({ clientId: 'cb', name: 'B', hue: 90 })
  assert.equal(m.reportSegment(a.id, 1, 0, 1000, s - 1), false, 'not before the start')
  assert.equal(m.reportSegment(a.id, 1, 0, 1000, s + 10), true)
  assert.equal(m.reportSegment(a.id, 1, 0, 900, s + 11), false, 'a segment counts once')
  assert.equal(m.reportSegment(b.id, 1, 0, 800, s + 20), true)
  assert.equal(m.reportSegment(b.id, 1, 1, 300, s + 30), true)
  assert.equal(m.reportSegment(a.id, 0, 1, 200, s + 31), false, 'stale run')
  assert.equal(m.reportSegment(a.id, 2, 1, 400, s + 32), true)
  assert.equal(m.reportFinish(a.id, 3, 100, s + 33), false, 'there are no finishes')
  assert.deepEqual(m.segments().map((x) => [x.seg, x.name, x.timeCs]), [[0, 'B', 800], [1, 'B', 300]])
  m.reportState(a.id, 4, at(2, 0.5), SNAP, s + 40)
  const l = m.leader()
  assert.ok(l?.kind === 'distance' && l.id === a.id)
  assert.equal(m.placeText(l.progressF16), 'E2 50%')
  const ev = m.update(m.getMap().resultsUntil - 1)
  const res = ev.find((e): e is Extract<MatchEvent, { type: 'results' }> => e.type === 'results')
  assert.equal(res?.winner?.id, a.id)
  assert.equal(res?.segments?.length, 2)
  // Beating someone's time on a track is news; the first time on it is not.
  assert.deepEqual(ev.filter((e) => e.type === 'record').map((e) => e.type === 'record' && e.text), ['B set a new E1 record: 0:08.00!'])
})

test('match: the next map starts on the furthest track the leader got to', () => {
  const next = (progress: number, from: Partial<HostConfig> = {}) => {
    const m = new Match(cfg(from), NAMES, 0)
    const p = m.addHuman({ clientId: 'c', name: 'A', hue: 0 })
    if (progress > 0) m.reportState(p.id, 0, progress, SNAP, m.getMap().startsAt + 1)
    m.update(m.getMap().resultsUntil)
    assert.equal(p.careerSeg, 0)
    assert.deepEqual(m.segments(), [])
    return m.getMap().trackName
  }
  assert.equal(next(0), 'E1', 'nobody rode: same track again')
  assert.equal(next(at(0, 0.9)), 'E1')
  assert.equal(next(at(5, 0.5)), 'E3', 'on the way to M1, which nobody reached')
  assert.equal(next(at(6)), 'M1')
  assert.equal(next(at(4, 0.1), { level: 1, track: 1 }), 'E1', 'wraps after Pro')
})

test('protocol: career messages survive the wire', () => {
  const j = JSON.stringify
  assert.equal(clampHostConfig({ afterFinish: 'career-runner' }, [1, 1, 1]).afterFinish, 'career-runner')
  assert.equal(isRainbowMode('career-runner'), false)
  assert.deepEqual(parseC2S(j({ t: 'segment', runId: 3, seg: 7, timeCs: 1234 })), { t: 'segment', runId: 3, seg: 7, timeCs: 1234 })
  assert.equal(parseC2S(j({ t: 'segment', runId: 3, seg: -1, timeCs: 1234 })), null)
  assert.equal(parseC2S(j({ t: 'segment', runId: 3, seg: 1e6, timeCs: 1234 })), null)
  const best = [{ seg: 0, id: 'p1', name: 'A', timeCs: 5 }]
  assert.deepEqual(parseS2C(j({ t: 'segments', mapSeq: 2, best })), { t: 'segments', mapSeq: 2, best })
  assert.equal(parseS2C(j({ t: 'segments', mapSeq: 2, best: [{ seg: 0, id: 'p1' }] })), null)
  const results = parseS2C(j({ t: 'results', mapSeq: 2, winner: { kind: 'distance', id: 'p1', name: 'A', progressF16: at(150) }, rows: [], nextAt: 1, stuntWinner: null, segments: best }))
  assert.ok(results?.t === 'results' && results.segments?.length === 1)
  assert.ok(MAX_PROGRESS_F16 > at(300))
})

test('a rider goes from checkpoint to checkpoint and respawns at the last one', () => {
  const loader = openLoader()
  const road = loader.loadCareerRoad(0, 0)
  const sim = new RiderSim(loader)
  sim.physics.setMode(1)
  sim.setCareer(road.gates)
  sim.physics.setMotoLeague(1)
  const policy = policyFor(0.64, null, mulberry32(3))
  const events: RiderEvent[] = []
  let now = 1000
  sim.spawn(now, policy, events)
  assert.ok(sim.physics.getSimPart(1).xF16 < road.gates[0].startX)
  for (let i = 0; i < 6000 && sim.seg < 3; i++) events.push(...sim.tick((now += 30), policy))
  const done = events.filter((e) => e.type === 'segment')
  assert.deepEqual(done.map((e) => e.type === 'segment' && e.seg), [0, 1, 2])
  assert.ok(done.every((e) => e.type === 'segment' && e.timeCs > 200 && e.timeCs < 10000), JSON.stringify(done))
  assert.ok(sim.physics.getSimPart(1).xF16 > road.gates[2].startX, 'rides on without a stop')
  // The clock runs from the flag, not from the start of the run.
  assert.ok(sim.runMs < 100)
  sim.spawn(now, policy, events)
  const x = sim.physics.getSimPart(1).xF16
  assert.ok(x < road.gates[3].startX && x > road.gates[3].startX - (100 << 14))
  assert.equal(sim.isBehindCheckpoint(), false)
})

test('career server: segments reach everyone, and a returning rider resumes', { timeout: 20000 }, async () => {
  const server = await HostedServer.start(cfg({ bots: 1 }), new Uint8Array(readPack()), { log: () => {} })
  const sockets: WebSocket[] = []
  const join = async (clientId: string) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/`)
    sockets.push(ws)
    const seen: S2C[] = []
    ws.on('message', (d) => {
      const m = parseS2C(d.toString())
      assert.ok(m, `invalid frame ${d.toString().slice(0, 100)}`)
      seen.push(m)
    })
    await new Promise((r) => ws.once('open', r))
    ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: clientId, clientId }))
    const until = async <T extends S2C['t']>(t: T, ok: (m: Extract<S2C, { t: T }>) => boolean = () => true) => {
      for (let i = 0; i < 800; i++) {
        const hit = seen.find((m): m is Extract<S2C, { t: T }> => m.t === t && ok(m as Extract<S2C, { t: T }>))
        if (hit !== undefined) return hit
        await new Promise((r) => setTimeout(r, 10))
      }
      throw new Error(`no ${t}`)
    }
    return { ws, until }
  }
  try {
    const a = await join('Ann')
    const w = await a.until('welcome')
    assert.equal(w.server.afterFinish, 'career-runner')
    assert.equal(w.careerSeg, 0)
    const b = await join('Bob')
    await b.until('welcome')
    await a.until('ghosts') // the bot rides, so the race is on
    a.ws.send(JSON.stringify({ t: 'segment', runId: 1, seg: 0, timeCs: 1 }))
    const got = await b.until('segments', (m) => m.best.some((s) => s.name === 'Ann'))
    assert.equal(got.best[0].timeCs, 1)
    a.ws.close()
    await b.until('roster', (m) => m.roster.some((r) => r.name === 'Ann' && !r.connected))
    const again = await (await join('Ann')).until('welcome')
    assert.equal(again.careerSeg, 1)
    assert.equal(again.segments?.[0].name, 'Ann')
  } finally {
    server.stop('stopped')
    for (const ws of sockets) ws.close()
  }
})
