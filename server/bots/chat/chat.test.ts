import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Match } from '../../Match.ts'
import { COUNTDOWN_MS, TICK_MS, type HostConfig } from '../../../src/mp/protocol.ts'
import { ChatDirector, mentions } from './ChatDirector.ts'
import { applyQuirks, hasMat, hasNever, screen } from './filter.ts'
import { ChatGovernor, DEFAULT_LIMITS } from './Governor.ts'
import { loadKids, pickKids, RIDE_FOR_SLOT, type Kid } from './kids.ts'
import { LineBank } from './LineBank.ts'
import { probeChatModel } from './ModelClient.ts'
import type { ChatBackend, ChatReply, ChatRequest } from './types.ts'

const NAMES = [['Intro', 'Shorty'], ['Indoor'], ['Floorboards']]

function cfg(): HostConfig {
  return { serverName: 'T', timeLimitS: 180, bots: 3, level: 0, track: 0, league: 1, botTalk: 'ru' }
}

/** Seeded PRNG so the director's dice are repeatable. */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** A model that is up, says `text` to everything and records what it was asked. */
function fakeModel(text = 'чё надо'): ChatBackend & { seen: ChatRequest[] } {
  const seen: ChatRequest[] = []
  return { name: 'fake', seen, generate: async (r) => (seen.push(r), { text, ms: 400, tokens: 8 }) }
}

const flush = () => new Promise<void>((r) => setImmediate(r))

type Setup = { m: Match; d: ChatDirector; said: { id: string; text: string; at: number }[]; kids: Kid[]; botIds: string[]; gov: ChatGovernor; now: { t: number } }

function setup(o: { humans?: number; mat?: boolean; model?: ChatBackend; bank?: LineBank; seed?: number } = {}): Setup {
  const now = { t: 1000 }
  const m = new Match(cfg(), NAMES, now.t)
  const kids = pickKids('ru', 3, rng(1))
  const talkers = new Map<string, Kid>()
  const botIds: string[] = []
  for (const k of kids) {
    const rec = m.addBot({ name: `Bot ${k.handle}`, hue: 10 })
    talkers.set(rec.id, k)
    botIds.push(rec.id)
  }
  const gov = new ChatGovernor(DEFAULT_LIMITS, () => 0)
  const said: Setup['said'] = []
  const d = new ChatDirector({
    match: m, talkers, lang: 'ru', mat: o.mat ?? false, governor: gov, model: o.model ?? null,
    bank: o.bank ?? new LineBank(rng(7)), post: (id, text) => said.push({ id, text, at: now.t }), rand: rng(o.seed ?? 3),
  })
  m.onChatter = (ev, t) => d.onEvent(ev, t)
  for (let i = 0; i < (o.humans ?? 1); i++) m.addHuman({ clientId: `c${i}`, name: `Vasya${i}`, hue: 100 }, now.t)
  return { m, d, said, kids, botIds, gov, now }
}

/** Runs the director's clock for `ms`, letting generations resolve. */
async function run(s: Setup, ms: number): Promise<void> {
  const end = s.now.t + ms
  while (s.now.t < end) {
    s.now.t += 250
    s.d.tick(s.now.t)
    await flush()
  }
}

test('kids: distinct per lobby, riding style matched, handles fit a bot name', () => {
  const kids = loadKids()
  for (const k of kids) {
    assert.ok(`Bot ${k.handle}`.length <= 20, k.handle)
    assert.ok(k.talk > 0 && k.talk <= 1)
  }
  for (const lang of ['ru', 'en'] as const) {
    const picked = pickKids(lang, 7, rng(5))
    assert.equal(new Set(picked.map((k) => k.id)).size, 7)
    picked.forEach((k, i) => assert.ok(k.lang === lang && (k.ride === RIDE_FOR_SLOT[i] || RIDE_FOR_SLOT[i] === 'any' || !kids.some((x) => x.lang === lang && x.ride === RIDE_FOR_SLOT[i])), `${k.handle} slot ${i}`))
  }
})

test('filter: swearing and slurs, word-start roots with exceptions', () => {
  assert.ok(hasMat('ахаха бля опять'))
  assert.ok(hasMat('ЁБАНЫЙ насос'))
  assert.ok(hasMat('what the fuck'))
  assert.ok(!hasMat('жидкий азот, сукно, мандарин, Херсон'))
  assert.ok(hasNever('kill yourself noob'))
  assert.ok(!hasNever('норм покатались'))
  assert.equal(screen('ну ты сука', false), null)
  assert.equal(screen('ну ты сука', true), 'ну ты сука')
  assert.equal(screen('пидор', true), null)
  assert.equal(screen('  "красава 🔥"  ', false), 'красава')
  assert.ok((screen('а'.repeat(400), false) ?? '').length <= 160)
  assert.equal(screen('Всё норма, кстати我没 в телефоне', false), null)
  assert.equal(screen('пипец гонщик гонщика гонщика гонщика гонщика', false), null)
  assert.equal(screen('вооо вооо вооо', false), 'вооо вооо вооо')
  assert.equal(screen('ГО ГО ГО ГО давай', false), 'ГО ГО ГО ГО давай')
  assert.equal(screen('6 sec stoppy ok ok ok ok ok ok ok ok', false), null)
})

test('quirks: lowercase, no final period, caps on joy', () => {
  const q = { lower: true, noPeriods: true, smile: null }
  assert.equal(applyQuirks('Ну Ты Дал.', q, false, () => 0.9), 'ну ты дал')
  assert.equal(applyQuirks('есть', { lower: false, noPeriods: true, smile: null, capsJoy: 1 }, true, () => 0), 'ЕСТЬ')
  assert.equal(applyQuirks('лол', { lower: true, noPeriods: true, smile: ')))' }, false, () => 0), 'лол)))')
})

test('mentions: handle, its first letters, or what people call the kid', () => {
  const kid = (id: string) => loadKids().find((k) => k.id === id)!
  assert.ok(mentions('Kolyan_K750 ты где', kid('kolyan')))
  assert.ok(mentions('эй kolyan, го', kid('kolyan')))
  assert.ok(mentions('Колян, ты где?', kid('kolyan')))
  assert.ok(mentions('спроси у коляна', kid('kolyan')))
  assert.ok(mentions('Лёха привет', kid('lexa')))
  assert.ok(mentions('dan ur cheating', kid('dan')))
  assert.ok(!mentions('lets dance', kid('dan'))) // short names match whole words only
  assert.ok(!mentions('максимальный газ', kid('kolyan')))
  for (const k of loadKids()) assert.ok(k.call.length > 0 && k.call.every((c) => c === c.toLowerCase() && !c.includes('ё')), k.handle)
})

test('nobody talks while no human is connected', async () => {
  const s = setup({ humans: 0 })
  s.now.t += COUNTDOWN_MS
  for (let i = 0; i < 30; i++) {
    s.m.reportRunStart(s.botIds[0], i)
    s.m.reportCrash(s.botIds[0], i, 30000, s.now.t)
    await run(s, 2000)
  }
  assert.equal(s.said.length, 0)
})

test('a mentioned kid answers a human, after a typing delay, without the "Bot " prefix in the prompt', async () => {
  let replied = 0
  for (let seed = 1; seed <= 10; seed++) {
    const seen: ChatRequest[] = []
    const model: ChatBackend = { name: 'fake', generate: async (r) => (seen.push(r), { text: 'чё надо', ms: 400, tokens: 8 }) }
    const s = setup({ model, seed })
    s.gov.modelReady = true
    s.gov.resetTo('full', s.now.t)
    s.now.t += COUNTDOWN_MS
    const human = s.m.all().find((p) => !p.isBot)!
    const at = s.now.t
    s.d.onChat(human.id, `${s.kids[1].handle.toLowerCase()} привет`, s.now.t)
    await run(s, 9000)
    const line = s.said.find((x) => x.id === s.botIds[1])
    if (line === undefined) continue
    replied++
    assert.ok(line.at - at >= 1200, 'typing delay')
    const req = seen.find((r) => r.kid.id === s.kids[1].id)!
    assert.equal(req.kind, 'reply')
    assert.equal(req.ctx.task, 'reply to Vasya0')
    assert.ok(req.ctx.standings.every(([n]) => !n.startsWith('Bot ')))
    assert.ok(req.ctx.chat.some(([n]) => n === 'Vasya0'))
  }
  assert.ok(replied >= 8, `mentioned kid replied in ${replied}/10 lobbies`)
})

test('budget: a flood of events gives a handful of lines, not a wall', async () => {
  const s = setup({ seed: 11 })
  s.now.t += COUNTDOWN_MS
  const human = s.m.all().find((p) => !p.isBot)!
  for (let i = 0; i < 60; i++) {
    s.m.reportRunStart(human.id, i)
    s.m.reportCrash(human.id, i, 20000 + i * 100, s.now.t)
    await run(s, 1000)
  }
  // 60 s: one token to start + one per 20 s, plus maybe a chained reply.
  assert.ok(s.said.length >= 1, 'someone reacted')
  assert.ok(s.said.length <= 6, `too chatty: ${s.said.length}`)
  for (let i = 1; i < s.said.length; i++) assert.ok(s.said[i].at - s.said[i - 1].at >= 2500)
})

test('swearing off: a model line with profanity falls back to a clean canned line', async () => {
  const model: ChatBackend = { name: 'fake', generate: async (): Promise<ChatReply> => ({ text: 'бля ну ты даёшь', ms: 100, tokens: 5 }) }
  const s = setup({ model, seed: 4 })
  s.gov.modelReady = true
  s.gov.resetTo('full', s.now.t)
  s.now.t += COUNTDOWN_MS
  const human = s.m.all().find((p) => !p.isBot)!
  for (let i = 0; i < 5; i++) s.d.onChat(human.id, `${s.kids[i % 3].handle} ты тут?`, s.now.t + i)
  await run(s, 10000)
  assert.ok(s.said.length > 0)
  for (const l of s.said) assert.ok(!hasMat(l.text), l.text)
})

test('governor: model only when ready and the server is calm; steps down at once, up slowly', () => {
  let lag = 0
  const g = new ChatGovernor(DEFAULT_LIMITS, () => lag)
  let t = 0
  assert.equal(g.current(t), 'bank') // no model yet
  g.modelReady = true
  g.noteGeneration(800, 20) // 40 ms/token
  t += 2000
  assert.equal(g.current(t), 'bank') // climbs one tier per quiet spell...
  t += DEFAULT_LIMITS.recoverMs
  assert.equal(g.current(t), 'min')
  t += DEFAULT_LIMITS.recoverMs
  assert.equal(g.current(t), 'lite')
  t += DEFAULT_LIMITS.recoverMs
  assert.equal(g.current(t), 'full')
  for (let i = 0; i < 200; i++) g.noteTick(TICK_MS * 0.6) // bots busy
  t += 2000
  assert.equal(g.current(t), 'bank') // ...but drops at once
  for (let i = 0; i < 400; i++) g.noteTick(TICK_MS * 0.95)
  t += 2000
  assert.equal(g.current(t), 'mute')
  for (let i = 0; i < 400; i++) g.noteTick(1)
  lag = 500
  t += 2000
  assert.equal(g.current(t), 'mute') // event loop stalls also mute
  lag = 0
  g.resetTo('full', t)
  for (let i = 0; i < 20; i++) g.noteGeneration(3000, 10) // slow model: 300 ms/token
  t += 2000
  assert.equal(g.current(t), 'bank')
  g.close()
})

test('line bank: persona-weighted, no immediate repeats, fills names', () => {
  const bank = new LineBank(rng(2))
  const kid = loadKids().find((k) => k.id === 'dimon')!
  const seen = new Set<string>()
  for (let i = 0; i < 10; i++) {
    const t = bank.pick(kid, 'ru', 'crash', 'Vasya', 'Intro', () => true)
    assert.ok(t !== null && !t.includes('{who}') && !t.includes('{map}'))
    assert.ok(!seen.has(t), `repeat: ${t}`)
    seen.add(t)
  }
  assert.ok(bank.pick(kid, 'en', 'reply', null, 'Intro', () => true) !== null)
})

test('model probe: off by env, and no trained run means canned lines', () => {
  const off = probeChatModel({ GD_CHAT_MODEL: 'off' })
  assert.equal(off.ok, false)
  const missing = probeChatModel({ GD_CHAT_MODEL: '/nonexistent/run' })
  assert.equal(missing.ok, false)
  if (!missing.ok) assert.match(missing.reason, /Apple silicon|memory|ml\/.venv|no trained chat model/)
})

test('governor: a model that comes up takes over at once, and its loss drops to canned lines', () => {
  const g = new ChatGovernor(DEFAULT_LIMITS, () => 0)
  assert.equal(g.current(0), 'bank')
  g.modelUp(90, 100)
  assert.equal(g.current(5000), 'lite')
  g.modelDown(6000)
  assert.equal(g.current(9000), 'bank')
  g.close()
})

/** A lobby past the countdown with the model up. */
function lobby(o: Parameters<typeof setup>[0] = {}): Setup & { humans: string[] } {
  const s = setup(o)
  s.gov.modelUp(20, s.now.t)
  s.now.t += COUNTDOWN_MS
  return { ...s, humans: s.m.all().filter((p) => !p.isBot).map((p) => p.id) }
}

test('a lone human always gets an answer, even right after a burst of race chatter', async () => {
  for (let seed = 1; seed <= 20; seed++) {
    const model = fakeModel()
    const s = lobby({ model, seed })
    for (let i = 0; i < 10; i++) {
      s.m.reportRunStart(s.botIds[i % 3], i)
      s.m.reportCrash(s.botIds[i % 3], i, 30000, s.now.t)
      await run(s, 500)
    }
    for (const text of ['как пройти эту горку?', 'а почему?', 'у меня завтра контрольная']) {
      const before = model.seen.filter((r) => r.answer).length
      const said = s.said.length
      s.d.onChat(s.humans[0], text, s.now.t)
      await run(s, 6000)
      const answers = model.seen.filter((r) => r.answer).slice(before)
      assert.equal(answers.length, 1, `seed ${seed}: ${text}`)
      assert.deepEqual(answers[0].ctx.chat.at(-1), ['Vasya0', text])
      assert.deepEqual(answers[0].ctx.events, [])
      assert.equal(answers[0].candidates, 4, 'several candidates to rank, whatever the prompt size')
      assert.ok(s.said.slice(said).some((l) => s.kids[s.botIds.indexOf(l.id)].id === answers[0].kid.id), `seed ${seed}: said it`)
    }
  }
})

test('a short follow-up goes to the kid who just answered, with the exchange in its prompt', async () => {
  for (let seed = 1; seed <= 10; seed++) {
    const model = fakeModel('на форумах')
    const s = lobby({ model, seed })
    s.d.onChat(s.humans[0], `${s.kids[2].call[0]}, где трассы брать?`, s.now.t)
    await run(s, 6000)
    s.d.onChat(s.humans[0], 'на каких?', s.now.t)
    await run(s, 6000)
    const [a, b] = model.seen.filter((r) => r.answer)
    assert.equal(a.kid.id, s.kids[2].id)
    assert.equal(b.kid.id, s.kids[2].id)
    assert.equal(b.ctx.chat.length, 3)
    assert.equal(b.ctx.chat[1][0], s.kids[2].handle)
  }
})

test('lines sent while an answer is being typed: the latest is answered next', async () => {
  const model = fakeModel()
  const s = lobby({ model })
  for (const t of ['привет всем', 'ау', 'кто первый?']) s.d.onChat(s.humans[0], t, s.now.t)
  await run(s, 12000)
  assert.deepEqual(model.seen.filter((r) => r.answer).map((r) => r.ctx.chat.at(-1)![1]), ['привет всем', 'кто первый?'])
})

test('two humans: both get answers; a line that names the other human is mostly left alone', async () => {
  let butted = 0
  for (let seed = 1; seed <= 20; seed++) {
    const model = fakeModel()
    const s = lobby({ model, seed, humans: 2 })
    s.d.onChat(s.humans[0], 'боты, вы тут?', s.now.t)
    s.d.onChat(s.humans[1], 'всем привет', s.now.t)
    await run(s, 8000)
    assert.equal(model.seen.filter((r) => r.answer).length, 2)
    s.d.onChat(s.humans[0], 'Vasya1 го сюда', s.now.t)
    await run(s, 8000)
    butted += model.seen.filter((r) => r.answer).length - 2
  }
  assert.ok(butted <= 6, `answered ${butted}/20 lines between humans`)
})

test('an answer the model has nothing for becomes a neutral canned line, not an answer to something else', async () => {
  const s = lobby({ model: { name: 'fake', generate: async () => null } })
  for (let i = 0; i < 8; i++) {
    s.d.onChat(s.humans[0], 'кто сейчас первый?', s.now.t)
    await run(s, 6000)
  }
  assert.ok(s.said.length >= 8)
  assert.ok(s.said.every((l) => l.text.length <= 30), s.said.map((l) => l.text).join(' | '))
})
