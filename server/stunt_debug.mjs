// Calibration: resting clearance of wheel centres over the surface line, perspective-aware.
import { GamePhysics } from '../src/GamePhysics.ts'
import { openLoader } from './testUtil.ts'

const loader = openLoader()
loader.loadLevel(1, 1)
const p = new GamePhysics(loader, 'sim')
p.setMode(1)
p.setMotoLeague(1)
const level = loader.gameLevel

const off = (yF16) => (yF16 >> 1) - 65536 // perspective on
const clearance = () => {
  const f = p.getSimPart(1)
  const b = p.getSimPart(2)
  return {
    front: off(f.yF16) - level.surfaceYAtLevelX(f.xF16 >> 1),
    rear: off(b.yF16) - level.surfaceYAtLevelX(b.xF16 >> 1),
  }
}

// Let the bike settle with no input.
for (let i = 0; i < 600; i++) {
  p.setInputDirection(0, 0)
  if (p.updatePhysics() === 5) p.resetSmth(true)
}
const samples = []
for (let i = 0; i < 200; i++) {
  p.setInputDirection(0, 0)
  p.updatePhysics()
  samples.push(clearance())
}
console.log('settled clearance samples (F15):', JSON.stringify(samples.slice(0, 6)))
const front = samples.map((s) => s.front)
const rear = samples.map((s) => s.rear)
console.log('front min/max:', Math.min(...front), Math.max(...front))
console.log('rear min/max:', Math.min(...rear), Math.max(...rear))
console.log('front radius F15:', p.bikeParts[1].collisionRadiusF16 >> 1, 'rear radius F15:', p.bikeParts[2].collisionRadiusF16 >> 1)
