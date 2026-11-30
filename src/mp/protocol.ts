// LAN multiplayer protocol shared by the browser and the Node launcher (multi.md §5).

export const PERSPECTIVE_Y_OFFSET_F16 = 131072

/** Render-state snapshot of one rider, perspective-free (multi.md §4.3, §4.5). */
export type GhostSnap = {
  /** 12 ints: x0,y0..x5,y5 F16 */
  p: number[]
  /** wheel angleF16 front, rear */
  w: [number, number]
  /** riderPoseBlendF16 */
  r: number
  c: 0 | 1
}
