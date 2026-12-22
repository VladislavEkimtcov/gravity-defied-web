/** Which rows of a menu are on screen, given each row's height and the space for them (scroll arrow included). */

/** The last row that shows when `first` is the top row. Rows only give way to the scroll arrow when they don't all fit. */
export function lastRowFrom(heights: readonly number[], first: number, space: number, arrow: number): number {
  let y = 0
  let last = first
  for (let i = first; i < heights.length; ++i) {
    y += heights[i]
    if (y > space) return last
    if (y <= space - arrow) last = i
  }
  return Math.max(first, heights.length - 1)
}

/** The top row that brings `row` on screen while moving as little as possible from `first`. */
export function firstRowShowing(heights: readonly number[], first: number, row: number, space: number, arrow: number): number {
  let top = Math.max(0, Math.min(first, row))
  while (top < row && lastRowFrom(heights, top, space, arrow) < row) ++top
  return top
}

/** `first`, moved up when there would be empty space below the last row. */
export function withoutGap(heights: readonly number[], first: number, space: number, arrow: number): number {
  const end = heights.length - 1
  let top = Math.max(0, Math.min(first, end))
  while (top > 0 && lastRowFrom(heights, top - 1, space, arrow) === end) --top
  return top
}
