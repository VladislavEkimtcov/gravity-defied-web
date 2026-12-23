import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { HostedServer } from './GameServer.ts'
import { BATTLE_DROP_MS } from './goals/BattleRoyale.ts'
import { Match, type MatchEvent } from './Match.ts'
import { RiderSim, type RiderEvent } from './RiderSim.ts'
import { policyFor } from './bots/skill.ts'
import { mulberry32, openLoader, readPack } from './testUtil.ts'
import { MAX_PROGRESS_F16, PROTOCOL_VERSION, eliminationOrder, parseC2S, parseS2C, type GhostSnap, type HostConfig, type S2C } from '../src/mp/protocol.ts'
import {
  LINK_MAX_UP,
  blendHue,
  trackHues,
  joinedTracksPlan,
  roadPlace,
  roadProgressToLevelX,
  trackRgb,
  roadTrackAt,
  luminance,
} from '../src/mp/road.ts'

const NAMES = [['E1', 'E2', 'E3'], ['M1', 'M2'], ['P1']]
const SNAP: GhostSnap = { p: new Array(12).fill(0), w: [0, 0], r: 32768, c: 0 }
const cfg = (over: Partial<HostConfig> = {}): HostConfig => ({ serverName: 'Test', timeLimitS: 60, bots: 0, level: 0, track: 0, league: 1, goal: 'battle-royale', road: 'next-tracks', ...over })
const at = (seg: number, fraction = 0) => Math.floor((seg + fraction) * 65536)

test('career order wraps, and segments are named after their tracks', () => {
  const counts = [3, 2, 1]
  const order = Array.from({ length: 7 }, (_, i) => roadTrackAt(0, 1, i, counts)).map((t) => NAMES[t.level][t.track])
  assert.deepEqual(order, ['E2', 'E3', 'M1', 'M2', 'P1', 'E1', 'E2'])
  const plan = joinedTracksPlan({ level: 0, track: 1 }, NAMES)
  assert.equal(plan.segmentName(0), 'E2')
  assert.equal(plan.segmentName(1), 'E2 -> E3')
  assert.equal(roadPlace(plan, at(1, 0.255)), 'E2 -> E3 25%')
  assert.deepEqual([plan.trackOf(1), plan.trackOf(2)?.name, plan.stageOf(3), plan.stageStart(3).name], [null, 'E3', 1, 'M2'])
})

for (const pack of ['src/assets/levels.mrg', 'src/assets/alt-career.mrg']) {
  test(`joined road of ${pack}: tracks intact, flags in order, gentle in between`, () => {
    const loader = openLoader(pack)
    const road = loader.loadJoinedTracks(1, 4, 7)
    const level = loader.gameLevel!
    assert.equal(road.tracks[0].name, loader.levelNames[1][4])
    assert.ok(road.tracks.length > 30, 'more than one lap of the career')
    assert.equal(road.gates.length, road.tracks.length * 2 - 1)
    for (let k = 1; k < road.checkpoints.length; k++) assert.ok(road.checkpoints[k].x > road.checkpoints[k - 1].x, `flag ${k}`)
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
      const from = road.checkpoints[i * 2].point
      const n = own.finishFlagPoint - own.startFlagPoint
      assert.equal(road.checkpoints[i * 2 + 1].point - from, n)
      for (let j = 1; j <= n; j++) {
        for (const axis of [0, 1]) {
          assert.equal(level.pointPositions[from + j][axis] - level.pointPositions[from][axis], own.pointPositions[own.startFlagPoint + j][axis] - own.pointPositions[own.startFlagPoint][axis])
        }
      }
    }
    for (let k = 1; k < road.checkpoints.length - 1; k += 2) {
      for (let p = road.checkpoints[k].point; p < road.checkpoints[k + 1].point; p++) {
        const [a, b] = [level.pointPositions[p], level.pointPositions[p + 1]]
        assert.ok((b[1] - a[1]) / (b[0] - a[0]) <= LINK_MAX_UP + 1e-6)
      }
    }
    // Progress: whole numbers of 65536 at the flags, and back again.
    assert.equal(level.getProgressF16(road.checkpoints[5].x), at(5))
    const x = Math.round((road.checkpoints[8].x + road.checkpoints[9].x) / 2)
    assert.ok(Math.abs(roadProgressToLevelX(road, level.getProgressF16(x)) - x) < 8192)
    // Loading a plain track afterwards leaves nothing behind.
    loader.loadLevel(0, 0)
    assert.equal(loader.gameLevel!.road, null)
  })
}

test('time attack on the next tracks: the raced track is untouched, and the rest is rainbow road', () => {
  const mode = { goal: 'time-attack', road: 'next-tracks' } as const
  for (const pack of ['src/assets/levels.mrg', 'src/assets/alt-career.mrg']) {
    const loader = openLoader(pack)
    const single = openLoader(pack)
    for (const [level, track] of [[0, 0], [1, 4], [2, 9]]) {
      assert.equal(loader.loadRoad(mode, level, track), null, 'no checkpoints')
      single.loadRoad({ goal: 'time-attack', road: 'track' }, level, track)
      const [road, own] = [loader.gameLevel!, single.gameLevel!]
      assert.equal(road.road, null)
      assert.equal(road.startFlagPoint, own.startFlagPoint)
      assert.equal(road.finishFlagPoint, own.finishFlagPoint)
      assert.deepEqual([loader.getStartPosX(), loader.getStartPosY()], [single.getStartPosX(), single.getStartPosY()])
      for (let i = 0; i <= own.finishFlagPoint; i++) assert.deepEqual(road.pointPositions[i], own.pointPositions[i])
      assert.equal(road.rainbowStartIndex, own.pointsCount - 1)
      assert.ok(road.isOpenEnded() && road.pointsCount > own.pointsCount * 5)
      // The same ground as with checkpoints, so nothing past the flag is too steep to ride on to the next track.
      const points = road.pointPositions.slice(0, road.pointsCount).map((p) => [...p])
      loader.loadRoad({ goal: 'furthest', road: 'next-tracks' }, level, track)
      assert.deepEqual(points, loader.gameLevel!.pointPositions.slice(0, loader.gameLevel!.pointsCount))
    }
  }
})

test('track colors: random but shared, apart from their neighbours, readable on both backgrounds', () => {
  const hues = trackHues(200, 12345)
  assert.deepEqual(hues, trackHues(200, 12345))
  assert.notDeepEqual(hues, trackHues(200, 12346))
  for (let i = 1; i < hues.length; i++) assert.ok(Math.abs(((hues[i] - hues[i - 1] + 540) % 360) - 180) >= 59)
  for (let h = 0; h < 360; h++) {
    for (const far of [false, true]) {
      assert.ok(1.05 / (luminance(trackRgb(h, false, far)) + 0.05) >= 2.5, `hue ${h} on white`)
      assert.ok((luminance(trackRgb(h, true, far)) + 0.05) / 0.058 >= 4, `hue ${h} on dark`)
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
    assert.equal(p.seg, 0)
    assert.deepEqual(m.segments(), [])
    return m.getMap().trackName
  }
  assert.equal(next(0), 'E1', 'nobody rode: same track again')
  assert.equal(next(at(0, 0.9)), 'E1')
  assert.equal(next(at(5, 0.5)), 'E3', 'on the way to M1, which nobody reached')
  assert.equal(next(at(6)), 'M1')
  assert.equal(next(at(4, 0.1), { level: 1, track: 1 }), 'E1', 'wraps after Pro')
})

/** A battle with riders A, B, C... at the start, and a clock that moves on with every step. */
function battle(n: number, over: Partial<HostConfig> = {}) {
  const m = new Match(cfg(over), NAMES, 0)
  m.takeEvents()
  let now = m.getMap().startsAt
  const riders = Array.from({ length: n }, (_, i) => m.addHuman({ clientId: `c${i}`, name: 'ABCDEFGH'[i], hue: i }))
  const step = (ms = 30) => m.update((now += ms))
  const ride = (i: number, seg: number, fraction = 0) => {
    m.reportState(riders[i].id, 1, at(seg, fraction), SNAP, now)
    return step()
  }
  const out = () => riders.filter((p) => p.out).map((p) => p.name).join('')
  return { m, riders, step, ride, out, now: () => now }
}

test('battle: each new track the lead reaches knocks out the last, and one left ends the map', () => {
  const { m, step, ride, out, now } = battle(4)
  ride(1, 0, 0.5)
  ride(2, 0, 0.4)
  ride(3, 0, 0.1)
  ride(0, 1, 0.9)
  assert.equal(out(), '', 'the stretch between tracks is no new track')
  const said = ride(0, 2).filter((e) => e.type === 'record')
  assert.equal(out(), 'D')
  assert.deepEqual(said.map((e) => e.type === 'record' && e.text), ['D is out! 3 left standing'])
  ride(1, 2, 0.1)
  ride(0, 3)
  assert.equal(out(), 'D', 'only the first to start a track counts')
  ride(0, 4)
  assert.equal(out(), 'CD')
  assert.equal(m.phase(now()), 'racing')
  const rows = m.standings().rows
  assert.deepEqual(rows.map((r) => [r.name, r.out]), [['A', undefined], ['B', undefined], ['C', true], ['D', true]])
  ride(0, 6)
  assert.equal(m.phase(now()), 'results')
  const res = step(300).find((e): e is Extract<MatchEvent, { type: 'results' }> => e.type === 'results')
  assert.equal(res?.winner?.name, 'A')
  assert.equal(res?.nextAt, m.getMap().resultsUntil)
  assert.ok(m.getMap().resultsUntil - now() < 10000)
  step(10000)
  assert.equal(m.getMap().trackName, 'M1', 'on from where the winner was')
  assert.equal(out(), '')
  assert.equal(m.phase(now()), 'countdown')
})

test('battle: passing the leader is the way out of the afterlife', () => {
  const { m, ride, out } = battle(4)
  ride(1, 0, 0.5)
  ride(2, 0, 0.4)
  ride(0, 2, 0.2)
  assert.equal(out(), 'D')
  ride(3, 2, 0.1)
  assert.equal(out(), 'D', 'ahead of others, but not of the leader')
  ride(3, 2, 0.2)
  assert.equal(out(), 'D', 'level with the leader is not past them')
  ride(3, 2, 0.3)
  assert.equal(out(), '')
  assert.equal(m.leader()?.name, 'D')
  ride(3, 4)
  assert.equal(out(), 'C')
  // Back and first on a new track in one go: somebody else goes.
  ride(2, 6)
  assert.equal(out(), 'B')
  assert.equal(m.leader()?.name, 'C')
})

test("battle: beating the leader's time on a track or a transition is another way back", () => {
  const { m, riders, ride, step, out, now } = battle(4)
  const done = (i: number, seg: number, timeCs: number) => {
    m.reportSegment(riders[i].id, 1, seg, timeCs, now())
    return step().flatMap((e) => (e.type === 'record' && e.name === 'Battle Royale' ? [e.text] : []))
  }
  ride(1, 0, 0.5)
  ride(2, 0, 0.4)
  assert.equal(m.standings().leaderTimes, undefined, 'nobody is out')
  done(0, 0, 1000)
  done(0, 1, 500)
  assert.equal(out(), 'D')
  assert.deepEqual(m.standings().leaderTimes, [{ seg: 0, timeCs: 1000 }, { seg: 1, timeCs: 500 }])
  done(1, 0, 900)
  assert.deepEqual(done(3, 0, 1000), [], 'level with the leader is not faster')
  assert.equal(out(), 'D')
  assert.deepEqual(done(3, 1, 499), ["D beat A's time on E1 -> E2 and is back from the afterlife!"])
  assert.equal(out(), '')
  assert.equal(m.leader()?.name, 'A', 'back in, but not in the lead')
  done(0, 2, 1000)
  done(0, 3, 500)
  assert.equal(out(), 'C')
  // Slower than the fastest rider (B), faster than the leader (A): that will do.
  assert.equal(done(2, 0, 950).length, 1)
  assert.equal(out(), '')
})

test('battle: the elimination order counts from the last knockout, without late joiners and mere spectators', () => {
  const { m, ride, out } = battle(5)
  m.reportSpectate(m.addHuman({ clientId: 'eye', name: 'Eye', hue: 8 }).id, true)
  ride(1, 0, 0.5)
  ride(2, 0, 0.4)
  ride(3, 0, 0.3)
  ride(0, 2)
  m.addHuman({ clientId: 'late', name: 'Late', hue: 9 })
  assert.deepEqual(eliminationOrder(m.standings().rows), ['E'])
  ride(0, 4)
  assert.deepEqual(eliminationOrder(m.standings().rows), ['E', 'D'])
  ride(4, 4, 0.5)
  assert.equal(out(), 'D')
  ride(0, 6)
  assert.deepEqual(eliminationOrder(m.standings().rows), ['D', 'C'])
  ride(4, 5)
  ride(0, 8)
  assert.deepEqual(eliminationOrder(m.standings().rows), ['D', 'C', 'B'])
  ride(0, 10)
  assert.deepEqual(eliminationOrder(m.standings().rows), ['D', 'C', 'B', 'E'])
})

test('battle: time running out leaves the furthest one standing as the winner', () => {
  const { m, ride, step, out } = battle(3)
  ride(1, 0, 0.5)
  ride(0, 2)
  assert.equal(out(), 'C')
  const res = step(m.getMap().endsAt).find((e) => e.type === 'results')
  assert.ok(res?.type === 'results' && res.winner?.name === 'A' && res.rows.filter((r) => !r.out).length === 2)
})

test('furthest: no knockouts, and the furthest wins when time runs out', () => {
  const { m, ride, step, out, now } = battle(3, { goal: 'furthest' })
  ride(1, 0, 0.5)
  ride(2, 3, 0.4)
  ride(0, 6)
  assert.equal(out(), '')
  assert.equal(m.addHuman({ clientId: 'late', name: 'Late', hue: 9 }).out, false)
  assert.equal(m.phase(now()), 'racing')
  const res = step(m.getMap().endsAt).find((e) => e.type === 'results')
  assert.ok(res?.type === 'results' && res.winner?.name === 'A' && res.rows.every((r) => !r.out))
  assert.deepEqual(res.rows.map((r) => r.name), ['A', 'C', 'B', 'Late'])
  step(10000)
  assert.equal(m.getMap().trackName, 'M1', 'on from where the winner was')
})

test('battle: alone there is none; latecomers, leavers and spectators end up in the afterlife', () => {
  const solo = battle(1)
  solo.ride(0, 6)
  assert.equal(solo.m.phase(solo.now()), 'racing')
  assert.equal(solo.out(), '')

  const { m, riders, ride, step, out, now } = battle(5)
  ride(1, 0, 0.5)
  ride(2, 0, 0.4)
  ride(3, 0, 0.3)
  ride(0, 2)
  assert.equal(out(), 'E')
  assert.equal(m.addHuman({ clientId: 'late', name: 'Late', hue: 9 }).out, true)
  m.disconnect(riders[1].id, now())
  step()
  assert.equal(out(), 'E', 'a dropped connection gets a moment to come back')
  step(BATTLE_DROP_MS)
  assert.equal(out(), 'BE')
  m.reportSpectate(riders[2].id, true)
  step()
  assert.equal(out(), 'BCE')
  assert.equal(m.phase(now()), 'racing', 'A and D are left')
  m.disconnect(riders[3].id, now())
  step(BATTLE_DROP_MS)
  assert.equal(m.phase(now()), 'results')
  assert.equal(m.leader()?.name, 'A')
})

test('protocol: checkpoint messages survive the wire', () => {
  const j = JSON.stringify
  assert.deepEqual(parseC2S(j({ t: 'segment', runId: 3, seg: 7, timeCs: 1234 })), { t: 'segment', runId: 3, seg: 7, timeCs: 1234 })
  assert.equal(parseC2S(j({ t: 'segment', runId: 3, seg: -1, timeCs: 1234 })), null)
  assert.equal(parseC2S(j({ t: 'segment', runId: 3, seg: 1e6, timeCs: 1234 })), null)
  const best = [{ seg: 0, id: 'p1', name: 'A', timeCs: 5 }]
  assert.deepEqual(parseS2C(j({ t: 'segments', mapSeq: 2, best })), { t: 'segments', mapSeq: 2, best })
  assert.equal(parseS2C(j({ t: 'segments', mapSeq: 2, best: [{ seg: 0, id: 'p1' }] })), null)
  const results = parseS2C(j({ t: 'results', mapSeq: 2, winner: { kind: 'distance', id: 'p1', name: 'A', progressF16: at(150) }, rows: [], nextAt: 1, stuntWinner: null, segments: best }))
  assert.ok(results?.t === 'results' && results.segments?.length === 1)
  const row = { id: 'p1', name: 'A', isBot: false, bestTimeCs: null, bestProgressF16: 5, achievedAt: 1, out: true, outAt: 7 }
  const standings = parseS2C(j({ t: 'standings', standings: { leader: null, rows: [row] } }))
  assert.deepEqual(standings?.t === 'standings' && standings.standings.rows, [row])
  const leaderTimes = [{ seg: 3, timeCs: 900 }]
  const timed = parseS2C(j({ t: 'standings', standings: { leader: null, rows: [], leaderTimes } }))
  assert.deepEqual(timed?.t === 'standings' && timed.standings.leaderTimes, leaderTimes)
  assert.equal(parseS2C(j({ t: 'standings', standings: { leader: null, rows: [], leaderTimes: [{ seg: 3 }] } })), null)
  assert.ok(MAX_PROGRESS_F16 > at(300))
})

test('a rider goes from checkpoint to checkpoint and respawns at the last one', () => {
  const loader = openLoader()
  const road = loader.loadJoinedTracks(0, 0)
  const sim = new RiderSim(loader)
  sim.physics.setMode(1)
  sim.setRoad(road.gates)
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

test('battle server: a knocked-out rider sees the others, and nobody sees them', { timeout: 20000 }, async () => {
  const server = await HostedServer.start(cfg(), new Uint8Array(readPack()), { log: () => {} })
  const sockets: WebSocket[] = []
  const join = async (name: string) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/`)
    sockets.push(ws)
    const seen: S2C[] = []
    ws.on('message', (d) => seen.push(parseS2C(d.toString())!))
    await new Promise((r) => ws.once('open', r))
    ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name, clientId: name }))
    return { ws, seen, progress: 0, sees: (id: string) => seen.some((m) => m.t === 'ghosts' && m.g.some((g) => g.id === id)) }
  }
  let timer: NodeJS.Timeout | null = null
  const wait = async (what: string, ok: () => boolean) => {
    for (let i = 0; i < 800; i++) {
      if (ok()) return
      await new Promise((r) => setTimeout(r, 10))
    }
    throw new Error(`no ${what}`)
  }
  try {
    const riders = [await join('Ann'), await join('Bob'), await join('Cat')]
    const [ann, bob, cat] = riders
    await wait('welcomes', () => riders.every((r) => r.seen.some((m) => m.t === 'welcome')))
    const idOf = (r: typeof ann) => r.seen.flatMap((m) => (m.t === 'welcome' ? [m.playerId] : []))[0]
    const isOut = (r: typeof ann) => {
      const last = ann.seen.filter((m) => m.t === 'standings').at(-1)
      return last?.t === 'standings' && last.standings.rows.some((x) => x.id === idOf(r) && x.out === true)
    }
    ann.progress = at(0, 0.5)
    bob.progress = at(0, 0.4)
    cat.progress = at(0, 0.1)
    timer = setInterval(() => {
      for (const r of riders) r.ws.send(JSON.stringify({ t: 'state', runId: 1, runCs: 1, progressF16: r.progress, s: SNAP }))
    }, 40)
    await wait('Cat in sight', () => ann.sees(idOf(cat)))
    ann.progress = at(2, 0.1)
    await wait('knockout', () => isOut(cat))
    for (const r of riders) r.seen.length = r === cat ? 0 : r.seen.findIndex((m) => m.t === 'welcome') + 1
    const catId = server['match'].all().find((p) => p.name === 'Cat')!.id
    await wait('others still riding', () => cat.seen.filter((m) => m.t === 'ghosts').length > 5)
    assert.equal(ann.sees(catId) || bob.sees(catId), false)
    assert.ok(cat.sees(idOf(ann)) && cat.sees(idOf(bob)))
    cat.progress = at(2, 0.2)
    await wait('Cat back in sight', () => ann.sees(catId))
  } finally {
    if (timer !== null) clearInterval(timer)
    server.stop('stopped')
    for (const ws of sockets) ws.close()
  }
})

test('checkpoint server: segments reach everyone, and a returning rider resumes', { timeout: 20000 }, async () => {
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
    assert.equal(w.server.goal, 'battle-royale')
    assert.equal(w.seg, 0)
    const b = await join('Bob')
    await b.until('welcome')
    await a.until('ghosts') // the bot rides, so the race is on
    a.ws.send(JSON.stringify({ t: 'segment', runId: 1, seg: 0, timeCs: 1 }))
    const got = await b.until('segments', (m) => m.best.some((s) => s.name === 'Ann'))
    assert.equal(got.best[0].timeCs, 1)
    a.ws.close()
    await b.until('roster', (m) => m.roster.some((r) => r.name === 'Ann' && !r.connected))
    const again = await (await join('Ann')).until('welcome')
    assert.equal(again.seg, 1)
    assert.equal(again.segments?.[0].name, 'Ann')
  } finally {
    server.stop('stopped')
    for (const ws of sockets) ws.close()
  }
})
