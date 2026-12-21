/** Convert HSL (hue 0..360, sat 0..1, light 0..1) to 0..255 RGB tuple. */
export function hslToRgb(hue: number, sat: number, light: number): [number, number, number] {
  const h = (((hue % 360) + 360) % 360) / 60
  const c = (1 - Math.abs(2 * light - 1)) * sat
  const x = c * (1 - Math.abs((h % 2) - 1))
  const m = light - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (h < 1) {
    r = c
    g = x
  } else if (h < 2) {
    r = x
    g = c
  } else if (h < 3) {
    g = c
    b = x
  } else if (h < 4) {
    g = x
    b = c
  } else if (h < 5) {
    r = x
    b = c
  } else {
    r = c
    b = x
  }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

/**
 * Rainbow Road - AI builder: color for how hard a stretch of road is (0 = easy, 100 = hardest the
 * server serves), green through yellow to red.
 */
export function difficultyRgb(difficulty: number, dark: boolean): [number, number, number] {
  const t = Math.max(0, Math.min(100, difficulty)) / 100
  return hslToRgb(120 * (1 - t), 0.85, dark ? 0.6 : 0.42)
}

/** Shimmering rainbow RGB color for a given spatial index and theme brightness. */
export function rainbowRgb(index: number, dark: boolean, nowMs = performance.now(), stepDeg = 18, speedDegPerMs = 0.25): [number, number, number] {
  const hue = index * stepDeg - nowMs * speedDegPerMs
  return hslToRgb(hue, 0.92, dark ? 0.64 : 0.46)
}

