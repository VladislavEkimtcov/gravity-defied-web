// Data for the Cartridge Museum: the catalog built by archive/scripts/build_museum.mjs, and the URLs of
// the files it names (served by server/museumPlugin.ts).
import ALT_CAREER_MRG_URL from '../assets/alt-career.mrg?url'
import LEVELS_MRG_URL from '../assets/levels.mrg?url'

export interface ExhibitStats {
  /** Median ridden length of a track, in file units. */
  length: number
  longest: number
  /** Median height range of a track. */
  height: number
  /** Steepest segment in the pack, degrees. */
  steep: number
  /** Segments steeper than ~63°, per track. */
  spikes: number
  points: number
}

/** A bike and rider: the sprite sheets a mod changed, by part. Parts not listed are the original's. */
export type BikeParts = Partial<Record<'arm' | 'body' | 'leg' | 'engine' | 'fender' | 'helmet' | 'sprites' | 'wheels', string>>

/** What the mods that carried the pack brought along (build_museum.mjs). */
export type AssetTag =
  | 'bike' | 'machine' | 'rider' | 'wheels' | 'garage' | 'splash' | 'logo' | 'backdrop' | 'icon' | 'font'
  | 'music' | 'effects' | 'code' | 'readme'

export interface ExhibitAssetsSummary {
  /** Pictures that are not a mod builder's stock art. */
  images: number
  /** Distinct custom bikes. */
  bikes: number
  sounds: number
  classes: number
  /** Splash or logo for the cartridge's label. */
  label: string | null
  bike: BikeParts | null
  /** How many mods rode that same bike. */
  bikeCount?: number
  /** The sounds the game plays with the pack. */
  play?: { menu?: string; crash?: string; wheelie?: string; finish?: string }
  tags: AssetTag[]
}

export interface Exhibit {
  id: string
  sha: string
  title: string
  aka: string[]
  authors: string[]
  compilers: string[]
  collections: string[]
  downloads: number | null
  year: number | null
  date: string | null
  firstSeen: string
  sites: string[]
  pages: { site: string; url: string }[]
  counts: [number, number, number]
  /** The file to play: the original, or the restored copy when the original does not load. */
  file: string
  /** Set when `file` is a restored copy: the original, which does not load. */
  original: string | null
  /** Set when the original loads but has dead ends: a restored copy. */
  restored: string | null
  fixes: number
  /** Tracks the restored copy mends, and tracks it leaves out because nothing of them could be ridden. */
  mended?: number
  dropped?: number
  /** A mod that kept Codebrew's tracks and changed the looks or sounds. */
  redressed?: boolean
  /** The pack was hidden in its JAR under this name. */
  disguise?: string
  cover: string | null
  covers: string[]
  /** Box art of collections (megapacks) that carried this pack. */
  collectionCovers: { src: string; title: string }[]
  family: string | null
  editions: number
  copies: number
  stats: ExhibitStats
  /** 32 letters a..z: the elevation of the featured track, low to high. */
  profile: string
  featured: string
  leagues: string[][]
  reviews: number
  fame: number
  note: { text: string; by: string | null; verdict: string | null } | null
  halls: string[]
  assets?: ExhibitAssetsSummary
}

export interface Hall {
  id: string
  name: string
  count: number
}

export interface Catalog {
  built: string
  halls: Hall[]
  exhibits: Exhibit[]
}

export interface Review {
  kind: 'release' | 'reply' | 'mention' | 'catalog'
  /** For mentions: the words that matched the pack's name. */
  via: string | null
  forum: string
  thread: string
  url: string | null
  author: string | null
  date: string | null
  when: string | null
  text: string
}

export interface ModAssets {
  midlet: string | null
  vendor: string | null
  version: string | null
  about: string | null
  readme: string | null
  /** The files that hold this mod: often the same one on several sites. */
  found: { site: string; jar: string }[]
  /** `jars`: how many of the archive's JARs have the same file. `src` is null for a picture left out of the museum. */
  images: { name: string; kind: string; w: number | null; h: number | null; src: string | null; jars: number; withheld?: string; barred?: string }[]
  sounds: { name: string; role: 'menu' | 'crash' | 'wheelie' | 'finish' | 'intro' | null; src: string; jars: number }[]
  /** `variant` tells a mod's bikes apart when it has several (one per engine class, or a choice in a menu). */
  bikes: { variant: string; jars: number; parts: BikeParts }[]
  classes: number
}

/** What a repair did to a track: [league, track, repair, track in the restored copy or −1], counted from 0; track −1 is the whole league. */
export type Fix = [number, number, 'finish' | 'start' | 'swapped' | 'points' | 'dropped' | 'league' | 'directory', number]

const base = import.meta.env.BASE_URL

/** The URL of a file the catalog names. */
export function fileUrl(p: string): string {
  if (p === 'src/assets/levels.mrg') return LEVELS_MRG_URL
  if (p === 'src/assets/alt-career.mrg') return ALT_CAREER_MRG_URL
  const enc = (s: string) => s.split('/').map(encodeURIComponent).join('/')
  if (p.startsWith('archive/')) return `${base}museum/files/${enc(p.slice('archive/'.length))}`
  return `${base}museum/${enc(p)}`
}

const cache = new Map<string, Promise<unknown>>()
function load<T>(name: string): Promise<T> {
  let p = cache.get(name)
  if (p === undefined) {
    p = fetch(`${base}museum/${name}`).then((r) => {
      if (!r.ok) throw new Error(`museum/${name}: HTTP ${r.status}`)
      return r.json() as Promise<unknown>
    })
    p.catch(() => cache.delete(name))
    cache.set(name, p)
  }
  return p as Promise<T>
}

export const loadCatalog = (): Promise<Catalog> => load<Catalog>('catalog.json')
export const loadReviews = (): Promise<Record<string, Review[]>> => load('reviews.json')
export const loadAssets = (): Promise<Record<string, ModAssets[]>> => load('assets.json')
export const loadFixes = (): Promise<Record<string, Fix[]>> => load('fixes.json')
/** Every track name, mod metadata/readme and contemporary post of every exhibit, newline-separated: for search. */
export const loadNames = (): Promise<Record<string, string>> => load('names.json')

/** The pack bytes of an exhibit; `restored` picks its restored copy when it has one. */
export async function fetchExhibitPack(e: Exhibit, restored: boolean): Promise<ArrayBuffer> {
  const p = restored && e.restored !== null ? e.restored : e.file
  const r = await fetch(fileUrl(p))
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.arrayBuffer()
}
