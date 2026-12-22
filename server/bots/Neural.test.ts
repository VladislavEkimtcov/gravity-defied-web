import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { WebSocket } from 'ws'
import { GamePhysics } from '../../src/GamePhysics.ts'
import { LevelLoader } from '../../src/LevelLoader.ts'
import { PROTOCOL_VERSION, clampHostConfig, parseA2B, parseBeacon, parseS2C, TICK_MS } from '../../src/mp/protocol.ts'
import { FileStream } from '../../src/utils/FileStream.ts'
import { HostedServer } from '../GameServer.ts'
import { Match } from '../Match.ts'
import { repoRoot } from '../testUtil.ts'
import { RiderSim } from '../RiderSim.ts'
import { StuntTracker } from '../../src/mp/StuntTracker.ts'
import { stuntPoints } from '../../src/mp/protocol.ts'
import { ANE_WORKER_PATH, AneInferenceClient, probeAne, readVisionTiers, resolveDefaultWeightsPath } from './AneClient.ts'
import { BotDriver, flavorForBot } from './BotDriver.ts'
import { NeuralBatcher, NeuralPolicy, neuralConfigForSkill, racePersonality } from './NeuralPolicy.ts'
import { ACT_DIM, NEURAL_ACTIONS, OBS_DIM, ObsTracker, OUT_STRIDE, V3_OBS_DIM, V4_OBS_DIM, actionToIndex } from './obs.ts'

const packBytes = new Uint8Array(fs.readFileSync(path.join(repoRoot, 'src/assets/levels.mrg')))

function openLoader(): LevelLoader {
  const buf = packBytes.buffer.slice(packBytes.byteOffset, packBytes.byteOffset + packBytes.byteLength) as ArrayBuffer
  const loader = new LevelLoader(new FileStream(buf))
  loader.loadLevel(0, 0)
  return loader
}

test('obs extractor and action mapping produce bounded finite features', () => {
  const loader = openLoader()
  const p = new GamePhysics(loader, 'sim')
  p.setMode(1)
  p.setMotoLeague(2)
  const tracker = new ObsTracker()
  const obs = new Float32Array(OBS_DIM)

  for (let step = 0; step < 20; step++) {
    tracker.extract(p, obs, 0)
    for (let i = 0; i < OBS_DIM; i++) {
      assert.ok(Number.isFinite(obs[i]), `obs[${i}] must be finite`)
      assert.ok(obs[i] >= -6 && obs[i] <= 6, `obs[${i}] out of bounds: ${obs[i]}`)
    }
    tracker.recordAction(1, 0)
    p.setInputDirection(1, 0)
    p.updatePhysics()
  }
  assert.equal(obs[30], 1)
  assert.equal(obs[34], 1, 'league 2 one-hot')

  for (let i = 0; i < ACT_DIM; i++) {
    const [t, l] = NEURAL_ACTIONS[i]
    assert.equal(actionToIndex(t, l), i)
  }
})

test('neuralConfigForSkill assigns monotonically higher tiers and sharper settings', () => {
  const c0 = neuralConfigForSkill(0.05)
  const c1 = neuralConfigForSkill(0.35)
  const c2 = neuralConfigForSkill(0.7)
  const c3 = neuralConfigForSkill(0.95)
  assert.equal(c0.tier, 0)
  assert.equal(c1.tier, 1)
  assert.equal(c2.tier, 2)
  assert.equal(c3.tier, 3)
  assert.ok(c0.temperature > c1.temperature && c1.temperature > c2.temperature && c2.temperature > c3.temperature)
  assert.ok(c0.delayMs >= c1.delayMs && c2.delayMs === 0 && c3.delayMs === 0)
})

test('protocol handles optional neural botMode and agent ane capability', () => {
  assert.equal(clampHostConfig({ botMode: 'neural', bots: 3 }, [5, 5, 5]).botMode, 'neural')
  assert.equal('botMode' in clampHostConfig({ botMode: 'classic', bots: 3 }, [5, 5, 5]), false)
  assert.equal('botMode' in clampHostConfig({ botMode: 'bogus', bots: 3 }, [5, 5, 5]), false)

  const b = {
    proto: 'gdmp',
    v: PROTOCOL_VERSION,
    serverId: 'ab',
    name: 'ANE',
    port: 47900,
    humans: 0,
    bots: 4,
    botMode: 'neural',
    maxHumans: 8,
    trackName: 'T',
    level: 0,
    league: 2,
    timeLimitS: 120,
  }
  assert.equal(parseBeacon(b)?.botMode, 'neural')
  assert.equal(parseBeacon({ ...b, botMode: 'gpu' }), null)

  assert.equal(parseA2B(JSON.stringify({ t: 'agent', v: PROTOCOL_VERSION, hosting: null, ane: true }))?.t, 'agent')
  assert.equal(parseA2B(JSON.stringify({ t: 'agent', v: PROTOCOL_VERSION, hosting: null, ane: 'yes' })), null)

  const s2c = parseS2C(
    JSON.stringify({
      t: 'welcome',
      v: PROTOCOL_VERSION,
      playerId: 'p1',
      isHost: true,
      server: { serverId: 's1', name: 'M', timeLimitS: 120, maxHumans: 8, bots: 2, botMode: 'neural' },
      pack: { hash: 'deadbeef', b64: 'AAEC' },
      roster: [],
      map: { mapSeq: 1, level: 0, track: 0, trackName: 'H', league: 1, startsAt: 1, endsAt: 2, resultsUntil: 3 },
      standings: { leader: null, rows: [] },
      serverNow: 1,
    }),
  )
  assert.ok(s2c?.t === 'welcome' && s2c.server.botMode === 'neural')
})

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// The trainer simulates in C++ (native/gd_physics.hpp); bots run on the TS engine. The observation
// each produces (V3 features, or the V4 vision wire the ANE worker draws images from) must agree to
// fp16 rounding, tick for tick, or trained policies drift.
for (const mode of ['V3 observations', 'V4 vision wires'] as const) {
  test(`C++ trainer and TS bot see the same ${mode}`, { skip: fs.existsSync(ANE_WORKER_PATH) ? false : 'ane_bot_worker not built' }, () => {
    const v4 = mode === 'V4 vision wires'
    const dim = v4 ? V4_OBS_DIM : V3_OBS_DIM
    const cells = [
      ['src/assets/levels.mrg', 0, 0, 0],
      ['src/assets/levels.mrg', 1, 4, 1],
      ['src/assets/levels.mrg', 2, 7, 2],
      ['src/assets/alt-career.mrg', 0, 3, 3],
      ['src/assets/alt-career.mrg', 2, 9, 1],
    ] as const
    for (const [pack, level, track, league] of cells) {
      const seed = 1000 + level * 100 + track * 7 + league
      const steps = 900
      const args = [v4 ? '--wire-trace' : '--obs-trace', path.join(repoRoot, pack), String(level), String(track), String(league), String(steps), String(seed)]
      const raw = execFileSync(ANE_WORKER_PATH, args, { maxBuffer: 1 << 28 })
      const cpp = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
      const bytes = new Uint8Array(fs.readFileSync(path.join(repoRoot, pack)))
      const loader = new LevelLoader(new FileStream(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer))
      loader.loadLevel(level, track)
      const sim = new RiderSim(loader)
      sim.physics.setMode(1)
      sim.physics.setMotoLeague(league)
      const p = sim.physics
      p.resetSmth(true)
      const tracker = new ObsTracker()
      const obs = new Float32Array(dim)
      const rnd = mulberry32(seed)
      let act = 4
      const rows = cpp.length / (dim + 1)
      let s = 0
      for (; s < steps; s++) {
        if (v4) tracker.extractV4(p, obs, 0)
        else tracker.extractV3(p, obs, 0)
        let th = 0
        let le = 0
        if (s >= 30) {
          if ((s - 30) % 8 === 0) act = rnd() < 0.55 ? Math.floor(rnd() * 3) : Math.floor(rnd() * 9)
          ;[th, le] = NEURAL_ACTIONS[act]
        }
        tracker.recordAction(th, le)
        p.setInputDirection(th, le)
        const res = p.updatePhysics()
        assert.ok(s < rows, `${pack} L${level}T${track} league ${league}: C++ trace ended at tick ${rows}`)
        const row = s * (dim + 1)
        for (let i = 0; i < dim; i++) {
          // camera x/y are absolute world coordinates (float32 in both): compare to a hundredth of a unit
          const tol = v4 && (i === 74 || i === 75) ? 0.01 : 2e-3 * Math.max(1, Math.abs(obs[i]))
          assert.ok(Math.abs(cpp[row + i] - obs[i]) <= tol, `${pack} L${level}T${track} league ${league} tick ${s} feature ${i}: C++ ${cpp[row + i]} vs TS ${obs[i]}`)
        }
        assert.equal(cpp[row + dim], res, `physics result at tick ${s}`)
        if (res === 1 || res === 2 || res === 3 || res === 5) {
          s++
          break
        }
      }
      assert.equal(rows, s, 'both sides end on the same tick')
    }
  })
}

// The flavor trainer rewards stunts with native/gd_physics.hpp's StuntDetector; live stunts are
// scored by src/mp/StuntTracker.ts. Same random riding, same points (to within threshold rounding).
test('C++ and TS score the same stunts', { skip: fs.existsSync(ANE_WORKER_PATH) ? false : 'ane_bot_worker not built' }, () => {
  let cpp = 0
  let ts = 0
  for (const [level, track, league] of [
    [0, 0, 2],
    [1, 5, 3],
    [2, 7, 0],
    [0, 3, 1],
  ]) {
    const seed = 1000 + level * 100 + track * 7 + league
    const raw = execFileSync(ANE_WORKER_PATH, ['--stunt-trace', path.join(repoRoot, 'src/assets/levels.mrg'), String(level), String(track), String(league), '1500', String(seed)])
    const trace = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
    const loader = openLoader()
    loader.loadLevel(level, track)
    const sim = new RiderSim(loader)
    sim.physics.setMode(1)
    sim.physics.setMotoLeague(league)
    const p = sim.physics
    p.resetSmth(true)
    const tracker = new StuntTracker(p)
    const rnd = mulberry32(seed)
    let act = 4
    for (let s = 0; s < trace.length / 2; s++) {
      let th = 0
      let le = 0
      if (s >= 30) {
        if ((s - 30) % 8 === 0) act = rnd() < 0.55 ? Math.floor(rnd() * 3) : Math.floor(rnd() * 9)
        ;[th, le] = NEURAL_ACTIONS[act]
      }
      p.setInputDirection(th, le)
      p.updatePhysics()
      tracker.step()
      cpp += trace[s * 2]
      ts += tracker.takeReports().reduce((a, r) => a + stuntPoints(r.kind, r.count), 0)
    }
  }
  assert.ok(cpp > 0, 'the random riding script performs stunts')
  assert.ok(Math.abs(cpp - ts) <= 0.05 * cpp, `stunt points C++ ${cpp} vs TS ${ts}`)
})

test('flavor helpers: race personality, bot flavors, tier headers', () => {
  const calm = { speed: 0.2, safe: 0.6, stunt: 0.2, human: 0 }
  assert.deepEqual(racePersonality(calm, 0), [0.2, 0.6, 0.2, 0])
  const chasing = racePersonality(calm, 1)
  assert.ok(chasing[0] > 0.5 && chasing[1] < 0.2 && Math.abs(chasing.reduce((a, b) => a + b, 0) - 1) < 1e-9)
  const stuntman = flavorForBot(3)
  assert.equal(stuntman.fx, 'rainbow')
  assert.equal(stuntman.personality.stunt, 1)
  assert.equal(flavorForBot(0).personality.safe, 1)
  const tiers = readVisionTiers(resolveDefaultWeightsPath())
  if (tiers.length > 0) for (const t of tiers) assert.ok(t.vec === 72 || t.vec === 84)
})

const aneProbe = probeAne()

/** Random-ish observations; vision policies need each row's track slot to name a registered track. */
function testObs(client: AneInferenceClient, rows: number, scale: number, freq: number): Float32Array {
  const obs = new Float32Array(rows * client.obsDim)
  for (let i = 0; i < obs.length; i++) obs[i] = Math.sin(i * freq) * scale
  if (client.vision) {
    const level = openLoader().gameLevel
    assert.ok(level !== null)
    const slot = client.trackSlot(level)
    for (let b = 0; b < rows; b++) {
      obs[b * client.obsDim] = slot
      obs[b * client.obsDim + 1] = 0
    }
  }
  return obs
}

test('ANE inference client evaluates all tiers synchronously on Apple Silicon', { skip: !aneProbe.available ? aneProbe.reason : false }, () => {
  const client = new AneInferenceClient()
  try {
    assert.equal(client.numTiers, 4)
    const obs = testObs(client, 7, 1, 0.13)
    for (let tier = 0; tier < client.numTiers; tier++) {
      const out = client.evalBatch(tier, obs, 7)
      assert.equal(out.length, 7 * 10)
      for (let i = 0; i < out.length; i++) assert.ok(Number.isFinite(out[i]), `tier ${tier} out[${i}] finite`)
    }
  } finally {
    client.close()
  }
})

test('mixed-tier batches match per-tier evaluation', { skip: !aneProbe.available ? aneProbe.reason : false }, () => {
  const client = new AneInferenceClient()
  try {
    const n = Math.min(7, client.numTiers * 2)
    const tiers = Array.from({ length: n }, (_, i) => i % client.numTiers)
    const obs = testObs(client, n, 1.5, 0.37)
    const mixed = Float32Array.from(client.evalMixed(tiers, obs, n))
    for (let b = 0; b < n; b++) {
      const one = client.evalBatch(tiers[b], obs.subarray(b * client.obsDim, (b + 1) * client.obsDim), 1)
      for (let j = 0; j < OUT_STRIDE; j++) assert.ok(Math.abs(one[j] - mixed[b * OUT_STRIDE + j]) < 1e-3, `row ${b} out ${j}`)
    }
  } finally {
    client.close()
  }
})

test('batched lockstep neural bots ride exactly like unbatched ones', { skip: !aneProbe.available ? aneProbe.reason : false }, () => {
  const client = new AneInferenceClient()
  try {
    const ride = (batched: boolean) => {
      const batcher = batched ? new NeuralBatcher(client) : null
      const riders = [0.95, 0.6].map((skill) => {
        const loader = openLoader()
        loader.loadLevel(1, 2)
        const sim = new RiderSim(loader)
        sim.physics.setMode(1)
        sim.physics.setMotoLeague(2)
        const policy = new NeuralPolicy(skill, client, null, mulberry32(7), batcher)
        sim.spawn(0, policy, [])
        return { sim, policy }
      })
      const trace: number[] = []
      for (let tick = 1; tick <= 150; tick++) {
        let live = riders.map((r) => r.sim.tickSteps(tick * TICK_MS, r.policy, batched))
        while (live.length > 0) {
          live = live.filter((g) => !g.next().done)
          batcher?.flush()
        }
        for (const r of riders) trace.push(r.sim.progressF16())
      }
      return trace
    }
    assert.deepEqual(ride(true), ride(false))
  } finally {
    client.close()
  }
})

test('BotDriver and HostedServer run neural bots on ANE end to end', { skip: !aneProbe.available ? aneProbe.reason : false, timeout: 15000 }, async () => {
  const loader = openLoader()
  const config = { serverName: 'ANE Test', timeLimitS: 60, bots: 4, level: 0, track: 0, league: 2, botMode: 'neural' as const }
  const match = new Match(config, loader.levelNames, 0)
  const driver = new BotDriver(loader, match, config)
  assert.equal(driver.isNeural(), true)
  driver.onMap(match.getMap())
  for (let now = match.getMap().startsAt; now < match.getMap().startsAt + 3000; now += TICK_MS) {
    driver.tick(now)
  }
  driver.dispose()

  const server = await HostedServer.start(config, packBytes, { log: () => {} })
  try {
    assert.equal(server.beaconPayload().botMode, 'neural')
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/`)
    const msgs: unknown[] = []
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout waiting for neural bot ghosts')), 8000)
      ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: 'Host', clientId: 'ane1', hostToken: server.hostToken })))
      ws.on('message', (d) => {
        const parsed = parseS2C(d.toString())
        if (parsed) msgs.push(parsed)
        if (parsed?.t === 'ghosts') {
          clearTimeout(timer)
          resolve()
        }
      })
      ws.on('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
    })
    const welcome = msgs.find((m): m is Extract<ReturnType<typeof parseS2C>, { t: 'welcome' }> => (m as { t?: string }).t === 'welcome')
    assert.equal(welcome?.server.botMode, 'neural')
    ws.close()
  } finally {
    server.stop('stopped')
  }
})
