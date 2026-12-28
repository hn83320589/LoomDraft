export type Face = 'front' | 'back'

/**
 * 視窗與布面的關係。ox、oy 是視窗左上角對應的布面位置，單位為格，由布面左上角起算。
 * 第 1 緯在最下面，所以 oy = 0 看到的是最後一緯。
 */
export interface View {
  /** 每格佔幾個裝置像素；大於等於 1 時必須是整數，格子才會一樣寬。 */
  readonly scale: number
  readonly ox: number
  readonly oy: number
  readonly face: Face
}

export const MAX_SCALE = 96
const STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 28, 32, 40, 48, 64, 80, MAX_SCALE]
const SHRINK = 1.25

export const columnToWarp = (column: number, warps: number, face: Face): number =>
  face === 'front' ? column : warps - 1 - column

/** 畫面由上往下數的列與緯互換；兩個方向的公式相同。 */
export const rowToPick = (row: number, picks: number): number => picks - 1 - row

export const fitScale = (warps: number, picks: number, width: number, height: number): number =>
  snapScale(Math.min(width / warps, height / picks, MAX_SCALE), Math.floor)

export function snapScale(scale: number, round: (v: number) => number = Math.round): number {
  return scale >= 1 ? Math.min(MAX_SCALE, Math.max(1, round(scale))) : scale
}

export function stepScale(scale: number, direction: 1 | -1, fit: number): number {
  const smallest = Math.min(1, fit)
  if (direction > 0) {
    if (scale < 1) return Math.min(1, scale * SHRINK)
    return STEPS.find((s) => s > scale) ?? MAX_SCALE
  }
  if (scale > 1) return STEPS.findLast((s) => s < scale) ?? 1
  return Math.max(smallest, scale / SHRINK)
}

/** 讓布面留在視窗內；布面較小時靠右上，與穿綜、踏序相鄰。 */
export function clampView(view: View, warps: number, picks: number, width: number, height: number): View {
  const { scale } = view
  const spanX = width / scale
  const spanY = height / scale
  let ox = warps <= spanX ? warps - spanX : Math.min(Math.max(0, view.ox), warps - spanX)
  let oy = picks <= spanY ? 0 : Math.min(Math.max(0, view.oy), picks - spanY)
  if (scale >= 1) {
    ox = Math.round(ox * scale) / scale
    oy = Math.round(oy * scale) / scale
  }
  return { ...view, ox, oy }
}

/** 以視窗內某一點為中心縮放，該點底下的格子維持不動。 */
export function zoomAt(view: View, scale: number, x: number, y: number): View {
  return {
    ...view,
    scale,
    ox: view.ox + x / view.scale - x / scale,
    oy: view.oy + y / view.scale - y / scale,
  }
}
