#!/usr/bin/env node
// Golden-trajectory regression gate for the single-player physics (multi.md §12.1).
//
//   npm run golden -- --record   capture baselines into scripts/golden/*.json
//   npm run golden               compare against the stored baselines (exit 1 on mismatch)
//   npm run golden -- --bench    print physics steps/sec
//
// The engine is compiled to a temp dir with tsc (like verify_career.mjs) and driven
// by a fixed pseudo-random input script. Every step hashes the full simulation state,
// the render state and the primary-role side effects (level shadow projection).
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const goldenDir = path.join(__dirname, 'golden')
const tmpDir = path.join(os.tmpdir(), 'gd-golden')

const PACKS = [
  { id: 'original', file: 'src/assets/levels.mrg' },
  { id: 'alt100', file: 'src/assets/alt-career.mrg' },
]
const TRACKS = [
  [0, 0],
  [0, 3],
  [1, 2],
  [2, 4],
]
const LEAGUES = [1, 3]
const STEPS = 3000

function compileEngine() {
  fs.rmSync(tmpDir, { recursive: true, force: true })
  fs.mkdirSync(tmpDir, { recursive: true })
  const files = ['src/LevelLoader.ts', 'src/GameLevel.ts', 'src/GamePhysics.ts', 'src/utils/FileStream.ts']
  execSync(
    `npx tsc --outDir ${tmpDir} --rootDir src --module NodeNext --moduleResolution NodeNext --target ES2022 --rewriteRelativeImportExtensions --types vite/client --skipLibCheck --strict ${files.join(' ')}`,
    { cwd: repoRoot, stdio: 'pipe' },
  )
  fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ type: 'module' }))
  // Before the headless refactor GamePhysics imports GameCanvas as a value; stub it.
  fs.writeFileSync(path.join(tmpDir, 'GameCanvas.js'), 'export class GameCanvas {\n  static advanceFlagAnimation() {}\n}\n')
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const COMPONENT_FIELDS = ['xF16', 'yF16', 'angleF16', 'velocityXF16', 'velocityYF16', 'angularVelocityF16', 'forceXF16', 'forceYF16', 'torqueF16']

function stateWords(p, loader, res) {
  const w = [res]
  for (let i = 0; i < 6; i++) {
    const bp = p.bikeParts[i]
    w.push(bp.collisionRadiusF16, bp.collisionShapeIndex, bp.inverseMassF16, bp.angularForceFactorF16)
    for (let k = 0; k < 6; k++) {
      const c = bp.motoComponents[k]
      for (const f of COMPONENT_FIELDS) w.push(c[f])
    }
  }
  for (let i = 0; i < 10; i++) {
    const c = p.constraints[i]
    w.push(c.xF16, c.yF16, c.angleF16)
  }
  w.push(
    p.wheelTorqueF16,
    p.rotationSpeedF16,
    p.isCrashed ? 1 : 0,
    p.isRiderDown ? 1 : 0,
    p.riderPoseBlendF16,
    p.finishTriggerLatched ? 1 : 0,
    p.isTrackFinished ? 1 : 0,
    p.index01,
    p.index10,
    p.collisionBodyIndex,
    p.collisionNormalXF16,
    p.collisionNormalYF16,
  )
  const gl = loader.gameLevel
  w.push(gl.shadowStartXF16, gl.shadowEndXF16, gl.shadowProjectionYF16)
  p.setMotoComponents()
  w.push(p.getProgressF16(), p.getCamPosX(), p.getCamPosY())
  return w
}

function runCase(mod, loader, level, track, league, opts) {
  const { GamePhysics } = mod
  loader.loadLevel(level, track)
  const p = new GamePhysics(loader)
  p.setMode(1)
  p.setMotoLeague(league)
  if (opts.ai) p.enableGenerateInputAI()
  const rand = mulberry32(level * 1000 + track * 10 + league + (opts.ai ? 7777 : 0))
  const hash = createHash('sha256')
  let hold = 0
  let throttle = 0
  let lean = 0
  const codes = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  let crashedSteps = 0
  for (let step = 0; step < STEPS; step++) {
    if (!opts.ai) {
      if (hold <= 0) {
        const r = rand()
        throttle = r < 0.65 ? 1 : r < 0.8 ? 0 : -1
        const l = rand()
        lean = l < 0.3 ? -1 : l < 0.6 ? 1 : 0
        hold = 4 + Math.floor(rand() * 30)
      }
      hold--
      p.setInputDirection(throttle, lean)
    }
    const res = p.updatePhysics()
    codes[res] = (codes[res] ?? 0) + 1
    p.syncRenderStateFromSimulation()
    hash.update(Int32Array.from(stateWords(p, loader, res)))
    if (res === 3) crashedSteps++
    if (res === 1 || res === 2 || res === 5 || crashedSteps > 150) {
      crashedSteps = 0
      p.resetSmth(true)
      if (opts.ai) p.isGenerateInputAI = true
    }
  }
  return { hash: hash.digest('hex'), codes }
}

async function loadEngine() {
  compileEngine()
  const FileStream = (await import(pathToFileURL(path.join(tmpDir, 'utils/FileStream.js')).href)).FileStream
  const LevelLoader = (await import(pathToFileURL(path.join(tmpDir, 'LevelLoader.js')).href)).LevelLoader
  const GamePhysics = (await import(pathToFileURL(path.join(tmpDir, 'GamePhysics.js')).href)).GamePhysics
  return { FileStream, LevelLoader, GamePhysics }
}

function openPack(mod, file) {
  const buf = fs.readFileSync(path.resolve(repoRoot, file))
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  return new mod.LevelLoader(new mod.FileStream(ab))
}

function packCases(mod, pack) {
  const out = []
  {
    // Packs are opened one at a time: before the refactor LevelLoader keeps track offsets in a static.
    const loader = openPack(mod, pack.file)
    for (const [l, t0] of TRACKS) {
      const t = Math.min(t0, loader.levelNames[l].length - 1)
      for (const league of LEAGUES) {
        out.push({ pack: pack.id, loader, level: l, track: t, league, ai: false })
      }
    }
    out.push({ pack: pack.id, loader, level: 0, track: 1, league: 1, ai: true })
    // One run with perspective off.
    out.push({ pack: pack.id, loader, level: 1, track: 0, league: 2, ai: false, noPerspective: true })
  }
  return out
}

function caseKey(c) {
  return `${c.pack}:L${c.level}:T${c.track}:lg${c.league}${c.ai ? ':ai' : ''}${c.noPerspective ? ':nopersp' : ''}`
}

async function main() {
  const args = new Set(process.argv.slice(2))
  const mod = await loadEngine()

  if (args.has('--bench')) {
    const loader = openPack(mod, PACKS[0].file)
    loader.loadLevel(0, 0)
    const p = new mod.GamePhysics(loader)
    p.setMode(1)
    p.setMotoLeague(3)
    const n = 6000
    const t0 = performance.now()
    for (let i = 0; i < n; i++) {
      p.setInputDirection(1, i % 40 < 10 ? -1 : 0)
      const res = p.updatePhysics()
      if (res === 1 || res === 2 || res === 3 || res === 5) p.resetSmth(true)
    }
    const dt = performance.now() - t0
    console.log(`${n} steps in ${dt.toFixed(1)} ms -> ${((n / dt) * 1000).toFixed(0)} steps/sec (${((dt / n) * 1000).toFixed(1)} µs/step)`)
    return
  }

  const results = {}
  for (const pack of PACKS) {
    for (const c of packCases(mod, pack)) {
      mod.LevelLoader.isEnabledPerspective = !c.noPerspective
      const r = runCase(mod, c.loader, c.level, c.track, c.league, c)
      mod.LevelLoader.isEnabledPerspective = true
      results[caseKey(c)] = r
    }
  }

  const goldenFile = path.join(goldenDir, 'physics.json')
  if (args.has('--record')) {
    fs.mkdirSync(goldenDir, { recursive: true })
    fs.writeFileSync(goldenFile, JSON.stringify(results, null, 2) + '\n')
    console.log(`Recorded ${Object.keys(results).length} golden trajectories to ${path.relative(repoRoot, goldenFile)}`)
    return
  }

  if (!fs.existsSync(goldenFile)) {
    console.error('No golden file. Run with --record first.')
    process.exit(1)
  }
  const golden = JSON.parse(fs.readFileSync(goldenFile, 'utf8'))
  let bad = 0
  for (const [key, r] of Object.entries(results)) {
    const g = golden[key]
    const ok = g !== undefined && g.hash === r.hash
    if (!ok) bad++
    console.log(`${ok ? 'OK  ' : 'DIFF'} ${key.padEnd(34)} ${r.hash.slice(0, 16)} codes=${JSON.stringify(r.codes)}`)
  }
  for (const key of Object.keys(golden)) {
    if (!(key in results)) {
      bad++
      console.log(`MISS ${key}`)
    }
  }
  if (bad > 0) {
    console.error(`\n${bad} golden trajectories differ.`)
    process.exit(1)
  }
  console.log(`\nAll ${Object.keys(results).length} golden trajectories identical.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
