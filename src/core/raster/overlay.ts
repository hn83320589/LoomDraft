import type { Cloth } from '../draft/cloth'
import { columnToWarp, rowToPick, type View } from './view'

export interface Tint {
  readonly rgb: number
  readonly alpha: number
}

/**
 * 在已畫好的像素上標示格子。像素只要碰到任何一個標示格就上色，
 * 所以縮到再小，單獨一格也不會消失。
 */
export function overlayMask(
  mask: Cloth,
  view: View,
  width: number,
  height: number,
  tint: Tint,
  out: Uint8ClampedArray,
): void {
  const { warps, picks, stride, bits } = mask
  const { scale } = view
  const range = (pixel: number, origin: number, cells: number): [number, number] => {
    // 微小誤差會讓像素邊界剛好落在格線上時多算一格。
    const a = Math.floor(origin + pixel / scale + 1e-6)
    const b = Math.ceil(origin + (pixel + 1) / scale - 1e-6)
    return [Math.max(0, a), Math.min(cells, b)]
  }
  const columns = Array.from({ length: width }, (_, x) => range(x, view.ox, warps))
  const keep = 1 - tint.alpha
  const r = ((tint.rgb >> 16) & 255) * tint.alpha
  const g = ((tint.rgb >> 8) & 255) * tint.alpha
  const b = (tint.rgb & 255) * tint.alpha
  const merged = new Uint32Array(stride)
  const hit = new Uint8Array(width)
  let lastFrom = -1
  let lastTo = -1
  let any = false
  for (let y = 0; y < height; y++) {
    const [from, to] = range(y, view.oy, picks)
    if (from >= to) continue
    if (from !== lastFrom || to !== lastTo) {
      merged.fill(0)
      for (let row = from; row < to; row++) {
        const base = rowToPick(row, picks) * stride
        for (let k = 0; k < stride; k++) merged[k] |= bits[base + k]
      }
      any = merged.some((v) => v !== 0)
      if (any) {
        for (let x = 0; x < width; x++) {
          hit[x] = 0
          for (let c = columns[x][0]; c < columns[x][1]; c++) {
            const warp = columnToWarp(c, warps, view.face)
            if ((merged[warp >>> 5] >>> (warp & 31)) & 1) {
              hit[x] = 1
              break
            }
          }
        }
      }
      lastFrom = from
      lastTo = to
    }
    if (!any) continue
    for (let x = 0; x < width; x++) {
      if (!hit[x]) continue
      const i = (y * width + x) * 4
      out[i] = out[i] * keep + r
      out[i + 1] = out[i + 1] * keep + g
      out[i + 2] = out[i + 2] * keep + b
    }
  }
}
