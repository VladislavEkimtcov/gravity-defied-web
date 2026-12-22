// Rainbow Road - AI builder: a small conv net that guesses what the bot panel (RoadJudge.ts) will say
// about a piece of road, in a couple of milliseconds instead of seconds. The server drafts many
// candidates and lets the bots ride only the ones the critic likes; the bots still have the last word.
// Trained on the panel's verdicts by ml/train_road_critic.py, which also writes the weights file.
import fs from 'node:fs'
import path from 'node:path'
import type { RainbowDelta } from '../../src/mp/rainbowAi.ts'
import { ANE_REPO_ROOT } from './AneClient.ts'

export const ROAD_CRITIC_PATH = path.join(ANE_REPO_ROOT, 'server/bots/weights/road_critic.bin')

const LEAD = 16
const PIECE = 32
const LEN = LEAD + PIECE
const FEATURES = 8
const KERNEL = 5
/** Difficulty bands of 0.1, then "impassable". */
const BANDS = 10

const silu = (v: number) => v / (1 + Math.exp(-v))

export class RoadCritic {
  private readonly t: Record<string, Float32Array>
  private readonly channels: number
  private readonly hidden: number
  /** An input and the output the trainer got for it, to check this port against (server/roadCritic.test.ts). */
  readonly example: { lead: RainbowDelta[]; piece: RainbowDelta[]; probs: number[] }

  constructor(file: Uint8Array) {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
    const headerLen = view.getUint32(0, true)
    const h = JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + headerLen))) as {
      format: number
      channels: number
      hidden: number
      tensors: [string, number[]][]
      example: RoadCritic['example']
    }
    if (h.format !== 1) throw new Error(`unknown road critic format ${h.format}`)
    this.channels = h.channels
    this.hidden = h.hidden
    this.example = h.example
    this.t = {}
    let at = 4 + headerLen
    for (const [name, shape] of h.tensors) {
      const n = shape.reduce((a, b) => a * b, 1)
      if (at + n * 4 > file.byteLength) throw new Error('road critic weights are truncated')
      const data = new Float32Array(n)
      for (let i = 0; i < n; i++) data[i] = view.getFloat32(at + i * 4, true)
      this.t[name] = data
      at += n * 4
    }
  }

  static load(file = ROAD_CRITIC_PATH): RoadCritic {
    return new RoadCritic(fs.readFileSync(file))
  }

  /** Probability of each difficulty band (0..0.1, ... 0.9..1), then of "impassable". */
  predict(piece: readonly RainbowDelta[], lead: readonly RainbowDelta[]): Float64Array {
    const c = this.channels
    const x = this.conv(0, features(piece, lead), FEATURES, 1)
    for (const layer of [1, 2]) {
      const y = this.conv(layer, x, c, 1 << layer)
      for (let i = 0; i < x.length; i++) x[i] += y[i]
    }
    // Mean and max over the piece, then over the lead.
    const pooled = new Float64Array(4 * c)
    for (const [at, from, to] of [[0, LEAD, LEN], [2 * c, 0, LEAD]]) {
      for (let k = 0; k < c; k++) {
        let sum = 0
        let max = -Infinity
        for (let p = from; p < to; p++) {
          const v = x[k * LEN + p]
          sum += v
          if (v > max) max = v
        }
        pooled[at + k] = sum / (to - from)
        pooled[at + c + k] = max
      }
    }
    const h = linear(pooled, this.t['hidden.weight'], this.t['hidden.bias'], this.hidden)
    for (let i = 0; i < h.length; i++) h[i] = silu(h[i])
    const out = linear(h, this.t['out.weight'], this.t['out.bias'], BANDS + 1)
    const max = Math.max(...out)
    let sum = 0
    for (let i = 0; i < out.length; i++) sum += out[i] = Math.exp(out[i] - max)
    for (let i = 0; i < out.length; i++) out[i] /= sum
    return out
  }

  /** How likely the bots are to pass this piece and find it within `tolerance` of `target`: 0..1. */
  score(piece: readonly RainbowDelta[], lead: readonly RainbowDelta[], target: number, tolerance: number): number {
    const p = this.predict(piece, lead)
    const lo = (target - tolerance) * BANDS
    const hi = (target + tolerance) * BANDS
    let near = 0
    let passable = 0
    for (let b = 0; b < BANDS; b++) {
      near += p[b] * Math.max(0, Math.min(hi, b + 1) - Math.max(lo, b))
      passable += p[b]
    }
    // Any passable road still beats a bridge.
    return near + 0.25 * passable
  }

  private conv(layer: number, x: Float64Array, inputs: number, dilation: number): Float64Array {
    const w = this.t[`conv.${layer}.weight`]
    const bias = this.t[`conv.${layer}.bias`]
    const out = new Float64Array(this.channels * LEN)
    const pad = ((KERNEL - 1) / 2) * dilation
    // Zero-padded copy, so all five taps go in one pass over the row (about 3x faster than tap by tap).
    const width = LEN + 2 * pad
    const px = new Float64Array(inputs * width)
    for (let i = 0; i < inputs; i++) px.set(x.subarray(i * LEN, (i + 1) * LEN), i * width + pad)
    const [d1, d2, d3, d4] = [dilation, 2 * dilation, 3 * dilation, 4 * dilation]
    const acc = new Float64Array(LEN)
    for (let o = 0; o < this.channels; o++) {
      acc.fill(bias[o])
      for (let i = 0; i < inputs; i++) {
        const at = (o * inputs + i) * KERNEL
        const w0 = w[at]
        const w1 = w[at + 1]
        const w2 = w[at + 2]
        const w3 = w[at + 3]
        const w4 = w[at + 4]
        for (let p = 0, q = i * width; p < LEN; p++, q++) {
          acc[p] += w0 * px[q] + w1 * px[q + d1] + w2 * px[q + d2] + w3 * px[q + d3] + w4 * px[q + d4]
        }
      }
      for (let p = 0; p < LEN; p++) out[o * LEN + p] = silu(acc[p])
    }
    return out
  }
}

function linear(x: Float64Array, w: Float32Array, bias: Float32Array, size: number): Float64Array {
  const out = new Float64Array(size)
  for (let o = 0; o < size; o++) {
    let v = bias[o]
    for (let i = 0; i < x.length; i++) v += w[o * x.length + i] * x[i]
    out[o] = v
  }
  return out
}

/** Same as features() in ml/train_road_critic.py: the lead right-aligned, the piece after it, gaps 0. */
function features(piece: readonly RainbowDelta[], lead: readonly RainbowDelta[]): Float64Array {
  const f = new Float64Array(FEATURES * LEN)
  const put = (p: number, [rawDx, dy]: RainbowDelta, isLead: boolean) => {
    const dx = Math.max(1, rawDx)
    const v = [dx / 32, Math.log(dx) / 3, dy / 32, (Math.sign(dy) * Math.log1p(Math.abs(dy))) / 3, Math.atan(dy / dx), isLead ? 1 : 0, 1, dx <= 2 && Math.abs(dy) >= 8 ? 1 : 0]
    for (let k = 0; k < FEATURES; k++) f[k * LEN + p] = v[k]
  }
  const l = lead.slice(-LEAD)
  for (const [i, d] of l.entries()) put(LEAD - l.length + i, d, true)
  for (const [i, d] of piece.slice(0, PIECE).entries()) put(LEAD + i, d, false)
  return f
}
