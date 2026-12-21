// What a kid may say: swearing (host setting), slurs (never), length, emoji; then the kid's
// typing habits. Mirrors ml/profanity.py (word-start root match over profanity.json).
import fs from 'node:fs'
import { CHAT_MESSAGE_MAX } from '../../../src/mp/protocol.ts'
import type { Quirks } from './kids.ts'

type Lists = { mat: string[]; matExceptions: string[]; never: string[] }
const lists = JSON.parse(fs.readFileSync(new URL('./profanity.json', import.meta.url), 'utf8')) as Lists
const WORD = /[a-zа-я]+/g
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]|\u{FE0F}/gu
/** Scripts other than Latin and Cyrillic (the model leaks Chinese now and then). Mirrors ml/profanity.py. */
const FOREIGN = /[\u0590-\u08FF\u0E00-\u0FFF\u1100-\u11FF\u2E80-\u9FFF\uA000-\uD7FF\uF900-\uFAFF\uFF00-\uFFEF]/u
/** The same word four times in a row (six for 1–2 letter words, so "го го го го" passes): a generation loop. */
const LOOP = /(?<![\p{L}\d])([\p{L}\d]{3,})(?:[^\p{L}\d]+\1(?![\p{L}\d])){3,}|(?<![\p{L}\d])([\p{L}\d]+)(?:[^\p{L}\d]+\2(?![\p{L}\d])){5,}/iu

function words(text: string): string[] {
  return text.toLowerCase().replaceAll('ё', 'е').match(WORD) ?? []
}

function hits(text: string, roots: string[]): boolean {
  const ws = words(text)
  for (const w of ws) {
    if (lists.matExceptions.some((x) => w.startsWith(x))) continue
    if (roots.some((r) => !r.includes(' ') && w.startsWith(r))) return true
  }
  const joined = ' ' + ws.join(' ')
  return roots.some((r) => r.includes(' ') && joined.includes(' ' + r))
}

export function hasMat(text: string): boolean {
  return hits(text, lists.mat)
}

export function hasNever(text: string): boolean {
  return hits(text, lists.never)
}

/** One clean line, or null when it must not be said. */
export function screen(text: string, matAllowed: boolean): string | null {
  let t = text.replace(EMOJI, '').replace(/\s+/g, ' ').trim()
  // Models sometimes prefix their own name or wrap the line in quotes.
  t = t.replace(/^["«']+|["»']+$/g, '').trim()
  if (t.length === 0 || hasNever(t) || (!matAllowed && hasMat(t)) || FOREIGN.test(t) || LOOP.test(t)) return null
  if (t.length > CHAT_MESSAGE_MAX) t = t.slice(0, CHAT_MESSAGE_MAX).replace(/\s+\S*$/, '')
  return t.length > 0 ? t : null
}

/** Applies a kid's typing habits. `joy` marks a moment worth shouting about. */
export function applyQuirks(text: string, q: Quirks, joy: boolean, rand: () => number = Math.random): string {
  let t = text
  if (joy && q.capsJoy !== undefined && rand() < q.capsJoy) return t.toUpperCase()
  if (q.lower) t = t.toLowerCase()
  if (q.noPeriods) t = t.replace(/(?<!\.)\.$/, '')
  if (q.smile !== null && rand() < 0.2 && !/[)(:;^xD]$/.test(t)) t = `${t}${q.smile.startsWith(')') ? '' : ' '}${q.smile}`
  return t
}
