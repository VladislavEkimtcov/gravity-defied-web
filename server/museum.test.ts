// The Cartridge Museum's data (public/museum), the files it names, and its search.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { find, has, termsOf, type Query } from '../src/museum/facets.ts'
import type { Catalog, Fix, ModAssets } from '../src/museum/catalog.ts'
import { nameDecoder } from '../src/museum/trackNames.ts'
import { decodeBytes, parsePack } from '../src/editor/mrg.ts'
import { redact } from '../archive/scripts/redact.mjs'
import { museumFiles } from './museumPlugin.ts'
import { repoRoot } from './testUtil.ts'

const read = <T>(name: string): T => JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/museum', name), 'utf8')) as T
const catalog = read<Catalog>('catalog.json')
const assets = read<Record<string, ModAssets[]>>('assets.json')
const fixes = read<Record<string, Fix[]>>('fixes.json')
const names = read<Record<string, string>>('names.json')
const all: Query = { hall: 'all', terms: [], filters: new Set(), site: '', year: '', size: '', sort: 'fame' }

test('every file the museum names is in the archive', () => {
  const files = museumFiles(repoRoot)
  assert.ok(files.length > 3000)
  assert.deepEqual(files.filter((f) => !fs.existsSync(path.join(repoRoot, f))), [])
})

test('exhibits have distinct ids, and halls count what they hold', () => {
  assert.equal(new Set(catalog.exhibits.map((e) => e.id)).size, catalog.exhibits.length)
  for (const hall of catalog.halls) assert.equal(find(catalog.exhibits, { ...all, hall: hall.id }, null).length, hall.count, hall.id)
})

test('titles and authors are plain text, not HTML codes', () => {
  for (const e of catalog.exhibits) for (const s of [e.title, ...e.authors]) assert.doesNotMatch(s, /&(#\d+|quot|amp|lt|gt);/, e.id)
})

test('repairs point at tracks of both copies', () => {
  let checked = 0
  for (const e of catalog.exhibits) {
    const list = fixes[e.id]
    if (list === undefined) continue
    const restored = parsePack(new Uint8Array(fs.readFileSync(path.join(repoRoot, e.original !== null ? e.file : e.restored!)))).pack.levels
    for (const [league, track, kind, now] of list) {
      if (track < 0) continue
      assert.equal(now < 0, kind === 'dropped', e.id)
      if (now >= 0) assert.ok(now < restored[league].length, `${e.id}: ${league}/${now}`)
      ++checked
    }
  }
  assert.ok(checked > 1000)
})

test('nothing withheld is served', () => {
  for (const mods of Object.values(assets)) for (const m of mods) for (const i of m.images) if (i.withheld) assert.equal(i.src, null)
})

test('contact numbers are masked in the names the build writes', () => {
  assert.equal(redact('uin 123456789'), 'uin [number]')
  assert.equal(redact('ICQ: 123-456-789'), 'ICQ: [number]')
  assert.equal(redact('Quinta 12345'), 'Quinta 12345')
})

test('no track is longer than the game can hold', () => {
  for (const e of catalog.exhibits) assert.ok(e.stats.longest < 2 ** 18, `${e.id}: ${e.stats.longest}`)
})

test('notes own up to NSDAP and sexual imagery, with the right tally', () => {
  const written = JSON.parse(fs.readFileSync(path.join(repoRoot, 'archive/museum/reflections.json'), 'utf8')) as Record<string, { note: string; imagery?: string }>
  const tagged = Object.keys(written).filter((id) => written[id].imagery === 'nsdap')
  const nude = Object.keys(assets).filter((id) => assets[id].some((m) => m.images.some((i) => i.withheld === 'nude' || i.barred === 'nude')))
  const counts = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
  for (const id of tagged) assert.match(written[id].note, /NSDAP/, id)
  for (const [ids, name] of [[tagged, 'NSDAP imagery'], [nude, 'sexual imagery']] as const) {
    assert.ok(ids.length > 1, name)
    const line = `It is one of only ${counts[ids.length] ?? ids.length} packs in the museum, out of ${catalog.exhibits.length.toLocaleString('en-US')}, that carry ${name}.`
    const said = catalog.exhibits.filter((e) => e.note?.text.includes(`that carry ${name}.`))
    assert.deepEqual(said.map((e) => e.id).sort(), ids.filter((id) => id in written).sort(), name)
    for (const e of said) assert.ok(e.note?.text.includes(line), e.id)
  }
})

test('download counts are those of the pack\'s own file, not of another attachment in the post', () => {
  const posts = JSON.parse(fs.readFileSync(path.join(repoRoot, 'archive/levels/motofan/posts.json'), 'utf8')) as Record<string, { post: string; downloads: number | null }>
  // This post also links a tutorial video, downloaded 805 times.
  assert.equal(posts['193121'].downloads, 524)
  // Five files in one post, each with its own count.
  assert.deepEqual(['53311', '53312', '53313', '53314', '53315'].map((id) => posts[id].downloads), [1698, 1188, 1083, 1448, 1003])
})

test('search finds packs by their bikes, sounds, tracks, descriptions and JARs; filters narrow it', () => {
  const search = (q: string, more: Partial<Query> = {}) => find(catalog.exhibits, { ...all, terms: termsOf(q), ...more }, names)
  const bikes = search('custom bike')
  assert.ok(bikes.length > 300 && bikes.every((e) => has(e, 'bike')) && bikes.filter((e) => has(e, 'machine')).length > bikes.length * 0.9)
  const tuned = find(catalog.exhibits, { ...all, filters: new Set(['music', 'splash']) }, names)
  assert.ok(tuned.length > 5 && tuned.every((e) => e.assets?.play?.menu && has(e, 'splash')))
  assert.equal(search('coca cola')[0].title.toLowerCase().includes('cola'), true)
  assert.ok(find(catalog.exhibits, { ...all, site: 'gdtr.net', year: '2007', size: 'xl' }, null).every((e) => e.year === 2007 && e.sites.includes('gdtr.net')))
  const someTrack = catalog.exhibits.find((e) => e.id === 'original')!.leagues[0][0]
  assert.ok(search(someTrack).some((e) => e.id === 'original'))
  // Curator's notes (available even before names.json loads), plus catalogue descriptions and mod readmes in names.json.
  assert.equal(find(catalog.exhibits, { ...all, terms: termsOf('sexual imagery') }, null).length, 5)
  assert.equal(find(catalog.exhibits, { ...all, terms: termsOf('nsdap') }, null).length, 3)
  assert.equal(find(catalog.exhibits, { ...all, terms: termsOf('Самая крупная модификация') }, null).length, 0)
  assert.ok(search('Самая крупная модификация').some((e) => e.id === '261b789256f8'))
  assert.equal(find(catalog.exhibits, { ...all, terms: termsOf('Если вам погравилась эта игра') }, null).length, 0)
  assert.ok(search('Если вам погравилась эта игра').some((e) => e.id === '3d75f58265f7'))
})

test('track names are read in the encoding their pack was written in', () => {
  const exhibit = (id: string) => catalog.exhibits.find((e) => e.id === id)!
  assert.equal(exhibit('0a251610e15a').featured, 'Végveszély')
  assert.equal(exhibit('b049d9c74e2f').leagues[0][0], 'ФФ!')
  const as1252 = (...bytes: number[]) => decodeBytes(Uint8Array.from(bytes), 'cp1252')
  const read = (...names: string[]) => names.map(nameDecoder(names))
  assert.deepEqual(read('Je' + as1252(0x9d) + ' a sko' + as1252(0xe8)), ['Jeť a skoč'])
  assert.deepEqual(read(as1252(0xca, 0xee, 0xed, 0xe5, 0xf6, 0x85), 'Jed' + as1252(0x9f)), ['Конец…', 'Jedź'])
})

test('a pack\'s encoding is told from the letters alone in its Latin words', () => {
  // As the game holds them: each byte one character.
  const read = (...names: string[]) => names.map(nameDecoder(names))
  assert.deepEqual(read('Hagyd ki!', 'Vigy\xe1zz!'), ['Hagyd ki!', 'Vigyázz!'])
  assert.deepEqual(read('\xc8ern\xfd smrad', 'Tr\xe9ning', '\xf8\xf8\xf8\xf8'), ['Černý smrad', 'Tréning', 'řřřř'])
  assert.deepEqual(read('Nu j\xe4klar era r\xf6var', 'L\xe5ngkalsong'), ['Nu jäklar era rövar', 'Långkalsong'])
  // Russian words anywhere, or Latin and Cyrillic look-alikes mixed in one word, mean windows-1251.
  assert.deepEqual(read('\xcd\xe0\xf7\xe0\xeb\xee', 'Xana\xe9!'), ['Начало', 'Xanaй!'])
  assert.deepEqual(read('Motor\xeela', 'D\xfbrka', 'BO\xc4A'), ['Motorоla', 'Dыrka', 'BOДA'])
})

test('what the museum and the catalogs publish holds no contact details', () => {
  const contact = /[\w.+-]{2,}@[\w-]+(?:\.[\w-]+)*\.(?:ru|ua|by|com|net|org|hu|cz|kz|pl|info)(?![a-z])|[\w.+-]{2,}@(?:gmail|hotmail|freemail|citromail)(?![\w.])|vk\.com\/id\d+|icq[^\d\w]{0,20}\d[\d-]{4,}|(?<![\w.-])(?:\+\d{10,13}|[78]9\d{9})(?!\w)/i
  const files = [
    ...['catalog', 'names', 'reviews', 'assets', 'fixes'].map((f) => `public/museum/${f}.json`),
    ...['mrg_verification_report', 'repaired/repairs', 'dinedi_ru/catalog', 'gdmod_ru/catalog', 'gdtr_net/catalog', 'gd_club_at_ua/catalog', 'mod_jars/catalog'].map((f) => `archive/levels/${f}.json`),
    'archive/museum/mods.json',
  ]
  for (const file of files) assert.equal(contact.exec(fs.readFileSync(path.join(repoRoot, file), 'utf8'))?.[0], undefined, file)
})
