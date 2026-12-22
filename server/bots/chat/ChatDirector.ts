// The chat director: decides WHEN a talking bot says something and WHO; the backend (model or
// canned lines) only decides WHAT. Deterministic rules keep the lobby from getting chatty:
//
// - nobody talks unless a human is connected;
// - a human's line gets an answer: outside the budget, ahead of all other talk, from the kid it
//   names, the kid already talking with that human, or anyone (lines between humans mostly pass);
// - a shared budget (a token bucket: ~3 messages a minute, more while humans are chatting);
// - a per-kid cooldown scaled by how talkative the kid is, and a minimum gap between bot lines;
// - each event kind has its own chance, higher for things humans did;
// - bot-to-bot exchanges stop after two replies;
// - lines appear after a typing delay, which also hides the generation time.
//
// The governor (Governor.ts) picks how expensive each line may be: the model with a full, lite
// or minimal prompt, canned lines, or nothing.
import type { Match } from '../../Match.ts'
import { LEAGUE_NAMES, LEVEL_NAMES, STUNT_COMBO_GAP_MS } from '../../../src/mp/protocol.ts'
import { applyQuirks, screen } from './filter.ts'
import type { ChatGovernor, ChatTier } from './Governor.ts'
import type { ChatLang, Kid, Persona } from './kids.ts'
import type { LineBank } from './LineBank.ts'
import type { ChatBackend, ChatContext, ChatRequest, ContextSize, ChatterEvent, ReactionKind } from './types.ts'

export type { ChatterEvent }

export type DirectorOptions = {
  match: Match
  /** Talking bots: player id -> kid. */
  talkers: Map<string, Kid>
  lang: ChatLang
  mat: boolean
  governor: ChatGovernor
  bank: LineBank
  /** The model worker, when there is one. */
  model?: ChatBackend | null
  /** Posts a bot's line to the lobby chat. */
  post: (id: string, text: string) => void
  rand?: () => number
  log?: (line: string) => void
}

type Job = {
  kidId: string
  kind: ReactionKind
  createdAt: number
  dueAt: number
  mapSeq: number
  depth: number
  /** The human this line answers, if any. */
  answerTo: string | null
  text: string | null
  done: boolean
}

type Consider = {
  kind: ReactionKind
  task: string
  base: number
  /** Only this kid may speak (self events, a named kid). */
  only?: string
  /** Never this player (the subject of a reaction). */
  not?: string
  subject?: string | null
  prefer?: Persona[]
  joy?: boolean
  depth?: number
  /** Answers this human: `base` is the whole chance, and budget and cooldowns don't apply. */
  answerTo?: string
}

/** A human's conversation with the kids. */
type Talk = { kidId: string | null; at: number; lines: { name: string; text: string }[] }

const BUCKET_MAX = 2
const REFILL_MS = 20000
const REFILL_CHATTY_MS = 10000
const CHATTY_WINDOW_MS = 60000
const MIN_GAP_MS = 2500
const COOLDOWN_MS = 25000
const STALE_MS = 15000
const MAX_DEPTH = 2
const MAX_JOBS = 2
/** Answers to humans being written at once; further lines wait their turn. */
const MAX_ANSWERS = 2
const ANSWER_GAP_MS = 1000
const ANSWER_STALE_MS = 20000
/** A line that waited longer than this no longer gets an answer. */
const UNANSWERED_MS = 12000
/** A human's next line within this time carries on the same conversation. */
const TALK_MS = 40000
const TALK_LINES = 3
const ANSWER_MAX_TOKENS = 32
/** By tier, not prompt size: small talk has a short prompt but still needs lines to choose from. */
const ANSWER_CANDIDATES: Record<'full' | 'lite' | 'min', number> = { full: 4, lite: 2, min: 1 }
const IDLE_MIN_MS = 45000
const IDLE_SPREAD_MS = 55000
/** Share of idle and mods lines taken from the canned lines even when the model is up. */
const LULL_BANK_P = 0.5
/** Enough for nearly every Russian line (p99 of the teacher lines is ~36 tokens); a capped line is trimmed to its last whole word. */
const MAX_TOKENS: Record<'full' | 'lite' | 'min', number> = { full: 40, lite: 36, min: 28 }
const TASK_IDLE = 'nothing is happening; say something idle (in character)'
const TASK_MODS = 'lull: bring up mods, track packs, skins, editors or phones'

/** Speaks to the bots, or to everyone (JS's \b doesn't know Cyrillic). */
const TO_ALL = /(?<!\p{L})(bots?|бот(ы|а|у|ов|ам|ами)?|all|every(one|body)|any(one|body)|guys|все|всем|всех|вы|вас|вам|кто|пацаны|народ|ребят\p{L}*)(?!\p{L})/iu
/** About the race: the answer needs the map and the standings. */
const ABOUT_RACE = /(?<!\p{L})(win|lead|first|1st|last|place|time|record|fast|slow|track|map|hill|jump|gap|ramp|finish|crash|pass|past|beat|перв|лид|мест|врем|рекорд|быстр|медлен|трас|карт|гор[аыкуо]|прыж|прыг|ям[аыуе]|финиш|упал|пад|про[йехш]|обог|выигр|побед)/iu

export function chatName(name: string): string {
  return name.startsWith('Bot ') ? name.slice(4) : name
}

function fmtTime(cs: number): string {
  return `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

function ordinal(n: number): string {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`
}

export class ChatDirector {
  private readonly o: DirectorOptions
  private readonly rand: () => number
  private readonly crashes = new Map<string, number>()
  /** Open stunt combos by combo id: reacted to once they end. */
  private readonly combos = new Map<string, { id: string; text: string; points: number; at: number }>()
  private events: string[] = []
  private readonly chat: { name: string; text: string }[] = []
  /** Human id -> their conversation with the kids. */
  private readonly talks = new Map<string, Talk>()
  /** Human id -> their latest line, until a kid takes it. */
  private readonly unanswered = new Map<string, { text: string; at: number }>()
  private readonly lastSpoke = new Map<string, number>()
  private readonly jobs: Job[] = []
  private tokens = 1
  private lastRefillAt = 0
  private lastBotLineAt = -Infinity
  private lastHumanChatAt = -Infinity
  private lastLineAt = 0
  private idleAt = 0
  private warnedMinute = -1
  private tierLogged: ChatTier | null = null
  private model: ChatBackend | null

  constructor(o: DirectorOptions) {
    this.o = o
    this.rand = o.rand ?? Math.random
    this.model = o.model ?? null
  }

  /** Plugs the model in once it passed its checks (null: canned lines only). */
  setModel(m: ChatBackend | null): void {
    this.model = m
  }

  private name(id: string): string {
    const p = this.o.match.get(id)
    return p === undefined ? '?' : chatName(p.name)
  }

  private isTalker(id: string): boolean {
    return this.o.talkers.has(id)
  }

  private isHuman(id: string): boolean {
    return this.o.match.get(id)?.isBot === false
  }

  private note(ev: string): void {
    this.events.push(ev)
    if (this.events.length > 6) this.events.shift()
  }

  // --- what happened ---------------------------------------------------------------

  onEvent(ev: ChatterEvent, now: number): void {
    switch (ev.k) {
      case 'map': {
        const m = ev.map
        this.crashes.clear()
        this.combos.clear()
        this.events = []
        this.note(`new map: ${m.trackName} (${LEVEL_NAMES[m.level] ?? ''} ${m.track + 1}, ${LEAGUE_NAMES[m.league] ?? ''})`)
        this.consider({ kind: 'map', task: 'react to the new map', base: 0.35, prefer: ['veteran', 'racer'] }, now)
        break
      }
      case 'crash': {
        const n = (this.crashes.get(ev.id) ?? 0) + 1
        this.crashes.set(ev.id, n)
        const who = this.name(ev.id)
        this.note(`${who} crashed at ${ev.pct}% (${ordinal(n)} crash this map)`)
        if (this.isTalker(ev.id)) {
          this.consider({ kind: 'crash_self', task: 'react to your own crash', base: n >= 3 ? 0.2 : 0.08, only: ev.id }, now)
        } else {
          const base = (this.isHuman(ev.id) ? 0.3 : 0.1) + (n >= 3 ? 0.15 : 0)
          this.consider({ kind: 'crash', task: `react to ${who}'s crash`, base, not: ev.id, subject: who, prefer: ['joker', 'hypeman'] }, now)
        }
        break
      }
      case 'finish': {
        const who = this.name(ev.id)
        const t = fmtTime(ev.timeCs)
        const lost = ev.tookLeadFrom
        this.note(lost !== null ? `${who} finished in ${t} and took the lead from ${this.name(lost)}` : `${who} finished in ${t}${ev.personalBest ? ' (personal best)' : ''}`)
        if (ev.record) break // the record event already had its say
        if (lost !== null && this.isTalker(lost) && this.rand() < 0.6) {
          this.consider({ kind: 'lost_lead', task: 'you just lost the lead; respond', base: 0.7, only: lost, subject: who }, now)
        } else if (this.isTalker(ev.id)) {
          this.consider({ kind: 'finish_self', task: 'react to your own finish', base: ev.personalBest ? 0.3 : 0.1, only: ev.id, joy: true }, now)
        } else {
          const base = this.isHuman(ev.id) ? (ev.personalBest ? 0.5 : 0.25) : 0.12
          this.consider({ kind: 'finish', task: `react to ${who}'s finish`, base, not: ev.id, subject: who, prefer: ['racer', 'hypeman'] }, now)
        }
        break
      }
      case 'record': {
        const who = this.name(ev.id)
        this.note(`${who} set a new track record: ${fmtTime(ev.timeCs)}${ev.prevCs !== null ? ` (old record ${fmtTime(ev.prevCs)})` : ''}`)
        if (this.isTalker(ev.id)) {
          this.consider({ kind: 'finish_self', task: 'react to your own finish', base: 0.5, only: ev.id, joy: true }, now)
        } else {
          const base = this.isHuman(ev.id) ? 0.7 : 0.3
          this.consider({ kind: 'record', task: `react to ${who}'s record`, base, not: ev.id, subject: who, prefer: ['hypeman', 'racer'], joy: true }, now)
        }
        break
      }
      case 'stunt':
        this.combos.set(ev.combo, { id: ev.id, text: ev.text, points: ev.points, at: now })
        break
      case 'stuntMinute':
        this.note(`Stunt of the Minute: ${this.name(ev.id)} — ${ev.text}`)
        this.reactStunt(ev.id, 0.3, 0.4, now)
        break
      case 'results': {
        const w = ev.winnerId === null ? 'nobody' : this.name(ev.winnerId)
        const s = ev.stuntWinnerId === null ? '' : `; stunt winner: ${this.name(ev.stuntWinnerId)} (${ev.stuntPoints} pts)`
        this.note(`map over. Winner: ${w}${s}`)
        this.consider({ kind: 'results', task: 'react to the results (your place)', base: 0.6, prefer: ['racer', 'joker'] }, now)
        break
      }
      case 'join':
      case 'leave': {
        if (!this.isHuman(ev.id)) break
        const who = this.name(ev.id)
        this.note(`${who} ${ev.k === 'join' ? 'joined' : 'left'}`)
        const task = `react to ${who} ${ev.k === 'join' ? 'joining' : 'leaving'}`
        this.consider({ kind: ev.k, task, base: ev.k === 'join' ? 0.6 : 0.35, not: ev.id, subject: who }, now)
        break
      }
    }
  }

  /** A finished combo (or the stunt of the minute): `base` for others, `self` for its rider. */
  private reactStunt(id: string, base: number, self: number, now: number): void {
    const who = this.name(id)
    if (this.isTalker(id)) {
      this.consider({ kind: 'stunt_self', task: 'react to your own stunt', base: self, only: id, joy: true }, now)
    } else {
      this.consider({ kind: 'stunt', task: `react to ${who}'s stunt`, base, not: id, subject: who, prefer: ['hypeman', 'joker'], joy: true }, now)
    }
  }

  /** A chat line from a human, or a bot's delivered line (depth = how deep in a bot exchange). */
  onChat(id: string, text: string, now: number, depth = 0): void {
    const who = this.name(id)
    this.chat.push({ name: who, text })
    if (this.chat.length > 8) this.chat.shift()
    this.lastLineAt = now
    if (this.isHuman(id)) {
      this.lastHumanChatAt = now
      const old = this.talks.get(id)
      const t = old !== undefined && now - old.at < TALK_MS ? old : { kidId: null, at: now, lines: [] }
      this.talks.set(id, t)
      t.at = now
      this.addLine(t, who, text)
      this.unanswered.set(id, { text, at: now })
      this.answerHumans(now)
      return
    }
    if (depth >= MAX_DEPTH) return
    const named = this.namedKid(text, id)
    this.consider({ kind: 'reply', task: `reply to ${who}`, base: named !== null ? 0.5 : 0.15, not: id, subject: who, depth, ...(named !== null ? { only: named } : {}) }, now)
  }

  private addLine(t: Talk, name: string, text: string): void {
    t.lines.push({ name, text })
    if (t.lines.length > TALK_LINES) t.lines.shift()
  }

  /** The kid a line names, if any. */
  private namedKid(text: string, speaker: string): string | null {
    for (const [pid, kid] of this.o.talkers) if (pid !== speaker && mentions(text, kid)) return pid
    return null
  }

  /** Finds a kid for each human line that has none yet; what can't be taken now waits for the next tick. */
  private answerHumans(now: number): void {
    for (const [id, u] of this.unanswered) {
      if (now - u.at > UNANSWERED_MS || this.o.match.get(id) === undefined) {
        this.unanswered.delete(id)
        continue
      }
      const answers = this.jobs.filter((j) => j.answerTo !== null)
      if (answers.length >= MAX_ANSWERS || answers.some((j) => j.answerTo === id)) continue
      let only = this.namedKid(u.text, id)
      let base = 1
      if (only === null && !TO_ALL.test(u.text)) {
        const low = u.text.toLowerCase()
        const kidId = this.talks.get(id)?.kidId ?? null
        const others = this.o.match.all().filter((p) => !p.isBot && p.connected && p.id !== id)
        if (others.some((p) => p.name.length >= 3 && low.includes(p.name.toLowerCase()))) base = 0.1
        else if (kidId !== null && (u.text.trim().split(/\s+/).length <= 3 || this.rand() < 0.7)) only = kidId
        else if (others.length > 0) base = 0.6
      }
      if (only !== null && answers.some((j) => j.kidId === only)) continue // busy with another human
      this.unanswered.delete(id)
      const who = this.name(id)
      this.consider({ kind: 'reply', task: `reply to ${who}`, base, subject: who, answerTo: id, ...(only !== null ? { only } : {}) }, now)
    }
  }

  // --- the clock ----------------------------------------------------------------------

  tick(now: number): void {
    const tier = this.o.governor.current(now)
    if (tier !== this.tierLogged) {
      this.tierLogged = tier
      this.o.log?.(`[chat] tier ${tier}${this.o.governor.msPerToken > 0 ? ` (${this.o.governor.msPerToken.toFixed(0)} ms/token)` : ''}`)
    }
    this.refill(now)
    for (const [key, c] of this.combos) {
      if (now - c.at <= STUNT_COMBO_GAP_MS) continue
      this.combos.delete(key)
      this.note(`${this.name(c.id)}: ${c.text}`)
      const human = this.isHuman(c.id)
      this.reactStunt(c.id, human ? (c.points >= 100 ? 0.4 : 0.15) : c.points >= 150 ? 0.15 : 0.06, 0.12, now)
    }
    const m = this.o.match.getMap()
    const phase = this.o.match.phase(now)
    if (phase === 'racing') {
      const left = m.endsAt - now
      if (left <= 60000 && left > 55000 && this.warnedMinute !== m.mapSeq && this.o.match.config.timeLimitS >= 120) {
        this.warnedMinute = m.mapSeq
        this.note('60 seconds left')
        this.consider({ kind: 'last_minute', task: 'react to time running out', base: 0.3 }, now)
      }
    }
    if (this.idleAt === 0) this.idleAt = now + IDLE_MIN_MS + this.rand() * IDLE_SPREAD_MS
    if (now >= this.idleAt) {
      this.idleAt = now + IDLE_MIN_MS + this.rand() * IDLE_SPREAD_MS
      if (now - this.lastLineAt >= IDLE_MIN_MS) this.idle(now)
    }
    this.answerHumans(now)
    this.deliver(now)
  }

  private idle(now: number): void {
    const r = this.rand()
    if (r < 0.15) {
      const lead = this.o.match.standings().rows[0]
      if (lead !== undefined) {
        const who = chatName(lead.name)
        this.consider({ kind: 'banter', task: `start teasing or challenging ${who} about the standings`, base: 0.6, not: lead.id, subject: who, prefer: ['joker', 'racer'] }, now)
        return
      }
    }
    if (r < 0.4) this.consider({ kind: 'mods', task: TASK_MODS, base: 0.6, prefer: ['modder', 'veteran'] }, now)
    else this.consider({ kind: 'idle', task: TASK_IDLE, base: 0.6 }, now)
  }

  private refill(now: number): void {
    if (this.lastRefillAt === 0) this.lastRefillAt = now
    const per = now - this.lastHumanChatAt < CHATTY_WINDOW_MS ? REFILL_CHATTY_MS : REFILL_MS
    const gained = (now - this.lastRefillAt) / per
    if (gained > 0) {
      this.tokens = Math.min(BUCKET_MAX, this.tokens + gained)
      this.lastRefillAt = now
    }
  }

  // --- deciding ---------------------------------------------------------------------

  private consider(c: Consider, now: number): void {
    if (this.o.match.connectedHumans() === 0) return
    const tier = this.o.governor.current(now)
    if (tier === 'mute') return
    const answering = c.answerTo !== undefined
    // Other talk keeps to the budget and stays quiet while a human waits for an answer.
    if (!answering && (this.jobs.length >= MAX_JOBS || this.tokens < 1 || this.jobs.some((j) => j.answerTo !== null))) return
    const kid = this.pickSpeaker(c, now)
    if (kid === null) return
    const [kidId, k] = kid
    const p = answering ? c.base : Math.min(0.95, c.base * (0.4 + k.talk))
    if (this.rand() >= p) return
    this.tokens = Math.max(0, this.tokens - 1)
    // The kid drops whatever else it was about to say.
    const other = this.jobs.findIndex((j) => j.kidId === kidId)
    if (other >= 0) this.jobs.splice(other, 1)
    this.lastSpoke.set(kidId, now)
    this.speak(kidId, k, c, tier, now)
  }

  private pickSpeaker(c: Consider, now: number): [string, Kid] | null {
    const cands: [string, Kid, number][] = []
    for (const [id, kid] of this.o.talkers) {
      if (c.only !== undefined && id !== c.only) continue
      if (c.not !== undefined && id === c.not) continue
      if (this.jobs.some((j) => j.kidId === id && (c.answerTo === undefined || j.answerTo !== null))) continue
      const last = this.lastSpoke.get(id) ?? -Infinity
      const cool = c.answerTo !== undefined ? 0 : COOLDOWN_MS * (1.5 - kid.talk)
      if (now - last < cool) continue
      const aff = c.prefer === undefined ? 1 : 0.4 + c.prefer.reduce((a, p) => a + (kid.persona[p] ?? 0), 0)
      cands.push([id, kid, kid.talk * aff])
    }
    if (cands.length === 0) return null
    let r = this.rand() * cands.reduce((a, x) => a + x[2], 0)
    for (const [id, kid, w] of cands) {
      if ((r -= w) <= 0) return [id, kid]
    }
    const last = cands[cands.length - 1]
    return [last[0], last[1]]
  }

  private context(kidId: string, task: string, now: number): ChatContext {
    const m = this.o.match.getMap()
    const rows = this.o.match.standings().rows
    let me: ChatContext['me'] = null
    const standings: [string, string][] = []
    rows.forEach((r, i) => {
      const res = r.bestTimeCs !== null ? fmtTime(r.bestTimeCs) : r.bestProgressF16 > 0 ? this.o.match.placeText(this.o.match.checkpoints ? r.bestProgressF16 : Math.min(65536, r.bestProgressF16)) : 'no run yet'
      if (r.id === kidId) {
        const best = r.bestTimeCs !== null ? `finished ${res}` : r.bestProgressF16 > 0 ? `best ${res}` : 'no run yet'
        me = { rank: i + 1, best, crashes: this.crashes.get(kidId) ?? 0 }
      } else {
        standings.push([chatName(r.name), res])
      }
    })
    return {
      map: { track: m.trackName, level: m.level, track_no: m.track + 1, league: m.league },
      phase: this.o.match.phase(now) === 'results' ? 'results' : 'race',
      left_s: Math.max(0, Math.round((m.endsAt - now) / 1000)),
      me,
      standings,
      events: [...this.events],
      chat: this.chat.map((c): [string, string] => [c.name, c.text]),
      task,
    }
  }

  private speak(kidId: string, kid: Kid, c: Consider, tier: ChatTier, now: number): void {
    const job: Job = { kidId, kind: c.kind, createdAt: now, dueAt: Infinity, mapSeq: this.o.match.getMap().mapSeq, depth: c.depth ?? 0, answerTo: c.answerTo ?? null, text: null, done: false }
    this.jobs.push(job)
    const ctx = this.context(kidId, c.task, now)
    let size: ContextSize = tier === 'full' || tier === 'lite' || tier === 'min' ? tier : 'min'
    let maxTokens = tier === 'full' || tier === 'lite' || tier === 'min' ? MAX_TOKENS[tier] : 0
    let candidates: number | undefined
    if (c.answerTo !== undefined) {
      candidates = ANSWER_CANDIDATES[size]
      // Only the conversation: with race events in the prompt the small model talks about those instead.
      const lines = this.talks.get(c.answerTo)?.lines ?? []
      ctx.chat = lines.map((l): [string, string] => [l.name, l.text])
      ctx.events = []
      if (!ABOUT_RACE.test(lines[lines.length - 1]?.text ?? '')) size = 'min'
      maxTokens = Math.min(maxTokens, ANSWER_MAX_TOKENS)
    }
    const req: ChatRequest = {
      kid,
      lang: this.o.lang,
      mat: this.o.mat,
      kind: c.kind,
      subject: c.subject ?? null,
      ctx,
      size,
      maxTokens,
      answer: c.answerTo !== undefined,
      ...(candidates !== undefined ? { candidates } : {}),
    }
    // Lull talk has nothing to anchor it, and the model drifts most there: half of it comes from
    // the canned lines (written by the teacher models for the same kids and moments).
    const lull = c.kind === 'idle' || c.kind === 'mods'
    const useModel = this.model !== null && req.maxTokens > 0 && !(lull && this.rand() < LULL_BANK_P)
    void this.produce(req, useModel).then((text) => {
      job.done = true
      if (text === null) return
      job.text = applyQuirks(text, kid.quirks, c.joy === true, this.rand)
      job.dueAt = now + this.typingMs(job.text, c.answerTo !== undefined)
    })
  }

  private async produce(req: ChatRequest, useModel: boolean): Promise<string | null> {
    if (useModel && this.model !== null) {
      const r = await this.model.generate(req)
      if (r !== null) {
        this.o.governor.noteGeneration(r.ms, r.tokens)
        const ok = screen(r.text, req.mat)
        if (ok !== null) return ok
      }
    }
    const r = await this.o.bank.generate(req)
    return r === null ? null : screen(r.text, req.mat)
  }

  /** Think, then type at a kid's pace. */
  private typingMs(text: string, answering: boolean): number {
    if (answering) return Math.min(4500, Math.max(1200, 300 + this.rand() * 700 + (text.length / (9 + this.rand() * 5)) * 1000))
    const think = 900 + this.rand() * 1500
    const type = (text.length / (5 + this.rand() * 4)) * 1000
    return Math.min(7000, Math.max(1200, think + type))
  }

  private deliver(now: number): void {
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i]
      const answer = j.answerTo !== null
      const stale = answer ? now - j.createdAt > ANSWER_STALE_MS : now - j.createdAt > STALE_MS || (j.mapSeq !== this.o.match.getMap().mapSeq && j.kind !== 'results')
      if (j.done && (j.text === null || stale)) {
        this.jobs.splice(i--, 1)
        continue
      }
      if (j.text === null || now < j.dueAt || now - this.lastBotLineAt < (answer ? ANSWER_GAP_MS : MIN_GAP_MS)) continue
      this.jobs.splice(i--, 1)
      this.lastBotLineAt = now
      this.o.post(j.kidId, j.text)
      const talk = j.answerTo === null ? undefined : this.talks.get(j.answerTo)
      if (talk !== undefined) {
        talk.kidId = j.kidId
        talk.at = now
        // A line the human sent meanwhile stays last: it is the next one to answer.
        const open = j.answerTo !== null && this.unanswered.has(j.answerTo) ? talk.lines.pop() : undefined
        this.addLine(talk, this.name(j.kidId), j.text)
        if (open !== undefined) this.addLine(talk, open.name, open.text)
      }
      this.onChat(j.kidId, j.text, now, j.depth + 1)
    }
  }

  /** Lines still being written or waiting for their typing delay. */
  pending(): number {
    return this.jobs.length
  }
}

/** Does the message address this kid: by handle, its first letters before a digit or underscore, or a name people call it? */
export function mentions(text: string, kid: Pick<Kid, 'handle' | 'call'>): boolean {
  const low = text.toLowerCase().replaceAll('ё', 'е')
  const h = kid.handle.toLowerCase()
  if (low.includes(h)) return true
  const stem = h.split(/[_\d]/)[0]
  return low.split(/[^\p{L}\d]+/u).some((w) => (stem.length >= 4 && w.startsWith(stem)) || kid.call.some((c) => w === c || (c.length >= 5 && w.startsWith(c))))
}
