import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_TIME_LIMIT_INDEX, MAX_PROGRESS_F16, PROTOCOL_VERSION, TIME_LIMIT_OPTIONS_S, clampHostConfig, parseB2A, parseBeacon, parseC2S, parseS2C, sanitizeChatText, sanitizeName, timeLimitIndexOf, bytesToBase64, base64ToBytes } from '../src/mp/protocol.ts'

const snap = { p: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], w: [5, 6], r: 32768, c: 0 }
const j = (o: unknown) => JSON.stringify(o)

test('parseC2S accepts good frames', () => {
  assert.deepEqual(parseC2S(j({ t: 'hello', v: 1, name: '  Vlad  ', clientId: 'abc-123' })), { t: 'hello', v: 1, name: 'Vlad', clientId: 'abc-123' })
  assert.equal(parseC2S(j({ t: 'hello', v: 1, name: 'x', clientId: 'a', hostToken: 'ff00' }))?.t, 'hello')
  assert.deepEqual(parseC2S(j({ t: 'ping', id: 3, clientSentAt: 1234.5 })), { t: 'ping', id: 3, clientSentAt: 1234.5 })
  assert.deepEqual(parseC2S(j({ t: 'runStart', runId: 4 })), { t: 'runStart', runId: 4 })
  assert.equal(parseC2S(j({ t: 'state', runId: 1, runCs: 120, progressF16: 65536, s: snap }))?.t, 'state')
  assert.deepEqual(parseC2S(j({ t: 'crash', runId: 1, progressF16: 9 })), { t: 'crash', runId: 1, progressF16: 9 })
  assert.deepEqual(parseC2S(j({ t: 'finish', runId: 1, timeCs: 4200 })), { t: 'finish', runId: 1, timeCs: 4200 })
  assert.deepEqual(parseC2S(j({ t: 'runStart', runId: 4, persp: 0 })), { t: 'runStart', runId: 4, persp: 0 })
  assert.deepEqual(parseC2S(j({ t: 'finish', runId: 1, timeCs: 4200, in: '19a0' })), { t: 'finish', runId: 1, timeCs: 4200, in: '19a0' })
  assert.deepEqual(parseC2S(j({ t: 'stunt', runId: 1, s: { kind: 'flip', count: 2, airMs: 1800 } })), { t: 'stunt', runId: 1, s: { kind: 'flip', count: 2, airMs: 1800 } })
  assert.deepEqual(parseC2S(j({ t: 'stunt', runId: 1, s: { kind: 'wheelie', count: 1500, airMs: 0 } })), { t: 'stunt', runId: 1, s: { kind: 'wheelie', count: 1500, airMs: 0 } })
  assert.equal(parseC2S(j({ t: 'state', runId: 1, runCs: 120, progressF16: 5, s: snap, in: '0f' }))?.t, 'state')
  assert.equal(parseC2S(j({ t: 'crash', runId: 1, progressF16: 9, in: 'xyz' })), null)
  assert.equal(parseC2S(j({ t: 'runStart', runId: 4, persp: 2 })), null)
  assert.equal(parseC2S(j({ t: 'finish', runId: 1, timeCs: 1, in: '0'.repeat(5000) })), null)
  assert.deepEqual(parseC2S(j({ t: 'admin', op: 'stop' })), { t: 'admin', op: 'stop' })
  assert.deepEqual(parseC2S(j({ t: 'spectate', on: true })), { t: 'spectate', on: true })
  assert.deepEqual(parseC2S(j({ t: 'spectate', on: false })), { t: 'spectate', on: false })
  assert.deepEqual(parseC2S(j({ t: 'chat', text: '  Привет 🏍️\n日本語 مرحبا  ' })), { t: 'chat', text: 'Привет 🏍️ 日本語 مرحبا' })
  assert.deepEqual(parseC2S(j({ t: 'bye' })), { t: 'bye' })
})

test('chat sanitization preserves Unicode graphemes and rejects empty/control-only input', () => {
  assert.equal(sanitizeChatText('   \n\t\u0000  '), null)
  assert.equal(sanitizeChatText('café 👨‍👩‍👧‍👦 こんにちは'), 'café 👨‍👩‍👧‍👦 こんにちは')
  const zwjRepeat = '👨‍👩‍👧‍👦'.repeat(5)
  assert.equal(sanitizeChatText(zwjRepeat, 3), '👨‍👩‍👧‍👦'.repeat(3))
  assert.equal(parseC2S(j({ t: 'chat', text: '   ' })), null)
})

test('parseC2S rejects malformed, out-of-range, unknown and oversized frames', () => {
  for (const raw of [
    'not json',
    '[]',
    j({}),
    j({ t: 'nope' }),
    j({ t: 'hello', v: 1, name: 'x', clientId: 'bad id!' }),
    j({ t: 'hello', v: 1, name: 5, clientId: 'a' }),
    j({ t: 'hello', v: 1, name: 'x', clientId: 'a', hostToken: '<script>' }),
    j({ t: 'runStart', runId: -1 }),
    j({ t: 'runStart', runId: 1.5 }),
    j({ t: 'state', runId: 1, runCs: 1, progressF16: MAX_PROGRESS_F16 + 1, s: snap }),
    j({ t: 'state', runId: 1, runCs: 1, progressF16: 1, s: { ...snap, p: [1, 2] } }),
    j({ t: 'state', runId: 1, runCs: 1, progressF16: 1, s: { ...snap, c: 2 } }),
    j({ t: 'state', runId: 1, runCs: 1, progressF16: 1, s: { ...snap, p: [...snap.p.slice(0, 11), 2 ** 40] } }),
    j({ t: 'finish', runId: 1, timeCs: -5 }),
    j({ t: 'stunt', runId: 1, s: { kind: 'flip', count: 11, airMs: 0 } }),
    j({ t: 'stunt', runId: 1, s: { kind: 'wheelie', count: -100, airMs: 0 } }),
    j({ t: 'stunt', runId: 1, s: { kind: 'endo', count: 100, airMs: 0 } }),
    j({ t: 'stunt', runId: 1, s: { kind: 'flip' } }),
    j({ t: 'admin', op: 'shutdown' }),
    j({ t: 'spectate', on: 'yes' }),
    j({ t: 'bye', pad: 'x'.repeat(70000) }),
  ]) {
    assert.equal(parseC2S(raw), null, raw.slice(0, 80))
  }
})

test('names are stripped of control characters and clamped', () => {
  assert.equal(sanitizeName('a\u0000b\u001fc\u007f', 12, 'R'), 'abc')
  assert.equal(sanitizeName('   ', 12, 'Rider'), 'Rider')
  assert.equal(sanitizeName('ABCDEFGHIJKLMNOP', 12, 'R'), 'ABCDEFGHIJKL')
  assert.equal(parseC2S(j({ t: 'hello', v: 1, name: 'x'.repeat(50), clientId: 'a' }))?.t, 'hello')
})

test('parseS2C validates server frames', () => {
  const map = { mapSeq: 1, level: 0, track: 2, trackName: 'Hill', league: 1, startsAt: 10, endsAt: 20, resultsUntil: 30 }
  const standings = { leader: { kind: 'time', id: 'p1', name: 'A', timeCs: 100 }, rows: [{ id: 'p1', name: 'A', isBot: false, bestTimeCs: 100, bestProgressF16: 65536, achievedAt: 5 }] }
  const welcome = {
    t: 'welcome',
    v: PROTOCOL_VERSION,
    playerId: 'p1',
    isHost: true,
    server: { serverId: 'ab12', name: 'LAN', timeLimitS: 120, maxHumans: 8, bots: 2 },
    pack: { hash: 'deadbeef', b64: 'AAEC' },
    roster: [{ id: 'p1', name: 'A', hue: 10, isBot: false, connected: true }],
    map,
    standings,
    serverNow: 123,
  }
  assert.equal(parseS2C(j(welcome))?.t, 'welcome')
  const rainbow = parseS2C(j({ t: 'roster', roster: [{ id: 'b1', name: 'Bot Wheelie', hue: 200, isBot: true, connected: true, fx: 'rainbow' }] }))
  assert.ok(rainbow?.t === 'roster' && rainbow.roster[0].fx === 'rainbow', 'rainbow ghost effect survives parsing')
  const plain = parseS2C(j({ t: 'roster', roster: [{ id: 'b1', name: 'Bot', hue: 200, isBot: true, connected: true, fx: 'sparkles' }] }))
  assert.ok(plain?.t === 'roster' && plain.roster[0].fx === undefined, 'unknown effects are dropped')
  assert.equal(parseS2C(j({ ...welcome, pack: { hash: 'zz', b64: 'AAEC' } })), null)
  assert.equal(parseS2C(j({ ...welcome, roster: [{ id: 'p1', name: 'A', hue: 400, isBot: false, connected: true }] })), null)
  assert.equal(parseS2C(j({ t: 'map', map }))?.t, 'map')
  assert.equal(parseS2C(j({ t: 'map', map: { ...map, level: 3 } })), null)
  assert.equal(parseS2C(j({ t: 'ghosts', serverNow: 1, g: [{ id: 'b2', runId: 1, at: 1, s: snap }] }))?.t, 'ghosts')
  assert.equal(parseS2C(j({ t: 'standings', standings: { leader: null, rows: [] } }))?.t, 'standings')
  assert.equal(parseS2C(j({ t: 'standings', standings: { leader: { kind: 'speed' }, rows: [] } })), null)
  const withProgAt = parseS2C(j({ t: 'standings', standings: { leader: null, rows: [{ id: 'p1', name: 'A', isBot: false, bestTimeCs: 100, bestProgressF16: 65536, achievedAt: 9, progressAt: 5 }] } }))
  assert.ok(withProgAt?.t === 'standings' && withProgAt.standings.rows[0].progressAt === 5)
  assert.equal(parseS2C(j({ t: 'standings', standings: { leader: null, rows: [{ id: 'p1', name: 'A', isBot: false, bestTimeCs: 100, bestProgressF16: 65536, achievedAt: 9, progressAt: 'bad' }] } })), null)
  assert.equal(parseS2C(j({ t: 'results', mapSeq: 1, winner: null, rows: [], nextAt: 5, stuntWinner: null }))?.t, 'results')
  assert.equal(parseS2C(j({ t: 'results', mapSeq: 1, winner: null, rows: [], nextAt: 5 })), null, 'stuntWinner is required')
  assert.equal(parseS2C(j({ t: 'results', mapSeq: 1, winner: null, rows: [], nextAt: 5, stuntWinner: { id: 'p1', name: 'A', points: 40 } }))?.t, 'results')
  const stuntMsg = { id: 's1', playerId: 'p1', name: 'A', kind: 'flip', points: 40, count: 2, airMs: 1800, at: 5, text: 'A landed a double flip! +60 pts' }
  assert.ok(parseS2C(j({ t: 'stunt', stunt: stuntMsg }))?.t === 'stunt')
  assert.equal(parseS2C(j({ t: 'stunt', stunt: { ...stuntMsg, kind: 'nollie' } })), null)
  assert.equal(parseS2C(j({ t: 'stunt', stunt: { ...stuntMsg, points: 0 } })), null)
  assert.equal(parseS2C(j({ t: 'stunt', stunt: { ...stuntMsg, airMs: -1 } })), null)
  assert.ok(parseS2C(j({ t: 'stunts', stunts: [{ id: 'p1', name: 'A', isBot: false, points: 60 }] }))?.t === 'stunts')
  assert.equal(parseS2C(j({ ...welcome, stunts: [{ id: 'p1', name: 'A', isBot: false, points: 60 }] }))?.t, 'welcome')
  const chatMsg = { id: 'p1', name: 'A', hue: 10, text: 'GG! 🏁', at: 123 }
  assert.deepEqual(parseS2C(j({ t: 'chat', msg: chatMsg })), { t: 'chat', msg: chatMsg })
  assert.equal(parseS2C(j({ ...welcome, chat: [chatMsg] }))?.t, 'welcome')
  assert.equal(parseS2C(j({ t: 'chat', msg: { ...chatMsg, text: '   ' } })), null)
  assert.equal(parseS2C(j({ t: 'closed', reason: 'idle' }))?.t, 'closed')
  assert.equal(parseS2C(j({ t: 'closed', reason: 'bored' })), null)
  assert.equal(parseS2C(j({ t: 'error', code: 'full', message: 'Server full' }))?.t, 'error')
})

test('beacons and agent frames', () => {
  const b = { proto: 'gdmp', v: PROTOCOL_VERSION, serverId: 'ab', name: 'G', port: 47900, humans: 1, bots: 0, maxHumans: 8, trackName: 'T', level: 0, league: 1, timeLimitS: 120 }
  assert.ok(parseBeacon(b))
  assert.equal(parseBeacon({ ...b, v: PROTOCOL_VERSION - 1 }), null)
  assert.equal(parseBeacon({ ...b, road: 'markov' })?.road, 'markov')
  assert.equal(parseBeacon({ ...b, goal: 'furthest', road: 'next-tracks' })?.goal, 'furthest')
  assert.equal(parseBeacon({ ...b, road: 'bogus' }), null)
  assert.equal(parseBeacon({ ...b, goal: 'bogus' }), null)
  assert.equal(parseBeacon({ ...b, goal: 'furthest', road: 'track' }), null, 'a pair that cannot be played')
  assert.equal(parseBeacon({ ...b, proto: 'other' }), null)
  assert.equal(parseBeacon({ ...b, port: 70000 }), null)
  assert.deepEqual(parseB2A(j({ t: 'discover', on: true })), { t: 'discover', on: true })
  assert.equal(parseB2A(j({ t: 'host', config: {}, pack: { hash: 'ab', b64: 'AA==' } }))?.t, 'host')
  assert.equal(parseB2A(j({ t: 'host', config: {}, pack: { hash: 'ab', b64: '!!' } })), null)
})

test('clampHostConfig clamps to valid options', () => {
  assert.deepEqual(clampHostConfig({ serverName: '', timeLimitS: 99, bots: 50, level: 7, track: 3, league: -1 }, [5, 5, 5]), {
    serverName: 'LAN game',
    timeLimitS: 120,
    bots: 0,
    level: 0,
    track: 3,
    league: 0,
  })
  const mode = (raw: object) => {
    const { goal, road } = clampHostConfig(raw, [1, 1, 1])
    return [goal, road]
  }
  for (const road of ['next-tracks', 'markov', 'ai']) assert.deepEqual(mode({ road }), [undefined, road])
  assert.deepEqual(mode({ goal: 'time-attack', road: 'track' }), [undefined, undefined], 'the defaults are left out')
  assert.deepEqual(mode({ goal: 'bogus', road: 'bogus' }), [undefined, undefined])
  assert.deepEqual(mode({ goal: 'battle-royale' }), ['battle-royale', 'next-tracks'])
  assert.deepEqual(mode({ goal: 'furthest', road: 'track' }), ['furthest', 'next-tracks'], 'a road the goal cannot use')
  assert.equal(clampHostConfig({ level: 1, track: 9 }, [5, 2, 5]).track, 0)
  assert.equal(clampHostConfig({ timeLimitS: 600, bots: 7 }, [1, 1, 1]).timeLimitS, 600)
  assert.equal(TIME_LIMIT_OPTIONS_S[DEFAULT_TIME_LIMIT_INDEX], 120)
  for (const s of [5, 10, 15, 30, 45]) {
    assert.equal(clampHostConfig({ timeLimitS: s }, [1, 1, 1]).timeLimitS, s)
  }
  assert.equal(timeLimitIndexOf(5), 0)
  assert.equal(timeLimitIndexOf(45), 4)
  assert.equal(timeLimitIndexOf(120), DEFAULT_TIME_LIMIT_INDEX)
  assert.equal(timeLimitIndexOf(99), DEFAULT_TIME_LIMIT_INDEX)
})

test('base64 round trip', () => {
  const bytes = new Uint8Array(70000).map((_, i) => (i * 31) & 255)
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes)
})
