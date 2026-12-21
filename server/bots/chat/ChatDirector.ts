// The chat director: decides WHEN a talking bot says something and WHO; the backend (model or
// canned lines) only decides WHAT. Deterministic rules keep the lobby from getting chatty:
//
// - nobody talks unless a human is connected;
// - a shared budget (a token bucket: ~3 messages a minute, more while humans are chatting);
// - a per-kid cooldown scaled by how talkative the kid is, and a minimum gap between bot lines;
// - each event kind has its own chance, higher for things humans did and for direct mentions;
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
import type { ChatBackend, ChatContext, ChatRequest, ChatterEvent, ReactionKind } from './types.ts'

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
  text: string | null
  done: boolean
}

type Consider = {
  kind: ReactionKind
  task: string
  base: number
  /** Only this kid may speak (self events, mentions). */
  only?: string
  /** Never this player (the subject of a reaction). */
  not?: string
  subject?: string | null
  prefer?: Persona[]
  joy?: boolean
  depth?: number
  /** May borrow from the budget (direct mentions). */
  urgent?: boolean
}

const BUCKET_MAX = 2
const REFILL_MS = 20000
const REFILL_CHATTY_MS = 10000
const CHATTY_WINDOW_MS = 60000
const MIN_GAP_MS = 2500
const COOLDOWN_MS = 25000
const STALE_MS = 15000
const MAX_DEPTH = 2
const MAX_JOBS = 2
const IDLE_MIN_MS = 45000
const IDLE_SPREAD_MS = 55000
/** Enough for nearly every Russian line (p99 of the teacher lines is ~36 tokens); a capped line is trimmed to its last whole word. */
/** Share of idle and mods lines taken from the canned lines even when the model is up. */
const LULL_BANK_P = 0.5
const MAX_TOKENS: Record<'full' | 'lite' | 'min', number> = { full: 40, lite: 36, min: 28 }
const TASK_IDLE = 'nothing is happening; say something idle (in character)'
const TASK_MODS = 'lull: bring up mods, track packs, skins, editors or phones'

export function chatName(name: string): string {
  return name.startsWith('Bot ') ? name.slice(4) : name
}

function fmtTime(cs: number): string {
  return `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

function ordinal(n: number): string {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`
}

function pct(progressF16: number): number {
  return Math.min(100, Math.floor((progressF16 * 100) / 65536))
}

export class ChatDirector {
  private readonly o: DirectorOptions
  private readonly rand: () => number
  private readonly crashes = new Map<string, number>()
  /** Open stunt combos by combo id: reacted to once they end. */
  private readonly combos = new Map<string, { id: string; text: string; points: number; at: number }>()
  private events: string[] = []
  private readonly chat: { name: string; text: string }[] = []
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
    const human = this.isHuman(id)
    if (human) this.lastHumanChatAt = now
    if (!human && depth >= MAX_DEPTH) return
    const low = text.toLowerCase()
    const mentioned = [...this.o.talkers].find(([pid, kid]) => pid !== id && mentions(low, kid.handle))
    if (mentioned !== undefined) {
      this.consider({ kind: 'reply', task: `reply to ${who}`, base: human ? 0.95 : 0.5, only: mentioned[0], subject: who, urgent: human, depth }, now)
      return
    }
    if (human && /\b(bots?|бот[аыу]?)\b/i.test(text)) {
      this.consider({ kind: 'reply', task: `reply to ${who}`, base: 0.8, not: id, subject: who, urgent: true, depth }, now)
      return
    }
    this.consider({ kind: 'reply', task: `reply to ${who}`, base: human ? 0.45 : 0.15, not: id, subject: who, depth }, now)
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
    if (this.jobs.length >= MAX_JOBS) return
    if (this.tokens < 1 && !(c.urgent && this.tokens > -1)) return
    const kid = this.pickSpeaker(c, now)
    if (kid === null) return
    const [kidId, k] = kid
    // Direct mentions don't depend on how talkative the kid is.
    const p = c.urgent ? c.base : Math.min(0.95, c.base * (0.4 + k.talk))
    if (this.rand() >= p) return
    this.tokens -= 1
    this.lastSpoke.set(kidId, now)
    this.speak(kidId, k, c, tier, now)
  }

  private pickSpeaker(c: Consider, now: number): [string, Kid] | null {
    const cands: [string, Kid, number][] = []
    for (const [id, kid] of this.o.talkers) {
      if (c.only !== undefined && id !== c.only) continue
      if (c.not !== undefined && id === c.not) continue
      if (this.jobs.some((j) => j.kidId === id)) continue
      const last = this.lastSpoke.get(id) ?? -Infinity
      const cool = (c.urgent ? 5000 : COOLDOWN_MS * (1.5 - kid.talk))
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
      const res = r.bestTimeCs !== null ? fmtTime(r.bestTimeCs) : r.bestProgressF16 > 0 ? `${pct(r.bestProgressF16)}%` : 'no run yet'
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
    const job: Job = { kidId, kind: c.kind, createdAt: now, dueAt: Infinity, mapSeq: this.o.match.getMap().mapSeq, depth: c.depth ?? 0, text: null, done: false }
    this.jobs.push(job)
    const req: ChatRequest = {
      kid,
      lang: this.o.lang,
      mat: this.o.mat,
      kind: c.kind,
      subject: c.subject ?? null,
      ctx: this.context(kidId, c.task, now),
      size: tier === 'full' || tier === 'lite' || tier === 'min' ? tier : 'min',
      maxTokens: tier === 'full' || tier === 'lite' || tier === 'min' ? MAX_TOKENS[tier] : 0,
    }
    // Lull talk has nothing to anchor it, and the model drifts most there: half of it comes from
    // the canned lines (written by the teacher models for the same kids and moments).
    const lull = c.kind === 'idle' || c.kind === 'mods'
    const useModel = this.model !== null && req.maxTokens > 0 && !(lull && this.rand() < LULL_BANK_P)
    void this.produce(req, useModel).then((text) => {
      job.done = true
      if (text === null) return
      job.text = applyQuirks(text, kid.quirks, c.joy === true, this.rand)
      job.dueAt = now + this.typingMs(job.text, c.urgent === true)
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
  private typingMs(text: string, urgent: boolean): number {
    const think = (urgent ? 500 : 900) + this.rand() * 1500
    const type = (text.length / (5 + this.rand() * 4)) * 1000
    return Math.min(7000, Math.max(1200, think + type))
  }

  private deliver(now: number): void {
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i]
      const stale = now - j.createdAt > STALE_MS || (j.mapSeq !== this.o.match.getMap().mapSeq && j.kind !== 'results')
      if (j.done && (j.text === null || stale)) {
        this.jobs.splice(i--, 1)
        continue
      }
      if (j.text === null || now < j.dueAt || now - this.lastBotLineAt < MIN_GAP_MS) continue
      this.jobs.splice(i--, 1)
      this.lastBotLineAt = now
      this.o.post(j.kidId, j.text)
      this.onChat(j.kidId, j.text, now, j.depth + 1)
    }
  }

  /** Lines still being written or waiting for their typing delay. */
  pending(): number {
    return this.jobs.length
  }
}

/** Does the message address this kid (handle, or its first letters before a digit or underscore)? */
export function mentions(lowText: string, handle: string): boolean {
  const h = handle.toLowerCase()
  if (lowText.includes(h)) return true
  const stem = h.split(/[_\d]/)[0]
  return stem.length >= 4 && new RegExp(`(^|[^a-zа-я])${stem}`).test(lowText)
}

