import type { IGameMenuElement } from '../IGameMenuElement.ts'
import type { Micro } from '../Micro.ts'
import { Font } from '../lcdui/Font.ts'
import { FontStorage } from '../lcdui/FontStorage.ts'
import { Graphics } from '../lcdui/Graphics.ts'

/** Non-selectable row with the spinning helmet (the menu cursor animation) and a status text. */
export class SpinnerRow implements IGameMenuElement {
  private text: string
  private spinning = true
  private readonly micro: Micro

  constructor(text: string, micro: Micro) {
    this.text = text
    this.micro = micro
  }

  setText(text: string): void {
    this.text = text
  }

  setSpinning(on: boolean): void {
    this.spinning = on
  }

  isNotTextRender(): boolean {
    return false
  }

  menuElemMethod(): void {}

  render(g: Graphics, y: number, x: number): void {
    const c = this.micro.gameCanvas
    const font = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_SMALL)
    const prevFont = g.getFont()
    g.setFont(font)
    let textX = x
    if (c !== null && this.spinning) {
      const frame = Math.floor(performance.now() / 40) % 31
      const w = c.helmetSpriteWidth
      const h = c.helmetSpriteHeight
      const hx = x
      const hy = y + Math.trunc(font.getBaselinePosition() / 2) - Math.trunc(h / 2)
      g.setClip(hx, hy, w, h)
      g.drawImage(c.helmetImage, hx - w * (frame % 6), hy - h * Math.trunc(frame / 6), Graphics.LEFT | Graphics.TOP)
      g.setClip(0, 0, c.getWidth(), c.getHeight())
      textX = x + w + 4
    }
    g.drawString(this.text, textX, y, Graphics.LEFT | Graphics.TOP)
    g.setFont(prevFont)
  }
}
