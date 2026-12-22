// The chat model, run by ml/chat_worker.py (MLX on the GPU) in a child process at low priority.
//
// Hardware check before it may speak: Apple silicon, enough memory, the Python env and a
// trained run present (GD_CHAT_MODEL, or ml/runs/chat), then a warm-up generation that must be
// fast enough for at least the smallest prompt. Afterwards every reply's speed feeds the
// governor; a stalled or dead worker hands the kids back to canned lines.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { personaMix } from './kids.ts'
import type { ChatBackend, ChatReply, ChatRequest } from './types.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const MIN_MEM_BYTES = 8 * 1024 ** 3
const READY_TIMEOUT_MS = 90000
/** Covers the longest reply (28 tokens) at the slowest model tier (220 ms/token). */
const REPLY_TIMEOUT_MS = 9000
/** Consecutive timeouts before the worker counts as stalled. */
const MAX_TIMEOUTS = 2

export type ModelProbe = { ok: true; python: string; run: string } | { ok: false; reason: string }

export function probeChatModel(env: NodeJS.ProcessEnv = process.env): ModelProbe {
  if (env.GD_CHAT_MODEL === 'off') return { ok: false, reason: 'disabled (GD_CHAT_MODEL=off)' }
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return { ok: false, reason: 'needs Apple silicon (MLX)' }
  if (os.totalmem() < MIN_MEM_BYTES) return { ok: false, reason: `needs ${MIN_MEM_BYTES / 1024 ** 3} GB of memory` }
  const python = path.join(repoRoot, 'ml/.venv/bin/python')
  if (!fs.existsSync(python)) return { ok: false, reason: 'no ml/.venv (see ml/brief/README.md)' }
  const run = env.GD_CHAT_MODEL !== undefined ? path.resolve(env.GD_CHAT_MODEL) : path.join(repoRoot, 'ml/runs/chat')
  if (!fs.existsSync(path.join(run, 'adapters.safetensors'))) return { ok: false, reason: `no trained chat model at ${path.relative(repoRoot, run)}` }
  return { ok: true, python, run }
}

type Pending = { resolve: (r: ChatReply | null) => void; timer: NodeJS.Timeout }
type Queued = { req: object; timeoutMs: number; resolve: (r: ChatReply | null) => void }

export class ModelClient implements ChatBackend {
  readonly name = 'model'
  private proc: ChildProcessWithoutNullStreams | null = null
  private nextId = 1
  private readonly pending = new Map<number, Pending>()
  /** Waiting for the worker, which takes one request at a time; answers to humans go in front. */
  private readonly queue: Queued[] = []
  private timeouts = 0
  private healthy = false
  /** Called when the worker becomes unusable (exit, stall). */
  onDown: ((reason: string) => void) | null = null

  /** Starts the worker and warms it up; resolves the measured ms per token, or throws. */
  static async start(probe: Extract<ModelProbe, { ok: true }>, log: (l: string) => void, maxMsPerToken: number): Promise<{ client: ModelClient; msPerToken: number }> {
    const c = new ModelClient()
    const proc = spawn(probe.python, [path.join(repoRoot, 'ml/chat_worker.py'), '--run', probe.run], { stdio: ['pipe', 'pipe', 'pipe'] })
    c.proc = proc
    try {
      if (proc.pid !== undefined) os.setPriority(proc.pid, 10) // riding comes first
    } catch {
      /* not allowed: keep normal priority */
    }
    proc.stderr.on('data', () => {}) // MLX/transformers warnings
    const lines = readline.createInterface({ input: proc.stdout })
    const ready = new Promise<{ ready: boolean; error?: string; load_ms?: number }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('worker did not start in time')), READY_TIMEOUT_MS)
      lines.once('line', (l) => {
        clearTimeout(timer)
        try {
          resolve(JSON.parse(l))
        } catch {
          reject(new Error(`bad worker output: ${l.slice(0, 80)}`))
        }
      })
      proc.once('exit', (code) => reject(new Error(`worker exited (${code})`)))
    })
    try {
      const r = await ready
      if (!r.ready) throw new Error(r.error ?? 'worker failed to load')
      lines.on('line', (l) => c.onLine(l))
      proc.on('exit', (code) => c.down(`worker exited (${code})`))
      c.healthy = true
      // Warm-up: the first call compiles kernels; the second is the honest speed.
      const probeReq = warmupRequest()
      await c.call(probeReq, READY_TIMEOUT_MS)
      const w = await c.call(probeReq, REPLY_TIMEOUT_MS)
      if (w === null || w.tokens === 0) throw new Error('warm-up generation failed')
      const msPerToken = w.ms / w.tokens
      log(`[chat] model ${path.basename(probe.run)} loaded in ${r.load_ms ?? '?'} ms, ${msPerToken.toFixed(0)} ms/token`)
      if (msPerToken > maxMsPerToken) throw new Error(`too slow here (${msPerToken.toFixed(0)} ms/token, limit ${maxMsPerToken})`)
      return { client: c, msPerToken }
    } catch (err) {
      c.close()
      throw err
    }
  }

  private onLine(l: string): void {
    let r: { id?: number; text?: string; ms?: number; tokens?: number }
    try {
      r = JSON.parse(l)
    } catch {
      return
    }
    const p = typeof r.id === 'number' ? this.pending.get(r.id) : undefined
    if (p === undefined) return
    this.pending.delete(r.id as number)
    clearTimeout(p.timer)
    this.timeouts = 0
    this.next()
    p.resolve(typeof r.text === 'string' && r.text.length > 0 ? { text: r.text, ms: r.ms ?? 0, tokens: r.tokens ?? 0 } : null)
  }

  private call(req: object, timeoutMs: number, first = false): Promise<ChatReply | null> {
    if (this.proc === null || !this.healthy) return Promise.resolve(null)
    return new Promise((resolve) => {
      if (first) this.queue.unshift({ req, timeoutMs, resolve })
      else this.queue.push({ req, timeoutMs, resolve })
      this.next()
    })
  }

  /** Hands the worker its next request, so the timeout covers only that request's own work. */
  private next(): void {
    if (this.proc === null || !this.healthy || this.pending.size > 0) return
    const q = this.queue.shift()
    if (q === undefined) return
    const id = this.nextId++
    const timer = setTimeout(() => {
      this.pending.delete(id)
      q.resolve(null)
      if (++this.timeouts >= MAX_TIMEOUTS) this.down('worker stalled')
      else this.next()
    }, q.timeoutMs)
    this.pending.set(id, { resolve: q.resolve, timer })
    this.proc.stdin.write(JSON.stringify({ id, ...q.req }) + '\n')
  }

  generate(req: ChatRequest): Promise<ChatReply | null> {
    return this.call(
      {
        handle: req.kid.handle,
        card: req.kid.card,
        lang: req.lang,
        mat: req.mat,
        ctx: req.ctx,
        size: req.size,
        max_tokens: req.maxTokens,
        mix: personaMix(req.kid),
        // Answers stay closer to the point when sampled colder.
        temp: req.answer ? 0.5 : 0.7 + 0.2 * req.kid.talk,
        ...(req.answer ? { answer: true } : {}),
        ...(req.candidates !== undefined ? { n: req.candidates } : {}),
      },
      REPLY_TIMEOUT_MS,
      req.answer,
    )
  }

  private down(reason: string): void {
    if (!this.healthy) return
    this.healthy = false
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.resolve(null)
    }
    this.pending.clear()
    for (const q of this.queue.splice(0)) q.resolve(null)
    this.onDown?.(reason)
    this.close()
  }

  close(): void {
    this.healthy = false
    this.proc?.kill()
    this.proc = null
  }
}

function warmupRequest(): object {
  return {
    handle: 'DimON',
    card: 'Class clown.',
    lang: 'ru',
    mat: false,
    ctx: {
      map: { track: 'Intro', level: 0, track_no: 1, league: 1 },
      phase: 'race',
      left_s: 100,
      me: null,
      standings: [],
      events: ['Vasya crashed at 40% (2nd crash this map)'],
      chat: [],
      task: "react to Vasya's crash",
    },
    size: 'full',
    max_tokens: 16,
    mix: [0, 0, 0, 0, 0.3, 0.7],
    temp: 0.8,
  }
}
