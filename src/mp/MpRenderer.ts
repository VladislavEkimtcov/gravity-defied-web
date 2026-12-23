// Ghosts, HUD timers, leader markers and the results screen (multi.md §7.6, §8).
import { FlagAnimation } from '../FlagAnimation.ts'
import { GameCanvas, type MpRenderHooks, type Rect } from '../GameCanvas.ts'
import { GamePhysics } from '../GamePhysics.ts'
import { LevelLoader } from '../LevelLoader.ts'
import { themeManager } from '../ThemeManager.ts'
import { Font } from '../lcdui/Font.ts'
import { FontStorage } from '../lcdui/FontStorage.ts'
import { Graphics } from '../lcdui/Graphics.ts'
import { formatClock, formatPercent, formatRunTime } from './format.ts'
import { GHOST_ALPHA, botAlpha, stepFade } from './ghostFade.ts'
import { FLAG_DOWN_SEQUENCE } from './hudIconData.ts'
import { segmentAt } from './road.ts'
import { GHOST_INTERP_DELAY_MS, RESULTS_MS, eliminationOrder, splitStandings } from './protocol.ts'
import type { MpSession } from './MpSession.ts'

const GHOST_MARGIN_PX = 24
/** Milliseconds for a rainbow ghost to cycle through every hue. */
const RAINBOW_PERIOD_MS = 1200

/** The current hue of a rainbow ghost; each one starts at its own offset. */
function rainbowHue(id: string): number {
  let offset = 0
  for (let i = 0; i < id.length; i++) offset = (offset * 31 + id.charCodeAt(i)) % 360
  return Math.floor(offset + (performance.now() % RAINBOW_PERIOD_MS) * (360 / RAINBOW_PERIOD_MS)) % 360
}

/** Items side by side, in as many lines as it takes to keep each within `width`. */
function wrapItems(items: readonly string[], font: Font, width: number): string[] {
  const lines: string[] = []
  for (const item of items) {
    const longer = lines.length === 0 ? item : `${lines[lines.length - 1]}   ${item}`
    if (lines.length > 0 && font.stringWidth(longer) <= width) lines[lines.length - 1] = longer
    else lines.push(item)
  }
  return lines
}

const ICON_H = 13
/** Opacity of your own bike in Battle Royale's afterlife. */
const AFTERLIFE_ALPHA = 0.4

export class MpRenderer implements MpRenderHooks {
  private readonly session: MpSession
  private readonly gameCanvas: GameCanvas
  private readonly levelLoader: LevelLoader
  private readonly primary: GamePhysics
  private readonly puppet: GamePhysics
  private readonly spectatePuppet: GamePhysics
  /** How far bots have given way to your bike: 0 while you aren't riding, 1 while you are. */
  private botFade = 0
  private botFadeAt = 0

  constructor(session: MpSession, gameCanvas: GameCanvas, levelLoader: LevelLoader, primary: GamePhysics) {
    this.session = session
    this.gameCanvas = gameCanvas
    this.levelLoader = levelLoader
    this.primary = primary
    this.puppet = new GamePhysics(levelLoader, 'puppet')
    this.spectatePuppet = new GamePhysics(levelLoader, 'puppet')
  }

  isSpectating(): boolean {
    return this.session.isSpectating()
  }

  getCameraPhysics(): GamePhysics | null {
    const held = this.session.getHeldSpectateSnap()
    if (held !== null) {
      this.spectatePuppet.copyDisplaySettingsFrom(this.primary)
      this.spectatePuppet.applyRenderSnapshot(held)
      return this.spectatePuppet
    }
    const targetId = this.session.getSpectateTargetId()
    if (targetId === null) return null
    const sn = this.session.serverNow()
    const snap = this.session.ghosts.sample(targetId, sn - GHOST_INTERP_DELAY_MS, sn)
    if (snap === null) return null
    this.spectatePuppet.copyDisplaySettingsFrom(this.primary)
    this.spectatePuppet.applyRenderSnapshot(snap)
    return this.spectatePuppet
  }

  /** The spectated rider's progress bar: along the track, or along their segment with checkpoints. */
  getBarProgressF16(rider: GamePhysics): number {
    const progress = rider.getRunProgressF16()
    return this.session.ridesCheckpoints() ? progress % 65536 : progress
  }

  private tint(hue: number): string {
    return themeManager.isDark() ? `hsl(${hue} 85% 62%)` : `hsl(${hue} 85% 45%)`
  }

  private fg(g: Graphics): void {
    const [r, gg, b] = this.gameCanvas.getForegroundRgb()
    g.setColor(r, gg, b)
  }

  /** Whether you are riding right now: racing, not crashed and not watching someone else. */
  private isRiding(): boolean {
    return this.session.getState() === 'racing' && !this.session.isSpectating() && !this.primary.isBikeCrashed()
  }

  /** Distance on screen between a bike and yours, in logical px. */
  private distanceToLocalBike(bike: GamePhysics): number {
    const a = bike.bikeParts[0].motoComponents[5]
    const b = this.primary.bikeParts[0].motoComponents[5]
    return Math.hypot(a.xF16 - b.xF16, a.yF16 - b.yF16) / (1 << 14)
  }

  drawGhosts(): void {
    const now = performance.now()
    this.botFade = stepFade(this.botFade, this.isRiding(), now - this.botFadeAt)
    this.botFadeAt = now
    const c = this.gameCanvas
    const self = this.session.getPlayerId()
    const holding = this.session.getHeldSpectateSnap() !== null
    const spectateTarget = holding ? null : this.session.getSpectateTargetId()
    const sn = this.session.serverNow()
    const renderAt = sn - GHOST_INTERP_DELAY_MS
    for (const entry of this.session.getRoster()) {
      if (entry.id === self || entry.id === spectateTarget) continue
      const snap = this.session.ghosts.sample(entry.id, renderAt, sn)
      if (snap === null) continue
      this.puppet.copyDisplaySettingsFrom(this.primary)
      this.puppet.applyRenderSnapshot(snap)
      const bbox = this.bikeBBox(this.puppet)
      if (bbox === null) continue
      const alpha = entry.isBot ? botAlpha(this.distanceToLocalBike(this.puppet), this.botFade) : GHOST_ALPHA
      c.beginGhostLayer(bbox)
      try {
        this.puppet.renderBikeOnly(c)
      } finally {
        c.endGhostLayer(this.tint(entry.fx === 'rainbow' ? rainbowHue(entry.id) : entry.hue), alpha)
      }
    }
  }

  /** Battle Royale: in the afterlife your bike is a faint ghost, which nobody else sees at all. */
  drawLocalBike(): boolean {
    if (this.session.isSpectating() || !this.session.isOut()) return false
    const bbox = this.bikeBBox(this.primary)
    if (bbox === null) return true
    const c = this.gameCanvas
    const [r, g, b] = c.getForegroundRgb()
    c.beginGhostLayer(bbox)
    try {
      this.primary.renderBikeOnly(c)
    } finally {
      c.endGhostLayer(`rgb(${r} ${g} ${b})`, AFTERLIFE_ALPHA)
    }
    return true
  }

  /** Screen bounds of a bike's parts ±24 px, or null when off-screen. */
  private bikeBBox(bike: GamePhysics): Rect | null {
    const c = this.gameCanvas
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (let i = 0; i < 6; i++) {
      const part = bike.bikeParts[i].motoComponents[5]
      const x = c.addDx(part.xF16 >> 14)
      const y = c.addDy(part.yF16 >> 14)
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
    const r = { x: Math.floor(minX - GHOST_MARGIN_PX), y: Math.floor(minY - GHOST_MARGIN_PX), w: 0, h: 0 }
    r.w = Math.ceil(maxX + GHOST_MARGIN_PX) - r.x
    r.h = Math.ceil(maxY + GHOST_MARGIN_PX) - r.y
    if (r.x > c.getWidth() || r.y > c.getHeight() || r.x + r.w < 0 || r.y + r.h < 0) return null
    return r
  }

  drawWorldOverlays(): void {
    this.drawSegmentLabels()
    const leader = this.session.getStandings().leader
    if (leader === null) return
    if (leader.kind === 'time') this.drawFinishLabel(leader.name, leader.timeCs)
    else this.drawFurthestFlag(leader.name, leader.progressF16)
  }

  private drawFinishLabel(name: string, timeCs: number): void {
    const anchor = this.gameCanvas.finishFlagScreen
    if (anchor === null) return
    const g = this.gameCanvas.getGraphics()
    g.setFont(FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL))
    this.fg(g)
    g.drawString(`${name} (${formatRunTime(timeCs)})`, anchor.x, anchor.topY - 6 - 4, Graphics.HCENTER | Graphics.BOTTOM)
  }

  /** Checkpoints: above each flag, the fastest rider of the segment that ends there. */
  private drawSegmentLabels(): void {
    const road = this.session.getRoad()
    const level = this.levelLoader.gameLevel
    if (road === null || level === null) return
    const c = this.gameCanvas
    const g = c.getGraphics()
    // In 3D a second flag stands on the far edge of the road, higher up on screen.
    const flagTop = LevelLoader.isEnabledPerspective ? 74 : 42
    for (const best of this.session.getSegmentBests()) {
      const point = level.pointPositions[road.checkpoints[best.seg + 1]?.point]
      if (point === undefined) continue
      const sx = c.addDx(point[0] >> 13)
      if (sx < -100 || sx > c.getWidth() + 100) continue
      g.setFont(FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL))
      this.fg(g)
      g.drawString(`${best.name} (${formatRunTime(best.timeCs)})`, sx, c.addDy(point[1] >> 13) - flagTop, Graphics.HCENTER | Graphics.BOTTOM)
    }
  }

  private drawFurthestFlag(name: string, progressF16: number): void {
    const level = this.levelLoader.gameLevel
    if (level === null || level.pointsCount < 2) return
    const c = this.gameCanvas
    const lx = level.progressToLevelX(progressF16)
    const ly = level.surfaceYAtLevelX(lx)
    const sx = c.addDx(lx >> 13)
    const sy = c.addDy(ly >> 13)
    if (sx < -100 || sx > c.getWidth() + 10 || sy < -40 || sy > c.getHeight() + 10) return
    const g = c.getGraphics()
    this.fg(g)
    g.drawLine(sx, sy, sx, sy + 24)
    const frame = FLAG_DOWN_SEQUENCE[Math.min(3, Math.max(0, FlagAnimation.time >> 16))]
    c.drawHudIcon(frame, sx, sy + 24 - 5)
    g.setFont(FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL))
    this.fg(g)
    g.drawString(name, sx + 14, sy + 24 - 2, Graphics.LEFT | Graphics.VCENTER)
  }

  drawHud(): void {
    const c = this.gameCanvas
    const g = c.getGraphics()
    const font = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM)
    const B = c.height2 - 6
    const baseline = B - c.getHudTextMetrics().descent
    const iconY = baseline - ICON_H + 1

    // Bottom right: stopwatch left of the existing run timer (m:ss.cc).
    if (!this.session.isSpectating()) {
      const run = formatRunTime(c.getMicro().gameTimeMs / 10)
      const prefix = run.slice(0, run.indexOf('.') + 1)
      c.drawHudIcon('stopwatch', c.width - 25 - font.stringWidth(prefix) - 4 - 11, iconY)
    }
    if (this.session.ridesCheckpoints()) this.drawSegmentHud(B - font.getHeight() - 2)

    // Bottom left: time left on the map, then the hourglass.
    const left = this.session.getTimeLeftMs()
    const text = formatClock(left)
    g.setFont(font)
    if (this.session.getState() === 'racing' && left < 10000) {
      if (themeManager.isDark()) g.setColor(255, 100, 100)
      else g.setColor(208, 0, 0)
    } else {
      this.fg(g)
    }
    g.drawString(text, 6, B, Graphics.LEFT | Graphics.BOTTOM)
    c.drawHudIcon('hourglass', 6 + font.stringWidth(text) + 4, iconY)
  }

  /** Battle Royale: how many are left once the knockouts have begun, or for those knocked out, whom to pass. */
  private battleText(): string | null {
    const { leader, rows } = this.session.getStandings()
    if (!rows.some((r) => r.out)) return null
    if (this.session.isOut() && !this.session.isSpectating()) return leader === null ? 'Afterlife' : `Afterlife: pass ${leader.name}`
    return `${rows.filter((r) => !r.out).length} left standing`
  }

  /** With checkpoints, above the run timer: who is still in, what is being timed, and for a moment the time just set. */
  private drawSegmentHud(bottom: number): void {
    const g = this.gameCanvas.getGraphics()
    const small = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL)
    const right = this.gameCanvas.width - 6
    g.setFont(small)
    this.fg(g)
    const lineH = small.getHeight() + 2
    const battle = this.battleText()
    if (battle !== null) g.drawString(battle, right, bottom - lineH, Graphics.RIGHT | Graphics.BOTTOM)
    if (this.session.isSpectating()) {
      const cam = this.getCameraPhysics()
      if (cam !== null) g.drawString(this.session.getSegmentName(Math.floor(cam.getRunProgressF16() / 65536)), right, bottom, Graphics.RIGHT | Graphics.BOTTOM)
      return
    }
    const toBeat = this.session.getTimeToBeat()
    g.drawString(`${this.session.getRunName()}${toBeat === null ? '' : `: beat ${formatRunTime(toBeat)}`}`, right, bottom, Graphics.RIGHT | Graphics.BOTTOM)
    const split = this.session.getLastSplit()
    if (split !== null) {
      g.drawString(`${this.session.getSegmentName(split.seg)}: ${formatRunTime(split.timeCs)}`, right, bottom - lineH * (battle === null ? 1 : 2), Graphics.RIGHT | Graphics.BOTTOM)
    }
  }

  drawScreenOverlays(): void {
    const state = this.session.getState()
    if (state === 'countdown') this.drawCountdown()
    else if (state === 'results') {
      this.dimScreen()
      if (this.session.ridesCheckpoints()) this.drawRoadResults()
      else this.drawResults()
    }
    if (this.session.isReconnecting()) {
      const g = this.gameCanvas.getGraphics()
      g.setFont(FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM))
      this.fg(g)
      g.drawString('Reconnecting…', this.gameCanvas.width >> 1, 4, Graphics.HCENTER | Graphics.TOP)
    }
  }

  private drawCountdown(): void {
    const map = this.session.getMap()
    if (map === null) return
    const secs = Math.ceil((map.startsAt - this.session.serverNow()) / 1000)
    if (secs < 1 || secs > 3) return
    const g = this.gameCanvas.getGraphics()
    g.setFont(FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_LARGE))
    this.fg(g)
    g.drawString(String(secs), this.gameCanvas.width >> 1, this.gameCanvas.height2 >> 1, Graphics.HCENTER | Graphics.VCENTER)
  }

  private dimScreen(): void {
    const c = this.gameCanvas
    const ctx = c.getGraphics().getContext()
    const [br, bg, bb] = c.getBackgroundRgb()
    ctx.save()
    ctx.globalAlpha = 0.75
    ctx.fillStyle = `rgb(${br} ${bg} ${bb})`
    ctx.fillRect(0, 0, c.width, c.height2)
    ctx.restore()
  }

  /**
   * Battle Royale results: the winner (last one standing, or furthest of those left), stunt king and
   * the order in which the others were knocked out, then the fastest rider of every segment, in as many columns as fit; what doesn't fit on one page takes turns until the next map.
   */
  private drawRoadResults(): void {
    const c = this.gameCanvas
    const g = c.getGraphics()
    const res = this.session.getResults()
    const map = this.session.getMap()
    const road = this.session.getRoad()
    if (res === null || map === null || road === null) return
    const large = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_LARGE)
    const medium = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM)
    const smallBold = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL)
    const small = FontStorage.getFont(Font.STYLE_PLAIN, Font.SIZE_SMALL)
    const cx = c.width >> 1
    const explorer = res.winner !== null && res.winner.kind === 'distance' ? res.winner : null
    const lastStanding = res.rows.length > 1 && res.rows.filter((r) => !r.out).length === 1
    const head: Array<[string, Font]> = [
      [lastStanding ? 'Last one standing!' : "Time's up!", large],
      [explorer === null ? 'No winner' : `Winner: ${explorer.name}`, medium],
    ]
    if (explorer !== null) head.push([this.session.getPlaceText(explorer.progressF16), small])
    if (res.stuntWinner !== null) head.push([`Stunt king: ${res.stuntWinner.name} (${res.stuntWinner.points} pts)`, small])
    const eliminated = eliminationOrder(res.rows)
    if (eliminated.length > 0) {
      head.push(['Elimination order', smallBold])
      for (const line of wrapItems(eliminated.map((name, i) => `${i + 1}. ${name}`), small, c.width - 12)) head.push([line, small])
    }

    const rows = res.segments.map((s) => [this.session.getSegmentName(s.seg), `${s.name}  ${formatRunTime(s.timeCs)}`] as const)
    const rowH = small.getHeight() + 3
    const nameW = rows.reduce((m, r) => Math.max(m, small.stringWidth(r[0])), 0)
    const colW = Math.min(c.width - 12, nameW + 12 + rows.reduce((m, r) => Math.max(m, small.stringWidth(r[1])), 0))
    const colGap = 24
    const gapAbove = (font: Font): number => (font === smallBold ? 6 : 0) // the heading of the order
    const headH = head.reduce((h, [, font]) => h + gapAbove(font) + font.getHeight() + 3, 0) + 6 + smallBold.getHeight() + 4
    const footH = 6 + small.getHeight()
    const maxRows = Math.max(1, Math.floor((c.height2 - 8 - headH - footH) / rowH))
    const maxCols = Math.max(1, Math.floor((c.width - 12 + colGap) / (colW + colGap)))
    const pages = Math.max(1, Math.ceil(rows.length / (maxRows * maxCols)))
    const shownFor = RESULTS_MS // the map may have ended before its time
    const left = Math.max(0, res.nextAt - this.session.serverNow())
    const page = Math.min(pages - 1, Math.max(0, Math.floor(((shownFor - left) * pages) / shownFor)))
    const shown = rows.slice(page * maxRows * maxCols, (page + 1) * maxRows * maxCols)
    const cols = Math.min(maxCols, Math.max(1, Math.ceil(shown.length / maxRows)))
    const perCol = Math.max(1, Math.ceil(shown.length / cols))

    let y = Math.max(4, (c.height2 - headH - perCol * rowH - footH) >> 1)
    this.fg(g)
    for (const [text, font] of head) {
      y += gapAbove(font)
      g.setFont(font)
      g.drawString(text, cx, y, Graphics.HCENTER | Graphics.TOP)
      y += font.getHeight() + 3
    }
    y += 6
    g.setFont(smallBold)
    g.drawString(`Fastest riders${pages > 1 ? ` (${page + 1}/${pages})` : ''}`, cx, y, Graphics.HCENTER | Graphics.TOP)
    y += smallBold.getHeight() + 4
    g.setFont(small)
    if (rows.length === 0) g.drawString('No checkpoints reached', cx, y, Graphics.HCENTER | Graphics.TOP)
    const x0 = cx - ((cols * colW + (cols - 1) * colGap) >> 1)
    shown.forEach(([segment, rider], i) => {
      const x = x0 + Math.floor(i / perCol) * (colW + colGap)
      const rowY = y + (i % perCol) * rowH
      g.drawString(segment, x, rowY, Graphics.LEFT | Graphics.TOP)
      g.drawString(rider, x + colW, rowY, Graphics.RIGHT | Graphics.TOP)
    })
    y += perCol * rowH + 6
    // Everyone starts the next map on the furthest track the winner got to.
    const plan = this.session.getPlan()
    const next = plan.stageStart(explorer === null ? 0 : plan.stageOf(segmentAt(explorer.progressF16)))
    g.drawString(`Next: from ${next.name} in ${Math.ceil(left / 1000)}`, cx, y, Graphics.HCENTER | Graphics.TOP)
  }

  private drawResults(): void {
    const c = this.gameCanvas
    const g = c.getGraphics()
    const res = this.session.getResults()
    const map = this.session.getMap()

    const large = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_LARGE)
    const medium = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM)
    const smallBold = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL)
    const small = FontStorage.getFont(Font.STYLE_PLAIN, Font.SIZE_SMALL)
    const { completers, speed } = splitStandings(res?.rows ?? [])
    const maxRows = 5
    const compLines = completers.slice(0, maxRows).map((r, i) => `${i + 1}. ${r.name}  ${formatPercent(r.bestProgressF16)}`)
    const speedLines = speed.slice(0, maxRows).map((r, i) => `${i + 1}. ${r.name}  ${formatRunTime(r.bestTimeCs!)}`)
    const compDisplay = compLines.length > 0 ? compLines : ['No rides yet']
    const speedDisplay = speedLines.length > 0 ? speedLines : ['No finishes yet']

    const medalW = GameCanvas.spriteSizeX[5] + 3
    const rowH = small.getHeight() + 3
    const headerH = smallBold.getHeight() + 3
    const colGap = 18
    const compW = Math.max(
      smallBold.stringWidth('Top completers'),
      compDisplay.reduce((m, l, i) => Math.max(m, small.stringWidth(l) + (compLines.length > 0 && i < 3 ? medalW : compLines.length > 0 ? medalW : 0)), 0),
    )
    const speedW = Math.max(
      smallBold.stringWidth('Top speed'),
      speedDisplay.reduce((m, l) => Math.max(m, small.stringWidth(l) + (speedLines.length > 0 ? medalW : 0)), 0),
    )
    const sideBySide = compW + colGap + speedW <= c.width - 12
    const compBlockH = headerH + compDisplay.length * rowH
    const speedBlockH = headerH + speedDisplay.length * rowH
    const boardsH = sideBySide ? Math.max(compBlockH, speedBlockH) : compBlockH + 6 + speedBlockH

    const sw = res?.stuntWinner ?? null
    const stuntLine = sw === null ? '' : `Stunt king: ${sw.name} (${sw.points} pts)`
    const blockH = large.getHeight() + 6 + medium.getHeight() * 2 + 10 + boardsH + 8 + (stuntLine.length > 0 ? small.getHeight() + 6 : 0) + small.getHeight()
    const cx = c.width >> 1
    let y = Math.max(4, (c.height2 - blockH) >> 1)
    this.fg(g)
    g.setFont(large)
    g.drawString("Time's up!", cx, y, Graphics.HCENTER | Graphics.TOP)
    y += large.getHeight() + 6
    g.setFont(medium)
    const w = res?.winner ?? null
    if (w === null) {
      g.drawString('No winner', cx, y, Graphics.HCENTER | Graphics.TOP)
      y += medium.getHeight() * 2
    } else {
      g.drawString(`Winner: ${w.name}`, cx, y, Graphics.HCENTER | Graphics.TOP)
      y += medium.getHeight()
      g.drawString(w.kind === 'time' ? formatRunTime(w.timeCs) : formatPercent(w.progressF16), cx, y, Graphics.HCENTER | Graphics.TOP)
      y += medium.getHeight()
    }
    y += 10

    const drawBoard = (title: string, lines: string[], hasEntries: boolean, x: number, width: number, topY: number): void => {
      this.fg(g)
      g.setFont(smallBold)
      g.drawString(title, x + (width >> 1), topY, Graphics.HCENTER | Graphics.TOP)
      let rowY = topY + headerH
      for (let i = 0; i < lines.length; i++) {
        if (hasEntries && i < 3) c.drawSprite(g, 5 + i, x, rowY + ((small.getHeight() - GameCanvas.spriteSizeY[5]) >> 1))
        this.fg(g)
        g.setFont(small)
        g.drawString(lines[i], x + (hasEntries ? medalW : 0), rowY, Graphics.LEFT | Graphics.TOP)
        rowY += rowH
      }
    }

    if (sideBySide) {
      const totalW = compW + colGap + speedW
      const startX = Math.max(4, cx - (totalW >> 1))
      drawBoard('Top completers', compDisplay, compLines.length > 0, startX, compW, y)
      drawBoard('Top speed', speedDisplay, speedLines.length > 0, startX + compW + colGap, speedW, y)
      y += boardsH
    } else {
      const compX = Math.max(4, cx - (compW >> 1))
      const speedX = Math.max(4, cx - (speedW >> 1))
      drawBoard('Top completers', compDisplay, compLines.length > 0, compX, compW, y)
      y += compBlockH + 6
      drawBoard('Top speed', speedDisplay, speedLines.length > 0, speedX, speedW, y)
      y += speedBlockH
    }
    y += 8

    if (stuntLine.length > 0) {
      this.fg(g)
      g.setFont(small)
      g.drawString(stuntLine, cx, y, Graphics.HCENTER | Graphics.TOP)
      y += small.getHeight() + 6
    }

    if (map !== null) {
      const next = this.session.getPlan().stageStart(1)
      const n = Math.max(0, Math.ceil(((res?.nextAt ?? map.resultsUntil) - this.session.serverNow()) / 1000))
      this.fg(g)
      g.setFont(small)
      g.drawString(`Next: ${next.name} in ${n}`, cx, y, Graphics.HCENTER | Graphics.TOP)
    }
  }
}
