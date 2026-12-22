// Headless LAN server: npm run server -- --name "LAN Party" --level 0 --track 0 --league 1 --time 120 --bots 3 [--neural] [--talk ru|en|off] [--swear] [--goal time-attack|furthest|battle-royale] [--road track|next-tracks|markov|ai] [--pack file.mrg]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { GOALS, ROADS_FOR, isGoal, modeOf } from '../src/mp/modes.ts'
import { clampHostConfig } from '../src/mp/protocol.ts'
import { HostedServer, loaderFromPack } from './GameServer.ts'
import { probeAne } from './bots/AneClient.ts'
import { MARKOV_BANK_PATH, markovBankAvailable } from './bots/MarkovBuilder.ts'
import { probeTrackBuilder } from './bots/TrackBuilderClient.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const { values } = parseArgs({
  options: {
    name: { type: 'string', default: 'LAN Party' },
    level: { type: 'string', default: '0' },
    track: { type: 'string', default: '0' },
    league: { type: 'string', default: '1' },
    time: { type: 'string', default: '120' },
    bots: { type: 'string', default: '0' },
    neural: { type: 'boolean', default: false },
    talk: { type: 'string', default: 'ru' },
    swear: { type: 'boolean', default: false },
    goal: { type: 'string', default: 'time-attack' },
    /** Default: the goal's own (modes.ts). */
    road: { type: 'string' },
    pack: { type: 'string' },
  },
})

const packPath = values.pack !== undefined ? path.resolve(process.cwd(), values.pack) : path.join(repoRoot, 'src/assets/levels.mrg')
const bytes = new Uint8Array(fs.readFileSync(packPath))
let trackCounts: number[]
try {
  trackCounts = loaderFromPack(bytes).levelNames.map((n) => n.length)
} catch (err) {
  console.error(`Invalid level pack ${packPath}: ${(err as Error).message}`)
  process.exit(1)
}

if (values.neural) {
  const probe = probeAne()
  if (!probe.available) {
    console.error(`[gdmp] --neural requires Apple Neural Engine: ${probe.reason ?? 'unavailable'}`)
    process.exit(1)
  }
}

if (!isGoal(values.goal)) {
  console.error(`[gdmp] --goal takes ${GOALS.join(', ')} (got ${values.goal})`)
  process.exit(1)
}
const mode = modeOf(values)
if (values.road !== undefined && values.road !== mode.road) {
  console.error(`[gdmp] --road with --goal ${mode.goal} takes ${ROADS_FOR[mode.goal].join(', ')} (got ${values.road})`)
  process.exit(1)
}
if (mode.road === 'ai') {
  const probe = probeTrackBuilder()
  if (!probe.available) {
    console.error(`[gdmp] --road ai requires the track builder: ${probe.reason ?? 'unavailable'}`)
    process.exit(1)
  }
}
if (mode.road === 'markov' && !markovBankAvailable()) {
  console.error(`[gdmp] --road markov needs the chunk bank ${path.relative(repoRoot, MARKOV_BANK_PATH)} (node scripts/build_markov_chunks.ts)`)
  process.exit(1)
}

const config = clampHostConfig(
  {
    serverName: values.name,
    level: Number(values.level),
    track: Number(values.track),
    league: Number(values.league),
    timeLimitS: Number(values.time),
    bots: Number(values.bots),
    ...(values.neural ? { botMode: 'neural' } : {}),
    botTalk: values.talk,
    botSwear: values.swear,
    ...mode,
  },
  trackCounts,
)

const server = await HostedServer.start(config, bytes, {
  onStopped: (reason) => {
    console.log(`[gdmp] server closed (${reason})`)
    setTimeout(() => process.exit(0), 300)
  },
})
console.log(`[gdmp] dedicated server ready: ws://0.0.0.0:${server.port}/ — pack ${path.basename(packPath)}. Ctrl-C to stop.`)

process.on('SIGINT', () => server.stop('stopped'))
process.on('SIGTERM', () => server.stop('stopped'))
