import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LevelLoader } from '../src/LevelLoader.ts'
import type { GamePhysics } from '../src/GamePhysics.ts'
import { FileStream } from '../src/utils/FileStream.ts'

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function readPack(rel = 'src/assets/levels.mrg'): ArrayBuffer {
  const buf = fs.readFileSync(path.resolve(repoRoot, rel))
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
}

export function openLoader(rel?: string): LevelLoader {
  return new LevelLoader(new FileStream(readPack(rel)))
}

const FIELDS = ['xF16', 'yF16', 'angleF16', 'velocityXF16', 'velocityYF16', 'angularVelocityF16', 'forceXF16', 'forceYF16', 'torqueF16'] as const

/** Flat dump of the simulation state, for equality checks. */
export function dumpState(p: GamePhysics): number[] {
  const out: number[] = []
  for (let i = 0; i < 6; i++) {
    const bp = p.bikeParts[i]
    out.push(bp.inverseMassF16)
    for (let k = 0; k < 6; k++) {
      const c = bp.motoComponents[k]
      for (const f of FIELDS) out.push(c[f])
    }
  }
  out.push(p.cursor.startIndex, p.cursor.endIndex, p.cursor.startX, p.cursor.endX, p.isBikeCrashed() ? 1 : 0)
  return out
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Deterministic input script: returns [throttle, lean] for a step. */
export function inputScript(seed: number): () => [number, number] {
  const rand = mulberry32(seed)
  let hold = 0
  let cur: [number, number] = [1, 0]
  return () => {
    if (hold-- <= 0) {
      const r = rand()
      const l = rand()
      cur = [r < 0.7 ? 1 : r < 0.85 ? 0 : -1, l < 0.3 ? -1 : l < 0.6 ? 1 : 0]
      hold = 3 + Math.floor(rand() * 25)
    }
    return cur
  }
}
