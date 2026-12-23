/** Finding cartridges: the museum's halls, search words, filters and sort orders. No DOM, so tests can run it. */
import type { AssetTag, Exhibit } from './catalog.ts'

export const total = (e: Exhibit): number => e.counts[0] + e.counts[1] + e.counts[2]

export type Filter = AssetTag | 'cover' | 'reviews' | 'restored' | 'redressed'
/** The filter buttons, by group. */
export const FILTERS: { name: string; filters: [Filter, string][] }[] = [
  { name: 'Ride', filters: [['machine', 'Custom bike'], ['rider', 'Custom rider'], ['wheels', 'Custom wheels & flags'], ['garage', 'Several bikes']] },
  { name: 'Screens', filters: [['splash', 'Splash screen'], ['logo', 'Logo'], ['backdrop', 'Menu backdrop'], ['icon', 'Icon']] },
  { name: 'Sound', filters: [['music', 'Menu music'], ['effects', 'Crash & finish sounds']] },
  { name: 'Papers', filters: [['cover', 'Box art'], ['readme', 'Readme'], ['reviews', 'Forum posts'], ['code', 'New game code'], ['restored', 'Restored'], ['redressed', 'Original tracks, new look']] },
]

export function has(e: Exhibit, f: Filter): boolean {
  switch (f) {
    case 'cover':
      return e.cover !== null || e.collectionCovers.length > 0
    case 'reviews':
      return e.reviews > 0
    case 'restored':
      return e.restored !== null || e.original !== null
    case 'redressed':
      return e.redressed === true
    default:
      return e.assets?.tags.includes(f) ?? false
  }
}

export const SIZES: [string, string, (tracks: number) => boolean][] = [
  ['', 'Any size', () => true],
  ['s', 'Up to 30 tracks', (n) => n <= 30],
  ['m', '31–100 tracks', (n) => n > 30 && n <= 100],
  ['l', '101–299 tracks', (n) => n > 100 && n < 300],
  ['xl', '300 tracks or more', (n) => n >= 300],
]

export type SortKey = 'fame' | 'oldest' | 'newest' | 'most' | 'fewest' | 'steep' | 'talked' | 'art' | 'bikes' | 'title'
export const SORTS: [SortKey, string][] = [
  ['fame', 'Most recognised'],
  ['oldest', 'Oldest first'],
  ['newest', 'Newest first'],
  ['most', 'Most tracks'],
  ['fewest', 'Fewest tracks'],
  ['steep', 'Steepest'],
  ['talked', 'Most talked about'],
  ['art', 'Most artwork'],
  ['bikes', 'Most bikes'],
  ['title', 'Title A–Z'],
]

const date = (e: Exhibit, undated: number) => e.date ?? String(e.year ?? undated)
const COMPARE: Record<SortKey, (a: Exhibit, b: Exhibit) => number> = {
  fame: (a, b) => b.fame - a.fame,
  oldest: (a, b) => date(a, 9999).localeCompare(date(b, 9999)),
  newest: (a, b) => date(b, 0).localeCompare(date(a, 0)),
  most: (a, b) => total(b) - total(a),
  fewest: (a, b) => total(a) - total(b),
  steep: (a, b) => b.stats.steep - a.stats.steep || b.stats.spikes - a.stats.spikes,
  talked: (a, b) => b.reviews - a.reviews,
  art: (a, b) => (b.assets?.images ?? 0) - (a.assets?.images ?? 0),
  bikes: (a, b) => (b.assets?.bikes ?? 0) - (a.assets?.bikes ?? 0),
  title: (a, b) => a.title.localeCompare(b.title, 'ru'),
}

/** Words that find an exhibit by what it holds. */
const WORDS: Record<Filter, string> = {
  bike: 'custom skin',
  machine: 'custom bike skin motorcycle',
  rider: 'custom rider skin driver',
  wheels: 'custom wheels flags',
  garage: 'several bikes garage',
  splash: 'splash screen',
  logo: 'logo',
  backdrop: 'menu backdrop background',
  icon: 'icon',
  font: 'font',
  music: 'music midi tune sound',
  effects: 'sounds effects midi',
  code: 'code mod',
  readme: 'readme',
  cover: 'box art cover',
  reviews: 'forum posts',
  restored: 'restored repaired fixed',
  redressed: 'original tracks redressed',
}

const fold = (s: string) => s.toLowerCase().replace(/ё/g, 'е')
export const termsOf = (query: string): string[] => fold(query).split(/\s+/).filter(Boolean)

/** `names`: the exhibit's entry in names.json (track names, mod metadata/readme, contemporary posts), once loaded. */
function haystack(e: Exhibit, names: string): string {
  const words = (Object.keys(WORDS) as Filter[]).filter((f) => has(e, f)).map((f) => WORDS[f])
  return fold([e.title, ...e.aka, ...e.authors, ...e.compilers, ...e.collections, ...e.sites, String(e.year ?? ''), e.featured, e.note?.text ?? '', ...e.leagues.flat(), ...words, names].join('\n'))
}

export interface Query {
  hall: string
  /** Words to search for: a search looks in every hall. */
  terms: string[]
  filters: ReadonlySet<Filter>
  site: string
  year: string
  size: string
  sort: SortKey
}

export function find(exhibits: Exhibit[], q: Query, names: Record<string, string> | null): Exhibit[] {
  const fits = SIZES.find(([id]) => id === q.size)?.[2] ?? (() => true)
  const found = exhibits.filter((e) => {
    if (q.terms.length === 0 && q.hall !== 'all' && !e.halls.includes(q.hall)) return false
    if (q.site !== '' && !e.sites.includes(q.site)) return false
    if (q.year !== '' && String(e.year ?? 'undated') !== q.year) return false
    if (!fits(total(e))) return false
    for (const f of q.filters) if (!has(e, f)) return false
    if (q.terms.length === 0) return true
    const hay = haystack(e, names?.[e.id] ?? '')
    return q.terms.every((t) => hay.includes(t))
  })
  // A title that holds every word comes first in a search.
  const titled = (e: Exhibit) => (q.terms.length > 0 && q.sort === 'fame' && q.terms.every((t) => fold(e.title).includes(t)) ? 0 : 1)
  return found.sort((a, b) => titled(a) - titled(b) || COMPARE[q.sort](a, b) || b.fame - a.fame || a.title.localeCompare(b.title))
}
