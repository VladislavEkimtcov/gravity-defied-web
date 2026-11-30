// CollisionCursor isolation (multi.md §12.2) and copyStateFrom equivalence.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GamePhysics } from '../src/GamePhysics.ts'
import { dumpState, inputScript, openLoader } from './testUtil.ts'

const STEPS = 1500

function step(p: GamePhysics, input: [number, number]): number {
  p.setInputDirection(input[0], input[1])
  const res = p.updatePhysics()
  if (res === 1 || res === 2 || res === 5) p.resetSmth(true)
  return res
}

test('two sim instances interleaved step-by-step match separate runs', () => {
  const loader = openLoader()
  loader.loadLevel(1, 1)
  const make = () => {
    const p = new GamePhysics(loader, 'sim')
    p.setMode(1)
    p.setMotoLeague(2)
    return p
  }
  const solo = (seed: number) => {
    const p = make()
    const inp = inputScript(seed)
    const trace: number[][] = []
    for (let i = 0; i < STEPS; i++) {
      step(p, inp())
      trace.push(dumpState(p))
    }
    return trace
  }
  const ta = solo(11)
  const tb = solo(22)
  const a = make()
  const b = make()
  const ia = inputScript(11)
  const ib = inputScript(22)
  for (let i = 0; i < STEPS; i++) {
    step(a, ia())
    step(b, ib())
    assert.deepEqual(dumpState(a), ta[i], `a diverged at step ${i}`)
    assert.deepEqual(dumpState(b), tb[i], `b diverged at step ${i}`)
  }
  assert.notDeepEqual(ta[STEPS - 1], tb[STEPS - 1], 'different inputs give different runs')
})

test('sim instances leave the primary cursor and shadows untouched', () => {
  const loader = openLoader()
  loader.loadLevel(0, 2)
  const before = { ...loader.defaultCursor }
  const sim = new GamePhysics(loader, 'sim')
  sim.setMode(1)
  const inp = inputScript(5)
  for (let i = 0; i < 400; i++) step(sim, inp())
  assert.deepEqual({ ...loader.defaultCursor }, before)
})

test('copyStateFrom then N steps equals the source after N steps', () => {
  const loader = openLoader('src/assets/alt-career.mrg')
  loader.loadLevel(2, 3)
  const live = new GamePhysics(loader, 'sim')
  live.setMode(1)
  live.setMotoLeague(3)
  const inp = inputScript(99)
  for (let i = 0; i < 300; i++) step(live, inp())
  const scratch = new GamePhysics(loader, 'sim')
  scratch.copyStateFrom(live)
  assert.deepEqual(dumpState(scratch), dumpState(live))
  const inputs: Array<[number, number]> = []
  for (let i = 0; i < 400; i++) inputs.push(inp())
  for (const input of inputs) step(scratch, input)
  for (const input of inputs) step(live, input)
  assert.deepEqual(dumpState(scratch), dumpState(live))
})

test('render snapshot round-trips through a puppet', () => {
  const loader = openLoader()
  loader.loadLevel(0, 0)
  const p = new GamePhysics(loader, 'sim')
  p.setMode(1)
  const inp = inputScript(3)
  for (let i = 0; i < 120; i++) step(p, inp())
  p.syncRenderStateFromSimulation()
  const snap = p.getRenderSnapshot()
  const puppet = new GamePhysics(loader, 'puppet')
  puppet.applyRenderSnapshot(snap)
  assert.deepEqual(puppet.getRenderSnapshot(), snap)
  const prog = p.getRunProgressF16()
  assert.ok(prog >= 0 && prog <= 65536)
})
