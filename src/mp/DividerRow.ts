import { GameCanvas } from '../GameCanvas.ts'
import type { GameMenu } from '../GameMenu.ts'
import type { IGameMenuElement } from '../IGameMenuElement.ts'
import type { Micro } from '../Micro.ts'
import { TextRender } from '../TextRender.ts'
import { themeManager } from '../ThemeManager.ts'
import type { Graphics } from '../lcdui/Graphics.ts'

/** Non-selectable horizontal rule (`<hr>`) separator row for menus. */
export class DividerRow implements IGameMenuElement {
  private readonly micro: Micro
  private readonly menu: GameMenu | null

  constructor(micro: Micro, menu: GameMenu | null = null) {
    this.micro = micro
    this.menu = menu
  }

  setText(): void {}

  isNotTextRender(): boolean {
    return false
  }

  menuElemMethod(): void {}

  render(g: Graphics, y: number, x: number): void {
    const canvasW = this.micro.gameCanvas?.getWidth() ?? x + 100
    const maxW = Math.max(0, canvasW - x * 2)
    if (maxW === 0) return

    let width = maxW
    if (this.menu !== null) {
      let maxOptionW = 0
      for (const el of this.menu.getElements()) {
        if (!el.isNotTextRender() || el.getWidth === undefined) continue
        const w = el.getWidth(g, x)
        if (w > maxOptionW) maxOptionW = w
      }
      if (maxOptionW > 0) {
        width = Math.min(maxOptionW, maxW)
      }
    }

    const rowH = Math.max(TextRender.getBaselinePosition(), GameCanvas.spriteSizeY[5])
    const lineY = y + Math.trunc(rowH / 2)

    if (themeManager.isDark()) {
      g.setColor(110, 118, 130)
    } else {
      g.setColor(160, 160, 160)
    }
    g.fillRect(x, lineY, width, 1)
  }
}
