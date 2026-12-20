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

export interface ExhibitAssetsSummary {
  images: number
  skins: number
  sounds: number
  classes: number
  label: string | null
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
  site: string
  midlet: string | null
  jar: string
  images: { name: string; kind: string; w: number | null; h: number | null; src: string }[]
  sounds: string[]
  classes: number
}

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
/** Every track name of every exhibit, newline-separated: for search. */
export const loadNames = (): Promise<Record<string, string>> => load('names.json')

/** The pack bytes of an exhibit; `restored` picks its restored copy when it has one. */
export async function fetchExhibitPack(e: Exhibit, restored: boolean): Promise<ArrayBuffer> {
  const p = restored && e.restored !== null ? e.restored : e.file
  const r = await fetch(fileUrl(p))
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.arrayBuffer()
}
