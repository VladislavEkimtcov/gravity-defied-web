// Shared shapes between the chat director and its backends (line bank, model worker).
import type { MapInfo } from '../../../src/mp/protocol.ts'
import type { ChatLang, Kid } from './kids.ts'

/** Context sizes (ml/chatfmt.py SIZES): the governor shrinks prompts under load. */
export type ContextSize = 'full' | 'lite' | 'min'

/** What the model sees besides its card; same shape as ml/situations.py context(). */
export type ChatContext = {
  map: { track: string; level: number; track_no: number; league: number }
  phase: 'race' | 'results'
  left_s: number
  me: { rank: number; best: string; crashes: number } | null
  standings: [string, string][]
  events: string[]
  chat: [string, string][]
  task: string
}

/** Reaction kinds; also the line bank's buckets (ml/build_linebank.py). */
export type ReactionKind =
  | 'crash' | 'crash_self' | 'finish' | 'finish_self' | 'record' | 'lost_lead' | 'stunt' | 'stunt_self'
  | 'map' | 'results' | 'last_minute' | 'join' | 'leave' | 'reply' | 'idle' | 'mods' | 'banter'

export type ChatRequest = {
  kid: Kid
  lang: ChatLang
  mat: boolean
  kind: ReactionKind
  /** The other player the reaction is about (display name without "Bot "), if any. */
  subject: string | null
  ctx: ChatContext
  size: ContextSize
  maxTokens: number
  /** Answers a human's line (the last one in ctx.chat): goes first, and must be about that line. */
  answer: boolean
  /** Candidate lines to sample (default: by prompt size, chat_worker.py CANDIDATES). */
  candidates?: number
}

export type ChatReply = { text: string; ms: number; tokens: number }

export interface ChatBackend {
  readonly name: string
  /** Resolves null when it has nothing to say. Never rejects. */
  generate(req: ChatRequest): Promise<ChatReply | null>
  close?(): void
}

/** What happened in the match, as the chat director hears it (Match.onChatter). */
export type ChatterEvent =
  | { k: 'map'; map: MapInfo }
  | { k: 'crash'; id: string; pct: number }
  | { k: 'finish'; id: string; timeCs: number; personalBest: boolean; tookLeadFrom: string | null; record: boolean }
  | { k: 'record'; id: string; timeCs: number; prevCs: number | null }
  /** A combo grew; `combo` identifies it (the director reacts once it ends). */
  | { k: 'stunt'; id: string; combo: string; text: string; points: number }
  | { k: 'stuntMinute'; id: string; text: string; points: number }
  | { k: 'results'; winnerId: string | null; stuntWinnerId: string | null; stuntPoints: number }
  | { k: 'join'; id: string }
  | { k: 'leave'; id: string }
