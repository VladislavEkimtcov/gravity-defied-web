/**
 * Undo history for a pack whose tracks are never changed in place: an edit puts a new Track object into
 * the level's array, so a step only has to remember the objects that were swapped. A track step costs
 * one track; a list step (add, delete, reorder) costs the three level arrays of references.
 */
import type { Pack, Track } from './mrg.ts'

export interface View {
  level: number
  track: number
  /** Selected point indices. */
  selection: number[]
}

interface Base {
  label: string
  /** Steps with the same key, made within MERGE_MS of each other, become one (typing, nudging). */
  mergeKey?: string
  at: number
  viewBefore: View
  viewAfter: View
}

interface TrackStep extends Base {
  kind: 'track'
  level: number
  index: number
  before: Track
  after: Track
}

interface ListStep extends Base {
  kind: 'list'
  before: Track[][]
  after: Track[][]
}

export type Step = TrackStep | ListStep

const MERGE_MS = 1500
const MAX_BYTES = 64 * 1024 * 1024
const MAX_STEPS = 500

function size(step: Step): number {
  return step.kind === 'track' ? 64 + step.after.points.length * 40 : 64 + step.before.reduce((n, l) => n + l.length * 8, 0) * 2
}

export class History {
  private undoStack: Step[] = []
  private redoStack: Step[] = []
  private bytes = 0

  private readonly pack: () => Pack

  constructor(pack: () => Pack) {
    this.pack = pack
  }

  canUndo(): boolean {
    return this.undoStack.length > 0
  }

  canRedo(): boolean {
    return this.redoStack.length > 0
  }

  clear(): void {
    this.undoStack = []
    this.redoStack = []
    this.bytes = 0
  }

  /** Labels for a history list: past steps (oldest first), then undone steps (next redo first). */
  labels(): { past: string[]; future: string[] } {
    return { past: this.undoStack.map((s) => s.label), future: this.redoStack.map((s) => s.label).reverse() }
  }

  /** Records that the track at (level, index) was replaced by `after`. */
  recordTrack(label: string, level: number, index: number, before: Track, after: Track, viewBefore: View, viewAfter: View, mergeKey?: string): void {
    const top = this.undoStack[this.undoStack.length - 1]
    const now = Date.now()
    if (mergeKey !== undefined && top?.kind === 'track' && top.mergeKey === mergeKey && top.level === level && top.index === index && now - top.at < MERGE_MS) {
      this.bytes -= size(top)
      top.after = after
      top.at = now
      top.viewAfter = viewAfter
      this.bytes += size(top)
      this.redoStack = []
      return
    }
    this.push({ kind: 'track', label, mergeKey, at: now, level, index, before, after, viewBefore, viewAfter })
  }

  /** Records a change to the track lists; `before` is a copy of the level arrays from before it. */
  recordList(label: string, before: Track[][], viewBefore: View, viewAfter: View): void {
    const after = this.pack().levels.map((l) => l.slice())
    this.push({ kind: 'list', label, at: Date.now(), before, after, viewBefore, viewAfter })
  }

  private push(step: Step): void {
    this.undoStack.push(step)
    this.bytes += size(step)
    this.redoStack = []
    while (this.undoStack.length > 1 && (this.bytes > MAX_BYTES || this.undoStack.length > MAX_STEPS)) {
      const old = this.undoStack.shift() as Step
      this.bytes -= size(old)
    }
  }

  private apply(step: Step, forward: boolean): void {
    const pack = this.pack()
    if (step.kind === 'track') {
      pack.levels[step.level][step.index] = forward ? step.after : step.before
    } else {
      const src = forward ? step.after : step.before
      pack.levels = [src[0].slice(), src[1].slice(), src[2].slice()]
    }
  }

  /** Undoes one step; returns the view to show, or null. */
  undo(): View | null {
    const step = this.undoStack.pop()
    if (step === undefined) return null
    this.bytes -= size(step)
    this.apply(step, false)
    this.redoStack.push(step)
    return step.viewBefore
  }

  redo(): View | null {
    const step = this.redoStack.pop()
    if (step === undefined) return null
    this.apply(step, true)
    this.undoStack.push(step)
    this.bytes += size(step)
    return step.viewAfter
  }
}
