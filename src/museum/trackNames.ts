// How the museum reads track names. Used by the page and by archive/scripts/build_museum.mjs.

import { decodeBytes } from '../editor/mrg.ts'

const cyrillic = new TextDecoder('windows-1251')
const central = new TextDecoder('windows-1250')
// Node reads bytes 0x80 to 0x9F of windows-1252 as control characters, so this one comes from the editor's own table.
const western = { decode: (bytes: Uint8Array): string => decodeBytes(bytes, 'cp1252') }
const utf8 = new TextDecoder('utf-8', { fatal: true })

/** Where windows-1252 differs from Latin-1: “…”, “™”, “š” and the like. */
const HIGH = new Map(Array.from(western.decode(Uint8Array.from({ length: 32 }, (_, i) => 0x80 + i)), (c, i) => [c, 0x80 + i]))

/** The bytes of a name that was read as windows-1252, as parsePack does. */
const bytesOf = (name: string): Uint8Array => Uint8Array.from(name, (c) => HIGH.get(c) ?? c.charCodeAt(0) & 0xff)

/** A Cyrillic word, and not just one letter held down ("Ццц...", "ххххх"). */
const hasCyrillicWord = (name: string): boolean => (name.match(/[А-Яа-яЁё]{3,}/g) ?? []).some((w) => new Set(w.toLowerCase()).size > 1)

/** Whether one of `letters` stands alone inside a word with Latin letters that have no Cyrillic twin (so not "BOДA"). */
const inLatinWord = (name: string, letters: string): boolean =>
  new RegExp(`[A-Za-z][${letters}][A-Za-z]`, 'i').test(name) && /[dfgjlqsvwz]/i.test(name)

/** Whether a letter no Russian name has (љ њ ќ џ) touches a Latin one: š, ś, ť or ź, read with the wrong table. */
const hasCentralLetter = (name: string): boolean => /[A-Za-z][љњќџ]|[љњќџ][A-Za-z]/.test(name)

/**
 * Reads the names of one pack, given all of them. Nearly all packs are windows-1251; a few names are UTF-8. Packs with
 * no Cyrillic word anywhere can be Hungarian, Czech, Slovak or Polish (windows-1250) or Swedish or French (windows-1252):
 * read as 1251, á é ó ö come out as a lone б й у ц inside a Latin word, and ä è as д и. A name with š, ś, ť or ź is
 * windows-1250 even in a pack that is otherwise Russian.
 */
export function nameDecoder(names: string[]): (name: string) => string {
  const read = names.map((n) => cyrillic.decode(bytesOf(n)))
  let codePage: { decode(bytes: Uint8Array): string } = cyrillic
  if (!read.some(hasCyrillicWord)) {
    const edges = read.filter((n) => /[A-Za-z][бй]|[бй][A-Za-z]/.test(n)).length
    if (edges >= 2 || read.some((n) => inLatinWord(n, 'бйу') || hasCentralLetter(n))) codePage = central
    else if (read.some((n) => inLatinWord(n, 'ди'))) codePage = western
    else if (read.some((n) => inLatinWord(n, 'ц'))) codePage = central
  }
  return (name) => {
    const bytes = bytesOf(name)
    if (!bytes.some((b) => b >= 0x80)) return name
    try {
      return utf8.decode(bytes)
    } catch {
      return (hasCentralLetter(cyrillic.decode(bytes)) ? central : codePage).decode(bytes)
    }
  }
}
