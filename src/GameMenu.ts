import type { IGameMenuElement } from './IGameMenuElement.ts'
import { TextRender } from './TextRender.ts'
import type { Micro } from './Micro.ts'
import { Font } from './lcdui/Font.ts'
import { FontStorage } from './lcdui/FontStorage.ts'
import { Graphics } from './lcdui/Graphics.ts'
import { GameCanvas } from './GameCanvas.ts'
import { themeManager } from './ThemeManager.ts'
import { firstRowShowing, lastRowFrom, withoutGap } from './menuWindow.ts'

export class GameMenu {
  private parentMenu: GameMenu | null
  private title: string
  private selectedIndex: number
  private readonly vector: IGameMenuElement[] = []
  private readonly micro: Micro
  private readonly font: Font
  private readonly font2: Font
  private readonly font3: Font
  private topPadding: number
  private rowSpacing = 0
  private contentX: number
  private firstVisibleIndex = 0
  private lastVisibleIndex = 0
  private cursorAnimationFrame: number
  private readonly isNameEntryMenu: boolean
  private nameCursorPos = 0
  private readonly strArr: Uint8Array | null

  xPos: number

  constructor(var1: string, micro: Micro, var3: GameMenu | null, inputString?: Uint8Array | null) {
    this.title = var1
    this.selectedIndex = -1
    this.micro = micro
    this.parentMenu = var3

    this.font = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_LARGE)
    this.font3 = FontStorage.getFont(Font.STYLE_PLAIN, Font.SIZE_SMALL)
    if (this.canvasWidth >= 128) {
      this.font2 = FontStorage.getFont(Font.STYLE_BOLD, Font.SIZE_MEDIUM)
    } else {
      this.font2 = this.font3
    }

    TextRender.setDefaultFont(this.font3)
    TextRender.setMaxArea(this.canvasWidth, this.canvasHeight)
    this.topPadding = 1
    this.xPos = this.canvasWidth <= 100 ? 6 : 9

    if (this.canvasHeight <= 100) {
      this.title = ''
    }

    this.contentX = this.xPos + 7
    this.rowSpacing = 2
    this.cursorAnimationFrame = 0
    if (inputString !== undefined && inputString !== null) {
      this.isNameEntryMenu = true
      this.nameCursorPos = 0
      this.xPos = 8
      this.strArr = inputString
    } else {
      this.isNameEntryMenu = false
      this.strArr = null
    }
  }

  /** Read live, so that the menu follows a resized window. */
  private get canvasWidth(): number {
    return this.micro.gameCanvas?.getWidth() ?? 0
  }

  private get canvasHeight(): number {
    return this.micro.gameCanvas?.getHeight() ?? 0
  }

  /** Where the first row starts. */
  private rowsTop(): number {
    const top = this.title !== '' ? this.topPadding + this.font.getBaselinePosition() + 2 : this.topPadding
    return top + (this.canvasHeight < 100 ? 1 : 4)
  }

  private rowHeight(row: IGameMenuElement): number {
    const height = row.isNotTextRender() ? this.font2.getBaselinePosition() : Math.max(TextRender.getBaselinePosition(), GameCanvas.spriteSizeY[5])
    return height + this.rowSpacing
  }

  /** Fits the visible rows to the screen, moving `first` as little as needed to show row `show`. */
  private layoutRows(first: number, show: number): void {
    const heights = this.vector.map((row) => this.rowHeight(row))
    const space = (this.micro.gameCanvas?.getMenuHeight() ?? 0) - this.rowsTop()
    const arrow = GameCanvas.spriteSizeY[3]
    this.firstVisibleIndex = withoutGap(heights, firstRowShowing(heights, first, show, space, arrow), space, arrow)
    this.lastVisibleIndex = lastRowFrom(heights, this.firstVisibleIndex, space, arrow)
  }

  /** The nearest selectable row from `from` on, going down (1) or up (-1); -1 if there is none. */
  private selectableFrom(from: number, step: 1 | -1): number {
    for (let i = from; i >= 0 && i < this.vector.length; i += step) {
      if (this.vector[i].isNotTextRender()) return i
    }
    return -1
  }

  setRowSpacing(var1: number): void {
    this.rowSpacing = var1
  }

  setTitle(var1: string): void {
    this.title = var1
  }

  selectFirstMenuItem(): void {
    if (this.isNameEntryMenu) {
      this.nameCursorPos = 0
    } else if (this.vector.length !== 0) {
      this.layoutRows(0, 0)
      const first = this.selectableFrom(0, 1)
      this.selectedIndex = first !== -1 && first <= this.lastVisibleIndex ? first : 0
    }
  }

  selectLastMenuItem(): void {
    const end = this.vector.length - 1
    if (end < 0) return
    this.layoutRows(end, end)
    const last = this.selectableFrom(end, -1)
    this.selectedIndex = last >= this.firstVisibleIndex ? last : end
  }

  addMenuElement(var1: IGameMenuElement): void {
    this.vector.push(var1)
    this.selectFirstMenuItem()
  }

  processGameActionDown(): void {
    if (this.isNameEntryMenu && this.strArr !== null) {
      if (this.strArr[this.nameCursorPos] === 32) {
        this.strArr[this.nameCursorPos] = 90
        return
      }

      --this.strArr[this.nameCursorPos]
      if (this.strArr[this.nameCursorPos] < 65) {
        this.strArr[this.nameCursorPos] = 32
      }
      return
    }

    if (this.vector.length === 0) {
      return
    }

    this.layoutRows(this.firstVisibleIndex, this.selectedIndex)
    const next = this.selectableFrom(this.selectedIndex + 1, 1)
    if (next !== -1 && next <= this.lastVisibleIndex + 1) {
      this.selectedIndex = next
      this.layoutRows(this.firstVisibleIndex, next)
    } else if (this.lastVisibleIndex < this.vector.length - 1) {
      // Only text below: scroll it by a row.
      this.layoutRows(this.firstVisibleIndex, this.lastVisibleIndex + 1)
      this.selectedIndex = next !== -1 && next <= this.lastVisibleIndex ? next : this.lastVisibleIndex
    } else {
      this.selectFirstMenuItem()
    }
  }

  processGameActionUp(): void {
    if (this.isNameEntryMenu && this.strArr !== null) {
      if (this.strArr[this.nameCursorPos] === 32) {
        this.strArr[this.nameCursorPos] = 65
        return
      }

      ++this.strArr[this.nameCursorPos]
      if (this.strArr[this.nameCursorPos] > 90) {
        this.strArr[this.nameCursorPos] = 32
      }
      return
    }

    if (this.vector.length === 0) {
      return
    }

    this.layoutRows(this.firstVisibleIndex, this.selectedIndex)
    const next = this.selectableFrom(this.selectedIndex - 1, -1)
    if (next !== -1 && next >= this.firstVisibleIndex - 1) {
      this.selectedIndex = next
      this.layoutRows(this.firstVisibleIndex, next)
    } else if (this.firstVisibleIndex > 0) {
      // Only text above: scroll it by a row.
      this.layoutRows(this.firstVisibleIndex - 1, this.firstVisibleIndex - 1)
      this.selectedIndex = this.firstVisibleIndex
    } else {
      this.selectLastMenuItem()
    }
  }

  processGameActionUpd(var1: number): void {
    if (this.isNameEntryMenu) {
      switch (var1) {
        case 1:
          if (this.nameCursorPos === 2) {
            ;(this.micro.menuManager as { openMenu(menu: GameMenu | null, preserveSelection: boolean): void } | null)?.openMenu(this.parentMenu, false)
            return
          }
          ++this.nameCursorPos
          return
        case 2:
          ++this.nameCursorPos
          if (this.nameCursorPos > 2) {
            this.nameCursorPos = 2
          }
          return
        case 3:
          --this.nameCursorPos
          if (this.nameCursorPos < 0) {
            this.nameCursorPos = 0
          }
          return
        default:
          return
      }
    }

    if (this.selectedIndex !== -1) {
      for (let var2 = this.selectedIndex; var2 < this.vector.length; ++var2) {
        const var3 = this.vector[var2]
        if (var3 !== null && var3.isNotTextRender()) {
          var3.menuElemMethod(var1)
          return
        }
      }
    }
  }

  render(graphics: Graphics): void {
    const isDark = themeManager.isDark()
    if (this.isNameEntryMenu && this.strArr !== null) {
      if (isDark) {
        graphics.setColor(160, 200, 255)
      } else {
        graphics.setColor(0, 0, 20)
      }
      graphics.setFont(this.font)
      const var7 = 1
      graphics.drawString('Enter Name', this.xPos, var7, Graphics.LEFT | Graphics.TOP)
      const var2 = var7 + this.font.getHeight() + (this.rowSpacing << 2)
      graphics.setFont(this.font2)

      for (let i = 0; i < 3; ++i) {
        graphics.drawChar(String.fromCharCode(this.strArr[i]), this.xPos + i * this.font2.charWidth('W') + 1, var2, Graphics.HCENTER | Graphics.TOP)
        if (i === this.nameCursorPos) {
          graphics.drawChar('^', this.xPos + i * this.font2.charWidth('W') + 1, var2 + this.font2.getHeight(), Graphics.HCENTER | Graphics.TOP)
        }
      }
      return
    }

    if (isDark) {
      graphics.setColor(236, 240, 246)
    } else {
      graphics.setColor(0, 0, 0)
    }
    let var2 = this.topPadding
    if (this.title !== '') {
      graphics.setFont(this.font)
      graphics.drawString(this.title, this.xPos, var2, Graphics.LEFT | Graphics.TOP)
      var2 += this.font.getBaselinePosition() + 2
    }

    this.layoutRows(this.firstVisibleIndex, Math.max(0, this.selectedIndex))
    if (this.firstVisibleIndex > 0 && this.micro.gameCanvas !== null) {
      this.micro.gameCanvas.drawSprite(graphics, 2, this.xPos - 3, var2)
    }

    var2 = this.rowsTop()
    graphics.setFont(this.font2)

    for (let i = this.firstVisibleIndex; i < this.lastVisibleIndex + 1; ++i) {
      const var4 = this.vector[i]
      if (isDark) {
        graphics.setColor(236, 240, 246)
      } else {
        graphics.setColor(0, 0, 0)
      }
      var4.render(graphics, var2, this.contentX)
      if (i === this.selectedIndex && var4.isNotTextRender() && this.micro.gameCanvas !== null) {
        const var5 = this.xPos - Math.trunc(this.micro.gameCanvas.helmetSpriteWidth / 2)
        const var6 = var2 + Math.trunc(this.font2.getBaselinePosition() / 2) - Math.trunc(this.micro.gameCanvas.helmetSpriteHeight / 2)
        graphics.setClip(var5, var6, this.micro.gameCanvas.helmetSpriteWidth, this.micro.gameCanvas.helmetSpriteHeight)
        graphics.drawImage(
          this.micro.gameCanvas.helmetImage,
          var5 - this.micro.gameCanvas.helmetSpriteWidth * (this.cursorAnimationFrame % 6),
          var6 - this.micro.gameCanvas.helmetSpriteHeight * Math.trunc(this.cursorAnimationFrame / 6),
          Graphics.LEFT | Graphics.TOP,
        )
        graphics.setClip(0, 0, this.canvasWidth, this.canvasHeight)
        ++this.cursorAnimationFrame
        if (this.cursorAnimationFrame > 30) {
          this.cursorAnimationFrame = 0
        }
      }

      var2 += this.rowHeight(var4)
    }

    if (this.vector.length > this.lastVisibleIndex && this.lastVisibleIndex !== this.vector.length - 1 && this.micro.gameCanvas !== null) {
      this.micro.gameCanvas.drawSprite(graphics, 3, this.xPos - 3, var2 - 2)
    }
  }

  setParentMenu(gameMenu: GameMenu | null): void {
    this.parentMenu = gameMenu
  }

  getParentMenu(): GameMenu | null {
    return this.parentMenu
  }

  getSelectedIndex(): number {
    return this.selectedIndex
  }

  getElements(): readonly IGameMenuElement[] {
    return this.vector
  }

  clearVector(): void {
    this.vector.length = 0
    this.firstVisibleIndex = 0
    this.lastVisibleIndex = 0
    this.selectedIndex = -1
  }

  makeString(): string {
    return this.strArr === null ? '' : String.fromCharCode(...this.strArr)
  }

  getStrArr(): Uint8Array | null {
    return this.strArr
  }

  scrollToSelection(var1: number): void {
    const row = Math.min(var1, this.vector.length - 1)
    this.selectedIndex = row
    this.layoutRows(row, row)
    // Put it in the middle of the screen.
    this.layoutRows(row - Math.trunc((this.lastVisibleIndex - this.firstVisibleIndex + 1) / 2), row)
  }
}
