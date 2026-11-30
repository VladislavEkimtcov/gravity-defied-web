import { ICONS, type IconName } from './hudIconData.ts'

export type { IconName } from './hudIconData.ts'

const cache = new Map<string, HTMLCanvasElement>()

/** Theme-correct icon canvas, built once per theme with 1×1 fillRects (multi.md §7.7). */
export function getHudIcon(name: IconName, dark: boolean): HTMLCanvasElement {
  const key = `${name}:${dark ? 'd' : 'l'}`
  const hit = cache.get(key)
  if (hit !== undefined) {
    return hit
  }
  const def = ICONS[name]
  const palette = dark ? def.dark : def.light
  const canvas = document.createElement('canvas')
  canvas.width = def.grid[0].length
  canvas.height = def.grid.length
  const ctx = canvas.getContext('2d')
  if (ctx !== null) {
    for (let y = 0; y < def.grid.length; ++y) {
      const row = def.grid[y]
      for (let x = 0; x < row.length; ++x) {
        const color = palette[row[x]]
        if (color !== undefined) {
          ctx.fillStyle = color
          ctx.fillRect(x, y, 1, 1)
        }
      }
    }
  }
  cache.set(key, canvas)
  return canvas
}

export function getHudIconSize(name: IconName): { w: number; h: number } {
  const def = ICONS[name]
  return { w: def.grid[0].length, h: def.grid.length }
}
