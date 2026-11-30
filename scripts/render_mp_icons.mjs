#!/usr/bin/env node
// Writes docs/multiplayer/icons-preview.png: every multiplayer HUD icon at 8x, light row then dark row
// (multi.md §9). Uses only Node built-ins (a tiny PNG encoder over zlib).
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { ICONS } from '../src/mp/hudIconData.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCALE = 8
const PAD = 16
const BACKGROUNDS = { light: [255, 255, 255], dark: [18, 21, 26] }
const names = Object.keys(ICONS)

const cellW = Math.max(...names.map((n) => ICONS[n].grid[0].length)) * SCALE + PAD
const cellH = Math.max(...names.map((n) => ICONS[n].grid.length)) * SCALE + PAD
const width = PAD + names.length * cellW
const height = PAD + 2 * cellH
const px = Buffer.alloc(width * height * 4)

function fill(x0, y0, w, h, [r, g, b]) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const i = (y * width + x) * 4
      px[i] = r
      px[i + 1] = g
      px[i + 2] = b
      px[i + 3] = 255
    }
  }
}

const hex = (h) => [1, 3, 5].map((o) => parseInt(h.slice(o, o + 2), 16))

;['light', 'dark'].forEach((theme, row) => {
  fill(0, PAD / 2 + row * cellH, width, cellH, BACKGROUNDS[theme])
  names.forEach((name, col) => {
    const def = ICONS[name]
    const palette = def[theme]
    def.grid.forEach((line, y) => {
      ;[...line].forEach((ch, x) => {
        const c = palette[ch]
        if (c !== undefined) fill(PAD + col * cellW + x * SCALE, PAD + row * cellH + y * SCALE, SCALE, SCALE, hex(c))
      })
    })
  })
})
fill(0, 0, width, PAD / 2, BACKGROUNDS.light)
fill(0, height - PAD / 2, width, PAD / 2, BACKGROUNDS.dark)

function crc32(buf) {
  let c = ~0
  for (const b of buf) {
    c ^= b
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(width, 0)
ihdr.writeUInt32BE(height, 4)
ihdr.set([8, 6, 0, 0, 0], 8)
const raw = Buffer.alloc((width * 4 + 1) * height)
for (let y = 0; y < height; y++) px.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
const out = path.join(repoRoot, 'docs/multiplayer/icons-preview.png')
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, png)
console.log(`Wrote ${path.relative(repoRoot, out)} (${width}x${height})`)
