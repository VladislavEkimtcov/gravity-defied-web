import type { IGameMenuElement } from '../IGameMenuElement.ts'
import type { Micro } from '../Micro.ts'
import { Graphics } from '../lcdui/Graphics.ts'

/** A "Label: value" menu row that opens a text editor when chosen (multi.md §7.8). */
export class TextFieldItem implements IGameMenuElement {
  private readonly label: string
  private readonly getValue: () => string
  private readonly open: () => void
  private readonly micro: Micro

  constructor(label: string, getValue: () => string, open: () => void, micro: Micro) {
    this.label = label
    this.getValue = getValue
    this.open = open
    this.micro = micro
  }

  setText(): void {}

  isNotTextRender(): boolean {
    return true
  }

  menuElemMethod(action: number): void {
    if (action === 1 || action === 2) this.open()
  }

  render(g: Graphics, y: number, x: number): void {
    const font = g.getFont()
    const maxW = (this.micro.gameCanvas?.getWidth() ?? 1000) - x - 4
    let text = `${this.label}: ${this.getValue()}`
    if (font.stringWidth(text) > maxW) {
      while (text.length > 1 && font.stringWidth(`${text}…`) > maxW) text = text.slice(0, -1)
      text = `${text}…`
    }
    g.drawString(text, x, y, Graphics.LEFT | Graphics.TOP)
  }

  getWidth(g: Graphics, x: number): number {
    const font = g.getFont()
    const maxW = (this.micro.gameCanvas?.getWidth() ?? 1000) - x - 4
    const text = `${this.label}: ${this.getValue()}`
    return Math.min(font.stringWidth(text), maxW)
  }
}
