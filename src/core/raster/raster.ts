import { getBit } from '../draft/draft'
import type { Draft } from '../draft/types'
import { columnToWarp, rowToPick, type View } from './view'

export type ClothMode = 'structure' | 'color'

export interface RasterColors {
  /** 組織畫法中看到經紗、看到緯紗，以及布面以外的顏色，皆為 0xRRGGBB。 */
  readonly warp: number
  readonly weft: number
  readonly outside: number
}

export const RASTER_COLORS: RasterColors = { warp: 0x16202c, weft: 0xffffff, outside: 0xe6eaef }

const TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
})
const LUT_MAX = 4095
const TO_SRGB = Uint8Array.from({ length: LUT_MAX + 1 }, (_, i) => {
  const v = i / LUT_MAX
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))
})

const linear = (rgb: number): [number, number, number] => [
  TO_LINEAR[(rgb >> 16) & 255],
  TO_LINEAR[(rgb >> 8) & 255],
  TO_LINEAR[rgb & 255],
]
/** ImageData 的位元組順序是 RGBA，在小端序機器上即為 0xAABBGGRR。 */
const pack = (rgb: number): number =>
  (0xff000000 | ((rgb & 255) << 16) | (rgb & 0xff00) | ((rgb >> 16) & 255)) >>> 0

/** 把布面畫成像素。out 為 width × height × 4 位元組，會被完整覆寫。 */
export function rasterize(
  d: Draft,
  view: View,
  mode: ClothMode,
  width: number,
  height: number,
  out: Uint8ClampedArray,
  colors: RasterColors = RASTER_COLORS,
): void {
  const pixels = new Uint32Array(out.buffer, out.byteOffset, width * height)
  if (view.scale >= 1) magnify(d, view, mode, width, height, pixels, colors)
  else minify(d, view, mode, width, height, pixels, colors)
}

/** 同一踏板、同一緯紗色的橫列看起來完全一樣，只需要畫一次。 */
const lineKey = (d: Draft, pick: number, mode: ClothMode): number =>
  d.treadling[pick] * 65536 + (mode === 'color' ? d.weftColors[pick] : 0)

function magnify(
  d: Draft,
  view: View,
  mode: ClothMode,
  width: number,
  height: number,
  pixels: Uint32Array,
  colors: RasterColors,
): void {
  const { scale } = view
  const warps = d.threading.length
  const picks = d.treadling.length
  const offX = Math.round(view.ox * scale)
  const offY = Math.round(view.oy * scale)
  const back = view.face === 'back'
  const outside = pack(colors.outside)
  const palette = d.palette.map((c) => pack(c.rgb))
  const lines = new Map<number, Uint32Array>()
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y + offY) / scale)
    const target = pixels.subarray(y * width, (y + 1) * width)
    if (row < 0 || row >= picks) {
      target.fill(outside)
      continue
    }
    const pick = rowToPick(row, picks)
    const key = lineKey(d, pick, mode)
    let line = lines.get(key)
    if (!line) {
      line = new Uint32Array(width)
      const tie = d.tieup[d.treadling[pick]]
      const weft = mode === 'color' ? palette[d.weftColors[pick]] : pack(colors.weft)
      const warpInk = pack(colors.warp)
      for (let x = 0; x < width; ) {
        const column = Math.floor((x + offX) / scale)
        const end = Math.min(width, (column + 1) * scale - offX)
        let color = outside
        if (column >= 0 && column < warps) {
          const warp = columnToWarp(column, warps, view.face)
          const seesWarp = getBit(tie, d.threading[warp]) !== back
          color = !seesWarp ? weft : mode === 'color' ? palette[d.warpColors[warp]] : warpInk
        }
        line.fill(color, x, end)
        x = end
      }
      lines.set(key, line)
    }
    target.set(line)
  }
}

/** 三次 B-spline 由 -∞ 到 x 的面積。 */
function splineArea(x: number): number {
  if (x <= -2) return 0
  if (x >= 2) return 1
  if (x > 0) return 1 - splineArea(-x)
  if (x <= -1) return (2 + x) ** 4 / 24
  return 0.5 + (2 / 3) * x - x ** 3 / 3 - x ** 4 / 8
}

/** 每格最多影響的像素數：核寬 4，加上格子本身不到 1，再加邊界。 */
const TAPS = 6

interface Axis {
  readonly from: number
  readonly to: number
  /** 每格影響的第一個像素，以及接下來 TAPS 個像素的權重。 */
  readonly start: Int32Array
  readonly weights: Float32Array
  /** 每個像素被布面覆蓋的比例。 */
  readonly cover: Float32Array
}

/**
 * 每格對各像素的權重。用面積計算，所以每格的權重總和都等於 scale：
 * 不會漏掉任何一格，也不會有哪一格特別重。
 */
function filterAxis(cells: number, origin: number, scale: number, size: number): Axis {
  const from = Math.max(0, Math.floor(origin - 3 / scale))
  const to = Math.min(cells, Math.ceil(origin + (size + 3) / scale))
  const count = Math.max(0, to - from)
  const start = new Int32Array(count)
  const weights = new Float32Array(count * TAPS)
  const cover = new Float32Array(size)
  for (let i = 0; i < count; i++) {
    const a = (from + i - origin) * scale
    const first = Math.ceil(a - 2.5)
    start[i] = first
    for (let k = 0; k < TAPS; k++) {
      const center = first + k + 0.5
      const w = splineArea(a + scale - center) - splineArea(a - center)
      weights[i * TAPS + k] = w
      if (first + k >= 0 && first + k < size) cover[first + k] += w
    }
  }
  return { from, to, start, weights, cover }
}

/** sum += Σ 權重 × 橫列。一次合併四列，減少反覆讀寫 sum 的次數。 */
function addLines(
  sum: Float32Array,
  mix: readonly (readonly [number, number])[],
  lines: readonly Float32Array[],
) {
  let i = 0
  for (; i + 4 <= mix.length; i += 4) {
    const a = lines[mix[i][0]]
    const b = lines[mix[i + 1][0]]
    const c = lines[mix[i + 2][0]]
    const d = lines[mix[i + 3][0]]
    const wa = mix[i][1]
    const wb = mix[i + 1][1]
    const wc = mix[i + 2][1]
    const wd = mix[i + 3][1]
    for (let x = 0; x < sum.length; x++) sum[x] += wa * a[x] + wb * b[x] + wc * c[x] + wd * d[x]
  }
  for (; i < mix.length; i++) {
    const [index, w] = mix[i]
    const line = lines[index]
    for (let x = 0; x < sum.length; x++) sum[x] += w * line[x]
  }
}

/**
 * 縮小顯示。布面可拆成「穿綜 × 綁綜 × 踏序」，所以先把每種橫列壓縮到像素寬，
 * 再依每列像素涵蓋的緯加權相加，不必逐格走訪整塊布。
 */
function minify(
  d: Draft,
  view: View,
  mode: ClothMode,
  width: number,
  height: number,
  pixels: Uint32Array,
  colors: RasterColors,
): void {
  const warps = d.threading.length
  const picks = d.treadling.length
  const back = view.face === 'back'
  const ax = filterAxis(warps, view.ox, view.scale, width)
  const ay = filterAxis(picks, view.oy, view.scale, height)
  const channels = mode === 'color' ? 3 : 1
  const palette = d.palette.map((c) => linear(c.rgb))

  const lines: Float32Array[] = []
  const lineOf = new Map<number, number>()
  const makeLine = (pick: number): Float32Array => {
    const line = new Float32Array(width * channels)
    const tie = d.tieup[d.treadling[pick]]
    const weft = palette[d.weftColors[pick]]
    for (let column = ax.from; column < ax.to; column++) {
      const warp = columnToWarp(column, warps, view.face)
      const seesWarp = getBit(tie, d.threading[warp]) !== back
      const i = column - ax.from
      const first = ax.start[i]
      if (channels === 1) {
        if (!seesWarp) continue
        for (let k = 0; k < TAPS; k++) {
          const x = first + k
          if (x >= 0 && x < width) line[x] += ax.weights[i * TAPS + k]
        }
      } else {
        const c = seesWarp ? palette[d.warpColors[warp]] : weft
        for (let k = 0; k < TAPS; k++) {
          const x = first + k
          if (x < 0 || x >= width) continue
          const w = ax.weights[i * TAPS + k]
          line[x * 3] += w * c[0]
          line[x * 3 + 1] += w * c[1]
          line[x * 3 + 2] += w * c[2]
        }
      }
    }
    return line
  }

  // 每列像素由哪些橫列組成、各佔多少。
  const mixes: Map<number, number>[] = Array.from({ length: height }, () => new Map())
  for (let row = ay.from; row < ay.to; row++) {
    const pick = rowToPick(row, picks)
    const key = lineKey(d, pick, mode)
    let index = lineOf.get(key)
    if (index === undefined) {
      index = lines.length
      lineOf.set(key, index)
      lines.push(makeLine(pick))
    }
    const i = row - ay.from
    for (let k = 0; k < TAPS; k++) {
      const y = ay.start[i] + k
      const w = ay.weights[i * TAPS + k]
      if (y >= 0 && y < height && w > 0) mixes[y].set(index, (mixes[y].get(index) ?? 0) + w)
    }
  }

  const outside = linear(colors.outside)
  const warpInk = linear(colors.warp)
  const weftInk = linear(colors.weft)
  const sum = new Float32Array(width * channels)
  for (let y = 0; y < height; y++) {
    sum.fill(0)
    addLines(sum, [...mixes[y]], lines)
    const coverY = ay.cover[y]
    const base = y * width
    for (let x = 0; x < width; x++) {
      const cover = Math.min(1, coverY * ax.cover[x])
      const rest = 1 - cover
      let r: number
      let g: number
      let b: number
      if (channels === 1) {
        const warp = sum[x]
        const weft = cover - warp
        r = warp * warpInk[0] + weft * weftInk[0]
        g = warp * warpInk[1] + weft * weftInk[1]
        b = warp * warpInk[2] + weft * weftInk[2]
      } else {
        r = sum[x * 3]
        g = sum[x * 3 + 1]
        b = sum[x * 3 + 2]
      }
      const R = TO_SRGB[((r + rest * outside[0]) * LUT_MAX + 0.5) | 0]
      const G = TO_SRGB[((g + rest * outside[1]) * LUT_MAX + 0.5) | 0]
      const B = TO_SRGB[((b + rest * outside[2]) * LUT_MAX + 0.5) | 0]
      pixels[base + x] = 0xff000000 | (B << 16) | (G << 8) | R
    }
  }
}
