/**
 * The game engine in the editor's loop: the game's own loader validates packs, and its physics checks
 * that the rider survives the start. Runs in the browser and in Node (tests, archive scripts).
 */
import { GamePhysics } from '../GamePhysics.ts'
import { LevelLoader } from '../LevelLoader.ts'
import { FileStream } from '../utils/FileStream.ts'
import { ENGINE_SCALE, type Issue, type Track, singleTrackPack, trackIssues } from './mrg.ts'

export type SpawnOutcome = 'ok' | 'crash' | 'fell'

export interface SpawnResult {
  /** With the 3D view on (the game's default). */
  perspective: SpawnOutcome
  /** With the 3D view off. */
  flat: SpawnOutcome
}

const SPAWN_STEPS = 60
const CRASH_WINDOW = 40

function copy(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer
}

/** The game's verdict on a pack: null if it loads, else the game's own error message. */
export function validatePack(bytes: Uint8Array): string | null {
  try {
    const loader = new LevelLoader(new FileStream(copy(bytes)))
    loader.loadFromBuffer(copy(bytes))
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

function runIdle(loader: LevelLoader, physics: GamePhysics, perspective: boolean): SpawnOutcome {
  const saved = LevelLoader.isEnabledPerspective
  LevelLoader.isEnabledPerspective = perspective
  try {
    physics.resetSmth(true)
    for (let i = 0; i < SPAWN_STEPS; ++i) {
      physics.setInputDirection(0, 0)
      const r = physics.updatePhysics()
      if (r === 3 || r === 5) return i < CRASH_WINDOW ? 'crash' : 'ok'
    }
    const level = loader.gameLevel
    if (level === null) return 'ok'
    const x = physics.bikeParts[0].motoComponents[5].xF16 >> 1
    const wheelY = Math.min(physics.bikeParts[1].motoComponents[5].yF16, physics.bikeParts[2].motoComponents[5].yF16) >> 1
    return wheelY < level.surfaceYAtLevelX(x) - 30 * ENGINE_SCALE ? 'fell' : 'ok'
  } finally {
    LevelLoader.isEnabledPerspective = saved
  }
}

/** Rides the first 60 physics steps of the track with no input, under both 3D settings. Null if the game can't load it. */
export function spawnTest(t: Track): SpawnResult | null {
  let bytes: Uint8Array
  try {
    bytes = singleTrackPack(t)
  } catch {
    return null
  }
  try {
    const loader = new LevelLoader(new FileStream(copy(bytes)))
    const physics = new GamePhysics(loader, 'sim')
    physics.setMode(1)
    physics.setMotoLeague(0)
    return { perspective: runIdle(loader, physics, true), flat: runIdle(loader, physics, false) }
  } catch {
    return null
  }
}

const START_KINDS = new Set(['start-in-ground', 'start-low', 'start-high'])
const cache = new WeakMap<Track, Issue[]>()

/**
 * Problems with the physics check: when the game can ride the track, its spawn verdict replaces the
 * start-height estimates (which have false alarms on slopes). Cached per track object: the editor
 * replaces a track object whenever it changes.
 */
export function checkedIssues(t: Track): Issue[] {
  const hit = cache.get(t)
  if (hit !== undefined) return hit
  let issues = trackIssues(t)
  if (!issues.some((i) => i.severity === 'error' && !START_KINDS.has(i.kind))) {
    const r = spawnTest(t)
    if (r !== null) {
      const high = issues.find((i) => i.kind === 'start-high')
      issues = issues.filter((i) => !START_KINDS.has(i.kind))
      const bad = (o: SpawnOutcome) => o !== 'ok'
      if (bad(r.perspective) || bad(r.flat)) {
        const fell = r.perspective === 'fell' || r.flat === 'fell'
        const when = bad(r.perspective) && bad(r.flat) ? '' : bad(r.perspective) ? ' with the 3D view on (the default)' : ' with the 3D view off'
        issues.push({
          kind: 'spawn-crash',
          severity: 'error',
          fix: 'start',
          message: fell ? `The rider falls through the ground at the start${when}.` : `The rider crashes at the start${when}.`,
        })
      } else if (high !== undefined) {
        issues.push(high)
      }
    }
  }
  cache.set(t, issues)
  return issues
}
