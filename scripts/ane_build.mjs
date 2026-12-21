#!/usr/bin/env node
// Builds the Apple Neural Engine worker binary (native/build/ane_bot_worker) on Apple Silicon Macs,
// and the Rainbow Road AI builder's worker (ane_track_builder_worker); with --all also the trainers
// and the benchmark harness.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nativeDir = path.join(repoRoot, 'native')
const buildDir = path.join(nativeDir, 'build')

if (process.platform !== 'darwin' || process.arch !== 'arm64') {
  console.log(`[ane] Skipping ANE build: requires Apple Silicon macOS (got ${process.platform}/${process.arch})`)
  process.exit(0)
}

function findTool(candidates) {
  for (const c of candidates) {
    if (c.includes('/')) {
      if (fs.existsSync(c)) return c
    } else {
      try {
        return execFileSync('which', [c], { encoding: 'utf8' }).trim()
      } catch {
        // continue
      }
    }
  }
  return null
}

const cmake = findTool(['cmake', '/opt/homebrew/bin/cmake', '/usr/local/bin/cmake'])
const clang = findTool(['/usr/bin/clang', 'clang'])
const clangxx = findTool(['/usr/bin/clang++', 'clang++'])

if (!cmake || !clang || !clangxx) {
  console.error('[ane] Error: cmake and Apple clang/clang++ are required to build ane_bot_worker.')
  process.exit(1)
}

execFileSync(
  cmake,
  ['-S', nativeDir, '-B', buildDir, '-DCMAKE_BUILD_TYPE=Release', '-DGD_BUILD_TRACK_BUILDER=ON', `-DCMAKE_C_COMPILER=${clang}`, `-DCMAKE_CXX_COMPILER=${clangxx}`],
  { stdio: 'inherit' },
)
const all = process.argv.includes('--all')
execFileSync(cmake, ['--build', buildDir, ...(all ? [] : ['--target', 'ane_bot_worker']), '-j'], { stdio: 'inherit' })

const worker = path.join(buildDir, 'ane_bot_worker')
const probe = execFileSync(worker, ['--probe'], { encoding: 'utf8' }).trim()
console.log(`[ane] Built ${path.relative(repoRoot, worker)} -> ${probe}`)

// The track builder is optional: the game falls back to Rainbow Road - Next track without it.
if (!all) {
  try {
    execFileSync(cmake, ['--build', buildDir, '--target', 'ane_track_builder_worker', '-j'], { stdio: 'inherit' })
    console.log(`[ane] Built ${path.relative(repoRoot, path.join(buildDir, 'ane_track_builder_worker'))}`)
  } catch {
    console.error('[ane] ane_track_builder_worker failed to build; Rainbow Road - AI builder stays off')
  }
}
