// Free-text name entry menu (multi.md §7.8): type with the keyboard, or cycle characters with the arrows.
import { GameMenu } from '../GameMenu.ts'
import type { Micro } from '../Micro.ts'
import { themeManager } from '../ThemeManager.ts'
import { Font } from '../lcdui/Font.ts'
import { FontStorage } from '../lcdui/FontStorage.ts'
import { Graphics } from '../lcdui/Graphics.ts'

const CYCLE = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'
const ALLOWED = /^[A-Za-z0-9 _.'-]$/

export type TextEntryOptions = { maxLen: number; initial: string; onConfirm(v: string): void }

export class TextEntryMenu extends GameMenu {
  private chars: string[] = []
  private cursor = 0
  private readonly opts: TextEntryOptions
  private readonly entryTitle: string
  private readonly entryMicro: Micro

  constructor(title: string, micro: Micro, parent: GameMenu | null, opts: TextEntryOptions) {
    super(title, micro, parent)
    this.opts = opts
    this.entryTitle = title
    this.entryMicro = micro
    this.setValue(opts.initial)
  }

  setValue(v: string): void {
    this.chars = Array.from(v).slice(0, this.opts.maxLen)
    this.cursor = this.chars.length
  }

  getValue(): string {
    return this.chars.join('')
  }

  private clampCursor(): void {
    this.cursor = Math.max(0, Math.min(this.cursor, Math.min(this.chars.length, this.opts.maxLen - 1)))
  }

  override selectFirstMenuItem(): void {
    this.cursor = this.chars.length
    this.clampCursor()
  }

  private cycle(dir: number): void {
    if (this.cursor >= this.chars.length) {
      if (this.chars.length >= this.opts.maxLen) return
      this.chars.push(dir > 0 ? 'A' : '_')
      return
    }
    const cur = this.chars[this.cursor].toUpperCase()
    const idx = CYCLE.indexOf(cur)
    const next = (idx === -1 ? 0 : idx + dir + CYCLE.length) % CYCLE.length
    this.chars[this.cursor] = CYCLE[next]
  }

  override processGameActionUp(): void {
    this.cycle(1)
  }

  override processGameActionDown(): void {
    this.cycle(-1)
  }

  override processGameActionUpd(action: number): void {
    switch (action) {
      case 1: {
        const v = this.getValue().trim()
        if (v.length > 0) this.opts.onConfirm(v)
        else this.setValue(this.opts.initial)
        this.entryMicro.menuManager?.openMenu(this.getParentMenu(), true)
        return
      }
      case 2:
        this.cursor++
        this.clampCursor()
        return
      case 3:
        this.cursor--
        this.clampCursor()
        return
      default:
        return
    }
  }

  insertText(ch: string): boolean {
    if (!ALLOWED.test(ch) || this.chars.length >= this.opts.maxLen) return false
    this.chars.splice(this.cursor, 0, ch)
    this.cursor = Math.min(this.cursor + 1, this.chars.length)
    return true
  }

  backspace(): void {
    if (this.cursor > 0) {
      this.chars.splice(this.cursor - 1, 1)
      this.cursor--
    }
  }

  del(): void {
    if (this.cursor < this.chars.length) this.chars.splice(this.cursor, 1)
  }

  override render(g: Graphics): void {
    const dark = themeManager.isDark()
    const color = (): void => (dark ? g.setColor(160, 200, 255) : g.setColor(0, 0, 20))
    const large = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_LARGE)
    const medium = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM)
    const small = FontStorage.getFont(Font.STYLE_PLAIN, Font.SIZE_SMALL)
    const x = this.xPos
    let y = 1
    color()
    g.setFont(large)
    g.drawString(this.entryTitle, x, y, Graphics.LEFT | Graphics.TOP)
    y += large.getHeight() + 8
    g.setFont(medium)
    const value = this.getValue()
    g.drawString(value, x, y, Graphics.LEFT | Graphics.TOP)
    const before = medium.stringWidth(value.slice(0, this.cursor))
    const cw = this.cursor < this.chars.length ? medium.stringWidth(this.chars[this.cursor]) : medium.charWidth('W')
    g.drawString('^', x + before + (cw >> 1), y + medium.getHeight(), Graphics.HCENTER | Graphics.TOP)
    y += medium.getHeight() * 2 + 6
    g.setFont(small)
    g.drawString('Type a name. Enter saves, Esc cancels', x, y, Graphics.LEFT | Graphics.TOP)
  }
}
