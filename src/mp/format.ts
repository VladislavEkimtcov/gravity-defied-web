/** `m:ss.cc`, the same format as GameCanvas.drawTime. */
export function formatRunTime(cs: number): string {
  const total = Math.max(0, Math.trunc(cs))
  const seconds = Math.trunc(total / 100)
  const centis = total % 100
  const ss = seconds % 60
  return `${Math.trunc(seconds / 60)}:${ss < 10 ? '0' : ''}${ss}.${centis < 10 ? '0' : ''}${centis}`
}

/** `m:ss` of a millisecond duration, rounded up to the next second. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const ss = total % 60
  return `${Math.trunc(total / 60)}:${ss < 10 ? '0' : ''}${ss}`
}

/** Whole percent of a progress value (0..65536 = 0..100%; can exceed 100% past the finish). */
export function formatPercent(f16: number): string {
  return `${Math.floor((Math.max(0, f16) * 100) / 65536)}%`
}
