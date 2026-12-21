// Canned lines (lines.json, built by ml/build_linebank.py): what kids say without the model.
import fs from 'node:fs'
import { screen } from './filter.ts'
import type { ChatLang, Kid, Persona } from './kids.ts'
import type { ChatBackend, ChatReply, ChatRequest, ReactionKind } from './types.ts'

type Line = { p: Persona | null; t: string }
type Bank = Record<ChatLang, Partial<Record<ReactionKind, Line[]>>>

/** When a kind has no lines of its own, borrow from these. */
const FALLBACK: Partial<Record<ReactionKind, ReactionKind>> = {
  crash_self: 'crash',
  finish_self: 'finish',
  stunt_self: 'stunt',
  lost_lead: 'banter',
  record: 'finish',
  banter: 'reply',
}
const RECENT_MAX = 60

export class LineBank implements ChatBackend {
  readonly name = 'lines'
  private readonly bank: Bank
  private readonly recent: string[] = []
  private readonly rand: () => number

  constructor(rand: () => number = Math.random, bank?: Bank) {
    this.rand = rand
    this.bank = bank ?? (JSON.parse(fs.readFileSync(new URL('./lines.json', import.meta.url), 'utf8')) as Bank)
  }

  pick(kid: Kid, lang: ChatLang, kind: ReactionKind, subject: string | null, track: string, ok: (t: string) => boolean): string | null {
    let k: ReactionKind | undefined = kind
    for (let hops = 0; k !== undefined && hops < 3; hops++, k = FALLBACK[k]) {
      const lines = (this.bank[lang][k] ?? []).filter((l) => (subject !== null || !l.t.includes('{who}')) && !this.recent.includes(l.t))
      if (lines.length === 0) continue
      const w = lines.map((l) => (l.p === null ? 0.5 : (kid.persona[l.p] ?? 0) + 0.1))
      let r = this.rand() * w.reduce((a, b) => a + b, 0)
      let i = 0
      while (i < lines.length - 1 && r >= w[i]) r -= w[i++]
      const line = lines[i]
      const text = line.t.replaceAll('{who}', subject ?? '').replaceAll('{map}', track)
      if (!ok(text)) continue
      this.recent.push(line.t)
      if (this.recent.length > RECENT_MAX) this.recent.shift()
      return text
    }
    return null
  }

  async generate(req: ChatRequest): Promise<ChatReply | null> {
    const text = this.pick(req.kid, req.lang, req.kind, req.subject, req.ctx.map.track, (t) => screen(t, req.mat) !== null)
    return text === null ? null : { text, ms: 0, tokens: 0 }
  }
}
