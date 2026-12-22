// Headless LAN server: npm run server -- --name "LAN Party" --level 0 --track 0 --league 1 --time 120 --bots 3 [--neural] [--talk ru|en|off] [--swear] [--rainbow next|markov|ai | --battle-royale] [--pack file.mrg]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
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
    rainbow: { type: 'string' },
    'battle-royale': { type: 'boolean', default: false },
    /** The mode's old name. */
    career: { type: 'boolean', default: false },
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

if (values.rainbow !== undefined && !['next', 'markov', 'ai'].includes(values.rainbow)) {
  console.error(`[gdmp] --rainbow takes next, markov or ai (got ${values.rainbow})`)
  process.exit(1)
}
const battleRoyale = values['battle-royale'] || values.career
if (battleRoyale && values.rainbow !== undefined) {
  console.error('[gdmp] choose one of --battle-royale and --rainbow')
  process.exit(1)
}
if (values.rainbow === 'ai') {
  const probe = probeTrackBuilder()
  if (!probe.available) {
    console.error(`[gdmp] --rainbow ai requires the track builder: ${probe.reason ?? 'unavailable'}`)
    process.exit(1)
  }
}

if (values.rainbow === 'markov' && !markovBankAvailable()) {
  console.error(`[gdmp] --rainbow markov needs the chunk bank ${path.relative(repoRoot, MARKOV_BANK_PATH)} (node scripts/build_markov_chunks.ts)`)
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
    ...(values.rainbow !== undefined ? { afterFinish: `rainbow-${values.rainbow}` } : battleRoyale ? { afterFinish: 'career-runner' } : {}),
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
