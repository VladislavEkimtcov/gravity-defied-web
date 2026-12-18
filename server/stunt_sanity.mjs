// Sanity check: ride real physics through the StuntTracker and confirm it detects stunts.
import { GamePhysics } from '../src/GamePhysics.ts'
import { openLoader } from './testUtil.ts'
import { StuntTracker } from '../src/mp/StuntTracker.ts'

const loader = openLoader()
loader.loadLevel(1, 1)
const p = new GamePhysics(loader, 'sim')
p.setMode(1)
p.setMotoLeague(1)
const level = loader.gameLevel
if (level === null) throw new Error('no level')
const tracker = new StuntTracker(p, (x) => level.surfaceYAtLevelX(x))

const reports = []
for (let i = 0; i < 20000; i++) {
  // Chaotic inputs: full throttle, alternate lean.
  const lean = Math.sin(i / 9) > 0 ? 1 : -1
  p.setInputDirection(1, lean)
  const r = p.updatePhysics()
  tracker.step()
  for (const s of tracker.takeReports()) reports.push(s)
  if (r === 5) {
    p.resetSmth(true)
    tracker.reset()
  }
}
console.log('stunts:', JSON.stringify(reports.slice(0, 20), null, 0))
console.log('total:', reports.length)
