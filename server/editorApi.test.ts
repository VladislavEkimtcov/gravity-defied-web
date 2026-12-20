import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { serializePack, emptyPack } from '../src/editor/mrg.ts'
import { editorMiddleware } from './editorApi.ts'

let server: http.Server
let base = ''
let dir = ''
const pack = serializePack(emptyPack())

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gd-editor-api-'))
  process.env.GD_EDITOR_DIR = path.join(dir, 'tracks')
  const handle = editorMiddleware(dir)
  server = http.createServer((req, res) => void handle(req, res, () => ((res.statusCode = 404), res.end())))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

after(() => {
  server.close()
  delete process.env.GD_EDITOR_DIR
  fs.rmSync(dir, { recursive: true, force: true })
})

const put = (p: string, body: Uint8Array, headers: Record<string, string> = {}) =>
  fetch(`${base}/__editor/file?root=workspace&path=${encodeURIComponent(p)}`, { method: 'PUT', body: body as BodyInit, headers: { 'X-GD-Editor': '1', ...headers } })

test('saves a valid pack, keeps backups of what it overwrites', async () => {
  assert.equal((await put('a.mrg', pack)).status, 200)
  assert.equal((await put('a.mrg', pack)).status, 200)
  assert.equal((await put('a.mrg', pack)).status, 200)
  const backups = fs.readdirSync(path.join(dir, 'tracks/.backups/a.mrg'))
  assert.ok(backups.includes('original.mrg'))
  assert.equal(backups.length, 3)
  const roots = (await (await fetch(`${base}/__editor/roots`)).json()) as { id: string; files: { path: string }[] }[]
  assert.deepEqual(
    roots.find((r) => r.id === 'workspace')?.files.map((f) => f.path),
    ['a.mrg'],
  )
})

test('refuses junk, other origins, missing headers and paths that escape', async () => {
  assert.equal((await put('junk.mrg', new Uint8Array(64).fill(7))).status, 400)
  assert.equal((await put('b.mrg', pack, { Origin: 'http://localhost:5173' })).status, 403)
  assert.equal((await put('b.mrg', pack, { 'Sec-Fetch-Site': 'same-site' })).status, 403)
  assert.equal((await fetch(`${base}/__editor/roots`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403)
  assert.equal((await fetch(`${base}/__editor/file?root=workspace&path=b.mrg`, { method: 'PUT', body: pack as BodyInit })).status, 403)
  assert.equal((await put('../x.mrg', pack)).status, 400)
  assert.equal((await put('.backups/x.mrg', pack)).status, 400)
  assert.ok(!fs.existsSync(path.join(dir, 'tracks/junk.mrg')))
})

test('create-only saves answer 412 when the name exists in any case', async () => {
  assert.equal((await put('Case.mrg', pack, { 'If-None-Match': '*' })).status, 200)
  const r = await put('CASE.mrg', pack, { 'If-None-Match': '*' })
  assert.equal(r.status, 412)
  assert.equal(((await r.json()) as { path: string }).path, 'Case.mrg')
})

test('search finds track names across packs', async () => {
  const hits = (await (await fetch(`${base}/__editor/search?q=track`)).json()) as { path: string; name: string }[]
  assert.ok(hits.some((h) => h.path === 'a.mrg' && h.name === 'Track 1'))
})
