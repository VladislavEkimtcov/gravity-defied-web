// The chat kids (kids.json): who each talking bot is, how chatty, and how it types.
import fs from 'node:fs'

export const PERSONAS = ['racer', 'modder', 'rookie', 'veteran', 'hypeman', 'joker'] as const
export type Persona = (typeof PERSONAS)[number]
export type ChatLang = 'ru' | 'en'
/** Riding flavor a kid suits (BotDriver.flavorForBot slots). */
export type Ride = 'safe' | 'speed' | 'stunt' | 'showoff' | 'human' | 'any'

export type Quirks = { lower: boolean; noPeriods: boolean; smile: string | null; capsJoy?: number }
export type Kid = {
  id: string
  lang: ChatLang
  handle: string
  /** What people call the kid in chat besides the handle (lowercase, е for ё). */
  call: string[]
  ride: Ride
  /** 0..1: how readily the director lets this kid speak. */
  talk: number
  persona: Partial<Record<Persona, number>>
  /** The profile the model reads. */
  card: string
  quirks: Quirks
}

/** The riding flavor of each bot slot, in BotDriver.BOT_NAMES order (Rusty safe, Sprocket human...). */
export const RIDE_FOR_SLOT: readonly Ride[] = ['safe', 'human', 'speed', 'stunt', 'showoff', 'any', 'speed']

let cache: Kid[] | null = null

export function loadKids(): Kid[] {
  if (cache === null) {
    const raw = JSON.parse(fs.readFileSync(new URL('./kids.json', import.meta.url), 'utf8')) as { kids: Kid[] }
    cache = raw.kids
  }
  return cache
}

/** Persona weights in PERSONAS order, summing to 1 (the model's persona vector). */
export function personaMix(kid: Kid): number[] {
  const v = PERSONAS.map((p) => kid.persona[p] ?? 0)
  const s = v.reduce((a, b) => a + b, 0) || 1
  return v.map((x) => x / s)
}

/**
 * One distinct kid per bot slot: a kid whose riding style matches the slot when possible,
 * otherwise any unused kid of the language.
 */
export function pickKids(lang: ChatLang, slots: number, rand: () => number = Math.random): Kid[] {
  const pool = loadKids().filter((k) => k.lang === lang)
  const used = new Set<string>()
  const out: Kid[] = []
  for (let i = 0; i < slots; i++) {
    const ride = RIDE_FOR_SLOT[i % RIDE_FOR_SLOT.length]
    const free = pool.filter((k) => !used.has(k.id))
    if (free.length === 0) used.clear()
    const avail = free.length > 0 ? free : pool
    const match = avail.filter((k) => k.ride === ride || ride === 'any')
    const from = match.length > 0 ? match : avail
    const kid = from[Math.floor(rand() * from.length) % from.length]
    used.add(kid.id)
    out.push(kid)
  }
  return out
}
