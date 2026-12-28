import type { Region } from '../../core/draft/select'
import { columnToWarp, rowToPick, type View } from '../../core/raster/view'

export interface Rect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** 編輯器畫布的版面，單位為 CSS 像素。穿綜在上、綁綜在右上、踏序在右、布面在左下。 */
export interface Layout {
  readonly rects: Readonly<Record<Region, Rect>>
  readonly shaftCell: number
  readonly treadleCell: number
  readonly shaftRows: number
  readonly treadleCols: number
}

/** 綁綜區最多顯示的綜框與踏板數。 */
export const MAX_SHOWN = 32
const STRIP = 14
/** 色帶兩側留白，也用來寫綜框與踏板編號。 */
export const GAP = 22

const cellFor = (count: number): number => (count <= 12 ? 18 : count <= 20 ? 13 : 9)

export function computeLayout(width: number, height: number, shafts: number, treadles: number): Layout {
  const shaftRows = Math.min(shafts, MAX_SHOWN)
  const treadleCols = Math.min(treadles, MAX_SHOWN)
  const shaftCell = cellFor(shaftRows)
  const treadleCell = cellFor(treadleCols)
  const top = shaftRows * shaftCell
  const side = treadleCols * treadleCell
  const w = Math.max(1, Math.floor(width - side - GAP - 1))
  const h = Math.max(1, Math.floor(height - top - GAP - 1))
  const inset = (GAP - STRIP) / 2
  return {
    shaftCell,
    treadleCell,
    shaftRows,
    treadleCols,
    rects: {
      threading: { x: 0, y: 0, w, h: top },
      tieup: { x: w + GAP, y: 0, w: side, h: top },
      warpColors: { x: 0, y: top + inset, w, h: STRIP },
      cloth: { x: 0, y: top + GAP, w, h },
      weftColors: { x: w + inset, y: top + GAP, w: STRIP, h },
      treadling: { x: w + GAP, y: top + GAP, w: side, h },
    },
  }
}

export interface Size {
  readonly warps: number
  readonly picks: number
}

const followsWarp = (r: Region) => r === 'cloth' || r === 'threading' || r === 'warpColors'
const followsPick = (r: Region) => r === 'cloth' || r === 'treadling' || r === 'weftColors'

/** 某一格在畫布上的位置（CSS 像素）。 */
export function cellRect(
  l: Layout,
  view: View,
  dpr: number,
  size: Size,
  region: Region,
  x: number,
  y: number,
): Rect {
  const r = l.rects[region]
  const step = view.scale / dpr
  const column = columnToWarp(x, size.warps, view.face)
  const row = rowToPick(y, size.picks)
  return {
    x: followsWarp(region)
      ? r.x + (column - view.ox) * step
      : r.x + (region === 'weftColors' ? 0 : x * l.treadleCell),
    y: followsPick(region)
      ? r.y + (row - view.oy) * step
      : r.y + (region === 'warpColors' ? 0 : (l.shaftRows - 1 - y) * l.shaftCell),
    w: followsWarp(region) ? step : region === 'weftColors' ? r.w : l.treadleCell,
    h: followsPick(region) ? step : region === 'warpColors' ? r.h : l.shaftCell,
  }
}

export function regionAt(l: Layout, px: number, py: number): Region | null {
  for (const [name, r] of Object.entries(l.rects)) {
    if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) return name as Region
  }
  return null
}

/** 畫布座標換算成格子；結果可能超出布面，由呼叫端決定要忽略還是限制。 */
export function cellAt(
  l: Layout,
  view: View,
  dpr: number,
  size: Size,
  region: Region,
  px: number,
  py: number,
) {
  const r = l.rects[region]
  const step = view.scale / dpr
  const x = followsWarp(region)
    ? columnToWarp(Math.floor((px - r.x) / step + view.ox), size.warps, view.face)
    : region === 'weftColors'
      ? 0
      : Math.floor((px - r.x) / l.treadleCell)
  const y = followsPick(region)
    ? rowToPick(Math.floor((py - r.y) / step + view.oy), size.picks)
    : region === 'warpColors'
      ? 0
      : l.shaftRows - 1 - Math.floor((py - r.y) / l.shaftCell)
  return { x, y }
}

/** 兩格之間經過的所有格子；滑鼠移動很快時不會漏格。 */
export function lineCells(
  a: { x: number; y: number },
  b: { x: number; y: number },
): { x: number; y: number }[] {
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
  if (steps === 0) return [{ x: b.x, y: b.y }]
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: Math.round(a.x + ((b.x - a.x) * i) / steps),
    y: Math.round(a.y + ((b.y - a.y) * i) / steps),
  }))
}
