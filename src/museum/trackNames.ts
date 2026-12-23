// How the museum reads track names. Used by the page and by archive/scripts/build_museum.mjs.

const cyrillic = new TextDecoder('windows-1251')
const central = new TextDecoder('windows-1250')
const utf8 = new TextDecoder('utf-8', { fatal: true })

/** The bytes of a name that was read as Latin-1. */
const bytesOf = (name: string): Uint8Array => Uint8Array.from(name, (c) => c.charCodeAt(0) & 0xff)

/**
 * Reads the names of one pack, given all of them. Nearly all packs are windows-1251; a few names are UTF-8. Hungarian,
 * Czech and Slovak packs are windows-1250: read as 1251, their á and é come out as a lone б or й inside a Latin word,
 * with no Cyrillic word anywhere.
 */
export function nameDecoder(names: string[]): (name: string) => string {
  const read = names.map((n) => cyrillic.decode(bytesOf(n)))
  const accented = read.filter((n) => /[A-Za-z][бй]|[бй][A-Za-z]/.test(n)).length
  const codePage = accented >= 2 && !read.some((n) => /[А-Яа-яЁё]{3}/.test(n)) ? central : cyrillic
  return (name) => {
    const bytes = bytesOf(name)
    if (!bytes.some((b) => b >= 0x80)) return name
    try {
      return utf8.decode(bytes)
    } catch {
      return codePage.decode(bytes)
    }
  }
}
