// A multiplayer mode is two separate choices: the goal (who wins) and the road (what is ridden).
//
// The rules of each goal live on the server (server/Match.ts); the road is made by LevelLoader, and by the
// server's road builders for 'markov' and 'ai'. This file only says which choices exist and go together.

/**
 * 'time-attack': fastest to the first finish flag. 'furthest': whoever gets furthest along the road, from
 * checkpoint to checkpoint. 'battle-royale': the same, with a knockout at every new track the lead reaches.
 */
export const GOALS = ['time-attack', 'furthest', 'battle-royale'] as const
export type Goal = (typeof GOALS)[number]

/**
 * 'track': one track, which ends at its flag. 'next-tracks': the pack's tracks from there on, joined into one
 * road. 'markov' and 'ai': one track, and past it endless road the server builds and sends out.
 */
export const ROADS = ['track', 'next-tracks', 'markov', 'ai'] as const
export type RoadKind = (typeof ROADS)[number]

export type Mode = { goal: Goal; road: RoadKind }

/** The roads each goal can be played on; the first is its default. */
export const ROADS_FOR: Record<Goal, readonly RoadKind[]> = {
  'time-attack': ROADS,
  furthest: ['next-tracks'],
  'battle-royale': ['next-tracks'],
}

export function isGoal(x: unknown): x is Goal {
  return (GOALS as readonly unknown[]).includes(x)
}

export function isRoadKind(x: unknown): x is RoadKind {
  return (ROADS as readonly unknown[]).includes(x)
}

/** The nearest mode that can be played: unknown goals are time attack, and a road the goal can't use is its default. */
export function modeOf(o: { goal?: unknown; road?: unknown }): Mode {
  const goal = isGoal(o.goal) ? o.goal : 'time-attack'
  const roads = ROADS_FOR[goal]
  return { goal, road: isRoadKind(o.road) && roads.includes(o.road) ? o.road : roads[0] }
}

/** A mode as it goes in configs and messages: plain time attack on one track is left out. */
export function modeFields(o: { goal?: unknown; road?: unknown }): Partial<Mode> {
  const { goal, road } = modeOf(o)
  return { ...(goal !== 'time-attack' ? { goal } : {}), ...(road !== 'track' ? { road } : {}) }
}

/** Whether a received message names a mode this version knows (absent fields mean the defaults). */
export function isModeValid(o: { goal?: unknown; road?: unknown }): boolean {
  const { goal, road } = modeOf(o)
  return (o.goal === undefined || o.goal === goal) && (o.road === undefined || o.road === road)
}

/** The road to use when this machine can't build the wanted one: the pack's next tracks. */
export function roadOrFallback(road: RoadKind, canBuild: (road: RoadKind) => boolean): RoadKind {
  return isBuiltRoad(road) && !canBuild(road) ? 'next-tracks' : road
}

/** Road that the server builds and sends out as it goes. */
export function isBuiltRoad(road: RoadKind): boolean {
  return road === 'markov' || road === 'ai'
}

/** Riders go from checkpoint to checkpoint: falling costs only the way back to the last one, and nobody ever finishes. */
export function ridesCheckpoints(mode: Mode): boolean {
  return mode.goal !== 'time-attack'
}

/** The first finish flag counts, but the road, in rainbow colors, goes on past it. */
export function goesPastFinish(mode: Mode): boolean {
  return !ridesCheckpoints(mode) && mode.road !== 'track'
}

/** The one setting ("After finish") that goal and road used to share, for host settings saved back then. */
export function modeFromAfterFinish(x: unknown): Mode | null {
  switch (x) {
    case 'vanilla':
      return { goal: 'time-attack', road: 'track' }
    case 'rainbow-next':
      return { goal: 'time-attack', road: 'next-tracks' }
    case 'rainbow-markov':
      return { goal: 'time-attack', road: 'markov' }
    case 'rainbow-ai':
      return { goal: 'time-attack', road: 'ai' }
    case 'career-runner':
      return { goal: 'battle-royale', road: 'next-tracks' }
    default:
      return null
  }
}
