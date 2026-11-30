import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { buildSourceZip, buildZip, getShareInfo, isPrivateIPv4, listSourceFiles } from './share.ts'
import { isLoopbackHost, parseShareInfo } from '../src/mp/protocol.ts'

const iface = (address: string, internal = false) => ({ address, family: 'IPv4' as const, internal, netmask: '', mac: '', cidr: null })

test('share info splits LAN and public addresses', () => {
  const info = getShareInfo(3000, {
    lo0: [iface('127.0.0.1', true)],
    en0: [iface('192.168.1.5'), { ...iface('fe80::1'), family: 'IPv6' as const, scopeid: 0 }],
    en1: [iface('169.254.3.4')],
    utun: [iface('100.101.1.2')],
    wan: [iface('203.0.113.7')],
  })
  assert.deepEqual(info, { lan: ['http://192.168.1.5:3000/', 'http://100.101.1.2:3000/'], internet: ['http://203.0.113.7:3000/'], port: 3000 })
  assert.deepEqual(parseShareInfo(JSON.parse(JSON.stringify(info))), info)
  assert.equal(parseShareInfo({ lan: [1], internet: [], port: 1 }), null)
})

test('address classification', () => {
  assert.ok(isPrivateIPv4('10.0.0.1') && isPrivateIPv4('172.20.1.1') && !isPrivateIPv4('172.32.0.1') && !isPrivateIPv4('8.8.8.8'))
  assert.ok(isLoopbackHost('localhost') && isLoopbackHost('[::1]') && isLoopbackHost('::ffff:127.0.0.1') && !isLoopbackHost('192.168.1.5'))
})

test('source zip skips secrets and unpacks with modes intact', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gdshare-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const src = path.join(tmp, 'src')
  fs.mkdirSync(path.join(src, 'node_modules/x'), { recursive: true })
  fs.mkdirSync(path.join(src, 'a'))
  fs.writeFileSync(path.join(src, 'run.sh'), '#!/bin/sh\necho hi\n'.repeat(50), { mode: 0o755 })
  fs.writeFileSync(path.join(src, 'a/b.txt'), 'hello')
  fs.writeFileSync(path.join(src, '.env'), 'SECRET=1')
  fs.writeFileSync(path.join(src, 'settings.local.json'), '{}')
  fs.writeFileSync(path.join(src, 'node_modules/x/i.js'), '')
  assert.deepEqual(listSourceFiles(src), ['a/b.txt', 'run.sh'])

  const zipPath = path.join(tmp, 'out.zip')
  fs.writeFileSync(zipPath, buildSourceZip(src))
  let unzip = true
  try {
    execFileSync('unzip', ['-q', zipPath, '-d', path.join(tmp, 'out')], { stdio: 'ignore' })
  } catch {
    unzip = false
  }
  if (!unzip) return t.skip('unzip not available')
  const out = path.join(tmp, 'out/gravity-defied-web')
  assert.equal(fs.readFileSync(path.join(out, 'a/b.txt'), 'utf8'), 'hello')
  assert.equal(fs.readFileSync(path.join(out, 'run.sh'), 'utf8'), '#!/bin/sh\necho hi\n'.repeat(50))
  assert.equal(fs.statSync(path.join(out, 'run.sh')).mode & 0o111, 0o111)
  assert.ok(!fs.existsSync(path.join(out, '.env')))
})

test('empty zip is valid', () => {
  assert.equal(buildZip([]).length, 22)
})
