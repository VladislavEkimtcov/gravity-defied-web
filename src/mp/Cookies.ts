// Small cookie helpers for multiplayer preferences (multi.md §7.1).
import { isGoal, isRoadKind, modeFromAfterFinish, type Goal, type RoadKind } from './modes.ts'
import { MAX_BOTS, PLAYER_NAME_MAX, SERVER_NAME_MAX, DEFAULT_TIME_LIMIT_INDEX, TIME_LIMIT_OPTIONS_S, sanitizeName, type BotMode, type BotTalk } from './protocol.ts'

export const COOKIE_NAME = 'gd_mp_name'
export const COOKIE_SERVER = 'gd_mp_server'
export const COOKIE_HOST = 'gd_mp_host'
const CLIENT_ID_KEY = 'gd_mp_client'

export function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim())
      } catch {
        return null
      }
    }
  }
  return null
}

export function setCookie(name: string, value: string, days = 365): void {
  if (typeof document === 'undefined') return
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; SameSite=Lax; max-age=${Math.round(days * 86400)}`
}

export function getPlayerName(): string {
  const stored = getCookie(COOKIE_NAME)
  if (stored !== null) return sanitizeName(stored, PLAYER_NAME_MAX, 'Rider')
  const name = `Rider${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`
  setCookie(COOKIE_NAME, name)
  return name
}

export function setPlayerName(name: string): void {
  setCookie(COOKIE_NAME, sanitizeName(name, PLAYER_NAME_MAX, 'Rider'))
}

export function getServerName(playerName: string): string {
  const stored = getCookie(COOKIE_SERVER)
  return sanitizeName(stored ?? `${playerName}'s game`, SERVER_NAME_MAX, 'LAN game')
}

export function setServerName(name: string): void {
  setCookie(COOKIE_SERVER, sanitizeName(name, SERVER_NAME_MAX, 'LAN game'))
}

export type HostPrefs = {
  timeIdx: number
  bots: number
  level: number
  track: number
  league: number
  botMode?: BotMode
  goal: Goal
  /** The road last picked; the goal may not be able to use it (modeOf). */
  road: RoadKind
  botTalk?: BotTalk
  botSwear?: boolean
}

export function getHostPrefs(): HostPrefs {
  const def: HostPrefs = { timeIdx: DEFAULT_TIME_LIMIT_INDEX, bots: 0, level: 0, track: 0, league: 0, botMode: 'classic', goal: 'time-attack', road: 'track', botTalk: 'ru', botSwear: false }
  const raw = getCookie(COOKIE_HOST)
  if (raw === null) return def
  try {
    const o = JSON.parse(raw) as Partial<HostPrefs> & { afterFinish?: unknown }
    const old = modeFromAfterFinish(o.afterFinish)
    const int = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : d)
    return {
      timeIdx: int(o.timeIdx, 0, TIME_LIMIT_OPTIONS_S.length - 1, def.timeIdx),
      bots: int(o.bots, 0, MAX_BOTS, 0),
      level: int(o.level, 0, 2, 0),
      track: int(o.track, 0, 10000, 0),
      league: int(o.league, 0, 3, 0),
      botMode: o.botMode === 'neural' ? 'neural' : 'classic',
      goal: isGoal(o.goal) ? o.goal : (old?.goal ?? def.goal),
      road: isRoadKind(o.road) ? o.road : (old?.road ?? def.road),
      botTalk: o.botTalk === 'off' || o.botTalk === 'en' ? o.botTalk : 'ru',
      botSwear: o.botSwear === true,
    }
  } catch {
    return def
  }
}

export function setHostPrefs(p: HostPrefs): void {
  setCookie(COOKIE_HOST, JSON.stringify(p))
}

/** One id per tab (sessionStorage), so two tabs count as two players. */
export function getClientId(): string {
  try {
    const existing = sessionStorage.getItem(CLIENT_ID_KEY)
    if (existing !== null && /^[A-Za-z0-9_-]{1,64}$/.test(existing)) return existing
    const bytes = new Uint8Array(12)
    crypto.getRandomValues(bytes)
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    sessionStorage.setItem(CLIENT_ID_KEY, id)
    return id
  } catch {
    return `t${Math.floor(Math.random() * 1e12).toString(16)}`
  }
}
