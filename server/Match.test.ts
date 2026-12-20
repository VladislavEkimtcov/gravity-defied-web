import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Match, type MatchEvent } from './Match.ts'
import { COUNTDOWN_MS, FINISH_GRACE_MS, RECONNECT_HOLD_MS, RESULTS_MS, nextTrack, splitStandings, type GhostSnap, type HostConfig } from '../src/mp/protocol.ts'

const NAMES = [
  ['E1', 'E2', 'E3'],
  ['M1', 'M2'],
  ['P1', 'P2', 'P3', 'P4'],
]
const SNAP: GhostSnap = { p: new Array(12).fill(0), w: [0, 0], r: 32768, c: 0 }

function cfg(over: Partial<HostConfig> = {}): HostConfig {
  return { serverName: 'Test', timeLimitS: 60, bots: 0, level: 0, track: 0, league: 1, ...over }
}

test('phase timing follows countdown → racing → results', () => {
  const m = new Match(cfg(), NAMES, 1000)
  const map = m.getMap()
  assert.equal(map.mapSeq, 1)
  assert.equal(map.startsAt, 1000 + COUNTDOWN_MS)
  assert.equal(map.endsAt, map.startsAt + 60000)
  assert.equal(map.resultsUntil, map.endsAt + RESULTS_MS)
  assert.equal(m.phase(1000), 'countdown')
  assert.equal(m.phase(map.startsAt), 'racing')
  assert.equal(m.phase(map.endsAt - 1), 'racing')
  assert.equal(m.phase(map.endsAt), 'results')
})

test('update emits results once, then the next map in career order', () => {
  const m = new Match(cfg(), NAMES, 0)
  m.takeEvents()
  const map = m.getMap()
  assert.deepEqual(m.update(map.endsAt + FINISH_GRACE_MS - 1), [])
  const ev = m.update(map.endsAt + FINISH_GRACE_MS)
  assert.equal(ev.length, 1)
  assert.equal(ev[0].type, 'results')
  assert.deepEqual(m.update(map.endsAt + FINISH_GRACE_MS + 5), [])
  const ev2 = m.update(map.resultsUntil)
  assert.equal(ev2.length, 1)
  assert.equal(ev2[0].type, 'map')
  const next = (ev2[0] as Extract<MatchEvent, { type: 'map' }>).map
  assert.equal(next.mapSeq, 2)
  assert.deepEqual([next.level, next.track, next.trackName], [0, 1, 'E2'])
})

test('a long stall goes straight to results and the next map', () => {
  const m = new Match(cfg(), NAMES, 0)
  m.takeEvents()
  const ev = m.update(10 * 60 * 1000)
  assert.deepEqual(
    ev.map((e) => e.type),
    ['results', 'map'],
  )
})

test('career-order rotation wraps levels and Pro-last → Easy-first with uneven counts', () => {
  const counts = NAMES.map((n) => n.length)
  assert.deepEqual(nextTrack(0, 0, counts), { level: 0, track: 1 })
  assert.deepEqual(nextTrack(0, 2, counts), { level: 1, track: 0 })
  assert.deepEqual(nextTrack(1, 1, counts), { level: 2, track: 0 })
  assert.deepEqual(nextTrack(2, 3, counts), { level: 0, track: 0 })
  const m = new Match(cfg({ level: 2, track: 3 }), NAMES, 0)
  m.update(m.getMap().resultsUntil)
  assert.deepEqual([m.getMap().level, m.getMap().track], [0, 0])
})

test('standings: finishers by time with earlier tie-break, then distance', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const a = m.addHuman({ clientId: 'ca', name: 'A', hue: 0 })
  const b = m.addHuman({ clientId: 'cb', name: 'B', hue: 100 })
  const c = m.addHuman({ clientId: 'cc', name: 'C', hue: 200 })
  const d = m.addBot({ name: 'Bot D', hue: 300 })
  assert.equal(m.leader(), null)
  m.reportState(c.id, 0, 30000, SNAP, s + 100)
  m.reportState(d.id, 0, 40000, SNAP, s + 200)
  assert.deepEqual(m.leader(), { kind: 'distance', id: d.id, name: 'Bot D', progressF16: 40000 })
  m.reportState(c.id, 0, 40000, SNAP, s + 300) // equal progress, later → still behind d
  assert.equal(m.standings().rows[0].id, d.id)
  assert.ok(m.reportFinish(b.id, 0, 4500, s + 1000))
  assert.ok(m.reportFinish(a.id, 0, 4500, s + 2000)) // same time, later
  const rows = m.standings().rows
  assert.deepEqual(
    rows.map((r) => r.id),
    [b.id, a.id, d.id, c.id],
  )
  assert.deepEqual(m.leader(), { kind: 'time', id: b.id, name: 'B', timeCs: 4500 })
  assert.equal(rows[0].bestProgressF16, 65536)
})

test('winner by time vs distance vs no winner in the results event', () => {
  const run = (setup: (m: Match, s: number) => void) => {
    const m = new Match(cfg(), NAMES, 0)
    setup(m, m.getMap().startsAt)
    const ev = m.update(m.getMap().endsAt + FINISH_GRACE_MS).find((e) => e.type === 'results')
    assert.ok(ev && ev.type === 'results')
    return ev.winner
  }
  assert.equal(
    run(() => {}),
    null,
  )
  assert.equal(
    run((m, s) => {
      const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
      m.reportCrash(p.id, 0, 1234, s + 10)
    })?.kind,
    'distance',
  )
  assert.equal(
    run((m, s) => {
      const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
      m.reportFinish(p.id, 0, 999, s + 10)
    })?.kind,
    'time',
  )
})

test('stale runId reports are rejected', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
  m.reportRunStart(p.id, 3)
  m.reportState(p.id, 2, 50000, SNAP, s + 10)
  assert.equal(m.standings().rows[0].bestProgressF16, 0)
  assert.equal(m.reportFinish(p.id, 2, 100, s + 20), false)
  m.reportState(p.id, 3, 20000, SNAP, s + 30)
  assert.equal(m.standings().rows[0].bestProgressF16, 20000)
  assert.ok(m.reportFinish(p.id, 3, 100, s + 40))
  assert.equal(m.reportFinish(p.id, 3, 50, s + 50), false, 'one finish per run')
})

test('state outside racing is ignored', () => {
  const m = new Match(cfg(), NAMES, 0)
  const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
  m.reportState(p.id, 0, 30000, SNAP, 10)
  assert.equal(m.standings().rows[0].bestProgressF16, 0)
})

test('finish grace window', () => {
  const m = new Match(cfg(), NAMES, 0)
  const e = m.getMap().endsAt
  const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
  const q = m.addHuman({ clientId: 'y', name: 'Y', hue: 2 })
  assert.ok(m.reportFinish(p.id, 0, 5000, e + FINISH_GRACE_MS))
  assert.equal(m.reportFinish(q.id, 0, 4000, e + FINISH_GRACE_MS + 1), false)
  assert.equal(m.reportFinish(q.id, 0, 4000, 10), false, 'before the start')
})

test('reattach forgets run counters so a reloaded tab (runId restarting at 0) is accepted', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const p = m.addHuman({ clientId: 'tab1', name: 'X', hue: 1 })
  m.reportFinish(p.id, 5, 900, s + 5)
  m.disconnect(p.id, s + 10)
  m.reattach('tab1')
  m.reportRunStart(p.id, 0)
  assert.ok(m.reportFinish(p.id, 0, 800, s + 30))
  assert.equal(m.reattach('tab1'), null)
})

test('reconnect hold keeps bests; purge drops them after the hold', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const p = m.addHuman({ clientId: 'tab1', name: 'X', hue: 1 })
  m.reportFinish(p.id, 0, 777, s + 5)
  m.disconnect(p.id, s + 10)
  assert.equal(m.connectedHumans(), 0)
  assert.deepEqual(m.purgeHeld(s + 10 + RECONNECT_HOLD_MS - 1), [])
  const again = m.reattach('tab1')
  assert.equal(again?.id, p.id)
  assert.equal(again?.bestTimeCs, 777)
  assert.equal(m.reattach('tab1'), null, 'already attached')
  m.disconnect(p.id, s + 20)
  assert.deepEqual(m.purgeHeld(s + 20 + RECONNECT_HOLD_MS), [p.id])
  assert.equal(m.reattach('tab1'), null)
  assert.equal(m.standings().rows.length, 0)
})

test('a new map clears every player bests', () => {
  const m = new Match(cfg(), NAMES, 0)
  const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
  m.reportFinish(p.id, 0, 777, m.getMap().startsAt + 5)
  m.update(m.getMap().resultsUntil)
  const row = m.standings().rows[0]
  assert.equal(row.bestTimeCs, null)
  assert.equal(row.bestProgressF16, 0)
})

// --- stunts -------------------------------------------------------------------

test('stunts: points tally, sort, and the stunt winner', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const a = m.addHuman({ clientId: 'a', name: 'A', hue: 1 })
  const b = m.addHuman({ clientId: 'b', name: 'B', hue: 2 })
  assert.equal(m.stuntWinner(), null)
  assert.deepEqual(m.stuntRows(), [])
  const ev = m.reportStunt(a.id, 0, { kind: 'flip', count: 2, airMs: 1800 }, s + 100)
  assert.ok(ev)
  assert.equal(ev.points, 60)
  assert.equal(ev.text, 'A: double flip, 60 pts')
  m.reportStunt(b.id, 0, { kind: 'wheelie', count: 1500, airMs: 0 }, s + 200)
  m.reportStunt(b.id, 0, { kind: 'stoppy', count: 700, airMs: 0 }, s + 300)
  m.reportStunt(a.id, 0, { kind: 'air', count: 2600, airMs: 2600 }, s + 400)
  const rows = m.stuntRows()
  assert.deepEqual(
    rows.map((r) => [r.name, r.points]),
    [
      ['A', 71],
      ['B', 27],
    ],
  )
  assert.deepEqual(m.stuntWinner(), { id: a.id, name: 'A', points: 71 })
})

test('stunts: back-to-back stunts merge into one combo announcement with a running total', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
  const a = m.reportStunt(p.id, 0, { kind: 'wheelie', count: 1400, airMs: 0 }, s + 2000)
  assert.ok(a)
  assert.equal(a.text, 'X: wheelie 1.4s, 12 pts')
  // A jump 0.5s after the wheelie: flip then air of the same jump.
  const b = m.reportStunt(p.id, 0, { kind: 'flip', count: 2, airMs: 1500 }, s + 4000)
  const c = m.reportStunt(p.id, 0, { kind: 'air', count: 1500, airMs: 1500 }, s + 4000)
  assert.ok(b && c)
  assert.equal(b.id, a.id)
  assert.equal(c.id, a.id)
  assert.equal(c.points, 12 + 60 + 10)
  assert.equal(c.text, 'X: wheelie 1.4s + double flip + air 1.5s, 82 pts')
  // Later pieces add to their kind's total.
  m.reportStunt(p.id, 0, { kind: 'wheelie', count: 600, airMs: 0 }, s + 4700)
  m.reportStunt(p.id, 0, { kind: 'flip', count: 1, airMs: 1200 }, s + 6000)
  const d = m.reportStunt(p.id, 0, { kind: 'air', count: 1200, airMs: 1200 }, s + 6000)
  assert.ok(d)
  assert.equal(d.id, a.id)
  assert.equal(d.text, 'X: wheelie 2s + 2 flips (3 turns) + air 2.7s, 142 pts')
  // A long quiet spell starts a new combo (new chat line).
  const e = m.reportStunt(p.id, 0, { kind: 'stoppy', count: 400, airMs: 0 }, s + 9000)
  assert.ok(e)
  assert.notEqual(e.id, a.id)
  assert.equal(e.text, 'X: stoppy 0.4s, 15 pts')
  // A new run starts a new combo too.
  m.reportRunStart(p.id, 1)
  const f = m.reportStunt(p.id, 1, { kind: 'stoppy', count: 400, airMs: 0 }, s + 9100)
  assert.ok(f)
  assert.notEqual(f.id, e.id)
  assert.equal(m.stuntRows()[0].points, 142 + 15 + 15)
})

test('stunts: the best combo of each race minute is announced at 2:00, 1:00 and 0:00', () => {
  const m = new Match(cfg({ timeLimitS: 150 }), NAMES, 0)
  const { startsAt: s, endsAt: e } = m.getMap()
  const a = m.addHuman({ clientId: 'a', name: 'A', hue: 10 })
  const b = m.addHuman({ clientId: 'b', name: 'B', hue: 20 })
  const said = (now: number) =>
    m
      .update(now)
      .filter((ev) => ev.type === 'record')
      .map((ev) => (ev.type === 'record' ? `${ev.name}: ${ev.text}` : ''))
  m.update(s)
  m.reportStunt(a.id, 0, { kind: 'wheelie', count: 1000, airMs: 0 }, s + 5000)
  m.reportStunt(b.id, 0, { kind: 'flip', count: 1, airMs: 1000 }, s + 6000)
  m.reportStunt(b.id, 0, { kind: 'air', count: 1000, airMs: 1000 }, s + 6000)
  assert.deepEqual(said(e - 120001), [], 'nothing before 2:00')
  assert.deepEqual(said(e - 120000), ['Stunt of the Minute: B — full flip + air 1s, 50 pts'])
  assert.deepEqual(said(e - 60000), [], 'a quiet minute says nothing')
  m.reportStunt(a.id, 0, { kind: 'stoppy', count: 400, airMs: 0 }, e - 1000)
  assert.deepEqual(said(e), ['Stunt of the Minute: A — stoppy 0.4s, 15 pts'])
  assert.deepEqual(said(e + 1), [])
})

test('stunts: minimum thresholds, stale runs and outside racing are rejected', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
  assert.equal(m.reportStunt(p.id, 0, { kind: 'wheelie', count: 399, airMs: 0 }, s + 10), null)
  assert.equal(m.reportStunt(p.id, 0, { kind: 'flip', count: 0, airMs: 1000 }, s + 10), null)
  m.reportRunStart(p.id, 5)
  assert.equal(m.reportStunt(p.id, 4, { kind: 'air', count: 5000, airMs: 5000 }, s + 20), null, 'stale runId')
  assert.ok(m.reportStunt(p.id, 5, { kind: 'air', count: 5000, airMs: 5000 }, s + 20))
  assert.equal(m.reportStunt(p.id, 5, { kind: 'air', count: 5000, airMs: 5000 }, 10), null, 'outside racing')
  assert.equal(m.stuntRows()[0].points, 14)
})

test('stunts: the results event carries the stunt winner; a new map resets the tally', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
  m.reportStunt(p.id, 0, { kind: 'flip', count: 1, airMs: 900 }, s + 10)
  const ev = m.update(m.getMap().endsAt + FINISH_GRACE_MS).find((e) => e.type === 'results')
  assert.ok(ev && ev.type === 'results')
  assert.deepEqual(ev.stuntWinner, { id: p.id, name: 'X', points: 40 })
  m.update(m.getMap().resultsUntil)
  assert.deepEqual(m.stuntRows(), [])
  assert.equal(m.stuntWinner(), null)
})

test('a new all-time best finish is announced as a track record (time only)', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const p = m.addHuman({ clientId: 'x', name: 'X', hue: 1 })
  const q = m.addHuman({ clientId: 'y', name: 'Y', hue: 2 })
  m.reportFinish(p.id, 0, 500, s + 10)
  let rec = m.update(s + 20).find((e) => e.type === 'record')
  assert.ok(rec && rec.type === 'record')
  assert.equal(rec.text, 'X set the first track record: 0:05.00!')
  // Not a record: slower.
  m.reportFinish(q.id, 0, 600, s + 30)
  assert.equal(m.update(s + 40).find((e) => e.type === 'record'), undefined)
  // New record: faster, announced again; distance progress never is.
  m.reportFinish(q.id, 1, 450, s + 50)
  rec = m.update(s + 60).find((e) => e.type === 'record')
  assert.ok(rec && rec.type === 'record')
  assert.equal(rec.text, 'Y set a new track record: 0:04.50!')
  // A different track (E2 after rotation) has its own record.
  m.update(m.getMap().resultsUntil)
  m.reportFinish(p.id, 0, 400, m.getMap().startsAt + 10)
  rec = m.update(m.getMap().startsAt + 20).find((e) => e.type === 'record')
  assert.ok(rec && rec.type === 'record')
  assert.equal(rec.text, 'X set the first track record: 0:04.00!')
})

test('splitStandings separates completers (first to 100%, then progress) from speed (fastest time)', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const first = m.addHuman({ clientId: 'c1', name: 'First', hue: 10 })
  const fast = m.addHuman({ clientId: 'c2', name: 'Fast', hue: 20 })
  const partial = m.addHuman({ clientId: 'c3', name: 'Partial', hue: 30 })

  // First finishes slower at s+1000, then improves slightly at s+5000 (keeps progressAt = s+1000).
  m.reportFinish(first.id, 0, 3000, s + 1000)
  m.reportFinish(first.id, 1, 2500, s + 5000)
  // Fast finishes later at s+2000 with a faster time.
  m.reportFinish(fast.id, 0, 1200, s + 2000)
  // Partial reaches 75%.
  m.reportState(partial.id, 0, 49152, SNAP, s + 500)

  const split = splitStandings(m.standings().rows)
  assert.deepEqual(
    split.completers.map((r) => r.name),
    ['First', 'Fast', 'Partial'],
  )
  assert.equal(split.completers[0].progressAt, s + 1000)
  assert.deepEqual(
    split.speed.map((r) => r.name),
    ['Fast', 'First'],
  )
  assert.equal(split.speed[0].bestTimeCs, 1200)
})

test('reportSpectate removes player from ghost pool and ignores state until exit', () => {
  const m = new Match(cfg(), NAMES, 0)
  const s = m.getMap().startsAt
  const p = m.addHuman({ clientId: 'c1', name: 'Alice', hue: 10 })

  m.reportRunStart(p.id, 1)
  m.reportState(p.id, 1, 1000, SNAP, s + 100)
  assert.notEqual(p.lastSnap, null)

  m.reportSpectate(p.id, true)
  assert.equal(p.spectating, true)
  assert.equal(p.lastSnap, null)
  assert.equal(p.lastSnapAt, 0)
  assert.equal(p.lastSnapRunId, -1)

  // State updates are ignored while spectating.
  m.reportState(p.id, 1, 2000, SNAP, s + 200)
  assert.equal(p.lastSnap, null)

  // Starting a new run exits spectating and restores snapshots.
  m.reportRunStart(p.id, 2)
  assert.equal(p.spectating, false)
  m.reportState(p.id, 2, 3000, SNAP, s + 300)
  assert.notEqual(p.lastSnap, null)
  assert.equal(p.lastSnapRunId, 2)
})

