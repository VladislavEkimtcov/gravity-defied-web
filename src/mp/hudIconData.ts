// Pixel grids and palettes for the multiplayer HUD icons (multi.md §9). DOM-free so the
// Node preview script (scripts/render_mp_icons.mjs) can import it.
// '.' is transparent; each string is one pixel row.

export type IconName = 'stopwatch' | 'hourglass' | 'flagDown0' | 'flagDown1' | 'flagDown2'

export type IconDef = {
  grid: string[]
  light: Record<string, string>
  dark: Record<string, string>
}

const STOPWATCH_GRID = [
  '...MKKKM...',
  '.....K....K',
  '..MKKKKKMK.',
  '.MKWWWWWKM.',
  'MKWWWKWWWKM',
  'KWWWWKWDWWK',
  'KWWWWKDWWWK',
  'KWLWWKWWLWK',
  'KWWWWWWWWSK',
  'KWWWWWWWSSK',
  'MKWWWLWSSKM',
  '.MKWWWSSKM.',
  '..MKKKKKM..',
]

const HOURGLASS_GRID = [
  '.KKKKKKK.',
  'K1234542K',
  '.KKKKKKK.',
  '.KWWWWWK.',
  '.KyYYYYK.',
  '.LKyYYKL.',
  '..LKYKL..',
  '.LKWYWKL.',
  '.KWyYYWK.',
  '.KyYYYYK.',
  '.KKKKKKK.',
  'K1234542K',
  '.KKKKKKK.',
]

const FLAG_DOWN_GRIDS = [
  ['ade.........', 'bfnppmmdje..', 'bnggllllliod', 'bhkhlllbmje.', 'bfghicjk....', 'abcde.......'],
  ['adw.........', 'bfnppfdwr...', 'bhrrllllbdu.', 'bhrhllllbpsv', 'bfrhlstu....', 'abqde.......'],
  ['adw.........', 'bfhspzzxzzdw', 'bhgrllllipAu', 'byrhlllzu...', 'bfrhiqu.....', 'abxdu.......'],
]

const NEUTRAL_LIGHT = { K: '#020202', D: '#2e2e2e', M: '#626262', L: '#9e9e9e', S: '#bebebe', W: '#fefefe' }
const NEUTRAL_DARK = { K: '#ebf0f6', D: '#c8ced6', M: '#8c949e', L: '#5c646e', S: '#2a3038', W: '#1c2027' }
const GOLD = { '1': '#ae8616', '2': '#be9a1e', '3': '#ceaa1e', '4': '#d6ba1e', '5': '#dece22', Y: '#dece22', y: '#ae8616' }

const FLAG_PALETTE: Record<string, string> = {
  a: '#62222c', b: '#822232', c: '#8a4250', d: '#929292', e: '#d2d2d2', f: '#b64a5a', g: '#e6bec4', h: '#c66e80',
  i: '#a22a3e', j: '#aeaeae', k: '#f2eaee', l: '#aa2e46', m: '#9a666c', n: '#c26272', o: '#7e3a48', p: '#8a3e4c',
  q: '#864654', r: '#eaced6', s: '#8a4e58', t: '#b68e94', u: '#c2c2c2', v: '#6e6e6e', w: '#bebebe', x: '#924a58',
  y: '#ce8a98', z: '#965664', A: '#9a9a9a',
}

export const ICONS: Record<IconName, IconDef> = {
  stopwatch: { grid: STOPWATCH_GRID, light: NEUTRAL_LIGHT, dark: NEUTRAL_DARK },
  hourglass: {
    grid: HOURGLASS_GRID,
    light: { K: NEUTRAL_LIGHT.K, L: NEUTRAL_LIGHT.L, W: NEUTRAL_LIGHT.W, ...GOLD },
    dark: { K: NEUTRAL_DARK.K, L: NEUTRAL_DARK.L, W: NEUTRAL_DARK.W, ...GOLD },
  },
  flagDown0: { grid: FLAG_DOWN_GRIDS[0], light: FLAG_PALETTE, dark: FLAG_PALETTE },
  flagDown1: { grid: FLAG_DOWN_GRIDS[1], light: FLAG_PALETTE, dark: FLAG_PALETTE },
  flagDown2: { grid: FLAG_DOWN_GRIDS[2], light: FLAG_PALETTE, dark: FLAG_PALETTE },
}

/** Flag frame order indexed by `FlagAnimation.time >> 16` (same cadence as the start flag). */
export const FLAG_DOWN_SEQUENCE: readonly IconName[] = ['flagDown2', 'flagDown0', 'flagDown1', 'flagDown0']
