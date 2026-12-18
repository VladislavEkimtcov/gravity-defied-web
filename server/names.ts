/** Appends " 2", " 3", … until `name` is not in `taken` (multi.md §6.5). */
export function uniqueName(name: string, taken: Iterable<string>, maxLen = 12): string {
  const set = new Set(taken)
  if (!set.has(name)) return name
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`
    const candidate = name.slice(0, Math.max(1, maxLen - suffix.length)).trimEnd() + suffix
    if (!set.has(candidate)) return candidate
  }
}

function circularDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/** Maps bot skill in [0, 1] to a ghost hue: cool blue/green (0) → yellow/orange → red (1). */
export function hueForSkill(skill: number): number {
  const s = Math.max(0, Math.min(1, skill))
  return Math.round(205 * (1 - s))
}

/** Picks the hue (of 12 golden-angle candidates) farthest from every existing hue. */
export function assignHue(existing: readonly number[], seed = Math.floor(Math.random() * 360)): number {
  let best = Math.round(seed) % 360
  let bestDist = -1
  for (let k = 0; k < 12; k++) {
    const candidate = Math.round((seed + k * 137.508) % 360) % 360
    let minDist = 360
    for (const h of existing) minDist = Math.min(minDist, circularDistance(candidate, h))
    if (minDist > bestDist) {
      bestDist = minDist
      best = candidate
    }
  }
  return best
}
