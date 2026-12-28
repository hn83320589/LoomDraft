import { type Cloth, cloneCloth, clothGet, clothSet, computeCloth } from './cloth'
import { getTie, setBit } from './draft'
import { resizeDraft, setThreads, type ThreadArray, withCloth } from './edit'
import { type Draft, MAX_PICKS, MAX_WARPS } from './types'

export type Region = 'cloth' | 'threading' | 'treadling' | 'tieup' | 'warpColors' | 'weftColors'

/**
 * 選取範圍，含頭含尾。x 為畫面橫向（經紗或踏板），y 為縱向（緯紗或綜框）。
 * 穿綜、踏序與色帶每根紗只有一個值，所以永遠選取整根紗。
 */
export interface Selection {
  readonly region: Region
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

export type Clip =
  | {
      readonly kind: 'cells'
      readonly width: number
      readonly height: number
      readonly cells: readonly boolean[]
    }
  | { readonly kind: 'numbers'; readonly values: readonly number[] }
  | { readonly kind: 'colors'; readonly values: readonly number[] }

export interface PasteResult {
  readonly draft: Draft
  /** 超出邊界而沒有貼上的格數或根數。 */
  readonly clipped: number
}

const alongX = (r: Region): boolean => r === 'threading' || r === 'warpColors'
const isCells = (r: Region): r is 'cloth' | 'tieup' => r === 'cloth' || r === 'tieup'

export function regionSize(d: Draft, region: Region): { width: number; height: number } {
  const warps = d.threading.length
  const picks = d.treadling.length
  switch (region) {
    case 'cloth':
      return { width: warps, height: picks }
    case 'threading':
      return { width: warps, height: d.shaftCount }
    case 'treadling':
      return { width: d.tieup.length, height: picks }
    case 'tieup':
      return { width: d.tieup.length, height: d.shaftCount }
    case 'warpColors':
      return { width: warps, height: 1 }
    case 'weftColors':
      return { width: 1, height: picks }
  }
}

/** 整理兩個角點的順序、限制在區域內，並在單值區域擴展為整根紗。 */
export function makeSelection(
  d: Draft,
  region: Region,
  a: { x: number; y: number },
  b: { x: number; y: number },
): Selection {
  const { width, height } = regionSize(d, region)
  const clamp = (v: number, max: number) => Math.min(Math.max(0, v), max - 1)
  const box = {
    region,
    x0: clamp(Math.min(a.x, b.x), width),
    x1: clamp(Math.max(a.x, b.x), width),
    y0: clamp(Math.min(a.y, b.y), height),
    y1: clamp(Math.max(a.y, b.y), height),
  }
  if (isCells(region)) return box
  return alongX(region) ? { ...box, y0: 0, y1: height - 1 } : { ...box, x0: 0, x1: width - 1 }
}

const threadRange = (s: Selection): [number, number] => (alongX(s.region) ? [s.x0, s.x1] : [s.y0, s.y1])

export function copy(d: Draft, s: Selection): Clip {
  if (!isCells(s.region)) {
    const [from, to] = threadRange(s)
    const values = [...d[s.region].slice(from, to + 1)]
    return { kind: s.region.endsWith('Colors') ? 'colors' : 'numbers', values }
  }
  const width = s.x1 - s.x0 + 1
  const height = s.y1 - s.y0 + 1
  const cloth = s.region === 'cloth' ? computeCloth(d) : null
  const cells = Array.from({ length: width * height }, (_, i) => {
    const x = s.x0 + (i % width)
    const y = s.y0 + Math.floor(i / width)
    return cloth ? clothGet(cloth, x, y) : getTie(d, x, y)
  })
  return { kind: 'cells', width, height, cells }
}

export const clipFits = (clip: Clip, region: Region): boolean =>
  clip.kind === 'cells'
    ? isCells(region)
    : clip.kind === 'colors'
      ? region.endsWith('Colors')
      : region === 'threading' || region === 'treadling'

function writeCells(
  d: Draft,
  region: 'cloth' | 'tieup',
  entries: Iterable<readonly [number, number, boolean]>,
): PasteResult {
  const { width, height } = regionSize(d, region)
  let clipped = 0
  if (region === 'cloth') {
    const cloth: Cloth = cloneCloth(computeCloth(d))
    for (const [x, y, on] of entries) {
      if (x < 0 || x >= width || y < 0 || y >= height) clipped++
      else clothSet(cloth, x, y, on)
    }
    return { draft: withCloth(d, cloth), clipped }
  }
  const tieup = d.tieup.map((r) => r.slice())
  for (const [x, y, on] of entries) {
    if (x < 0 || x >= width || y < 0 || y >= height) clipped++
    else setBit(tieup[x], y, on)
  }
  return { draft: { ...d, tieup }, clipped }
}

function writeThreads(d: Draft, field: ThreadArray, from: number, values: readonly number[]): PasteResult {
  const length = d[field].length
  return {
    draft: setThreads(
      d,
      field,
      values.map((v, i) => [from + i, v] as const),
    ),
    clipped: values.filter((_, i) => from + i < 0 || from + i >= length).length,
  }
}

export function paste(d: Draft, region: Region, at: { x: number; y: number }, clip: Clip): PasteResult {
  if (!clipFits(clip, region)) throw new TypeError('複製的內容不能貼在這一區')
  if (clip.kind !== 'cells')
    return writeThreads(d, region as ThreadArray, alongX(region) ? at.x : at.y, clip.values)
  return writeCells(d, region as 'cloth' | 'tieup', tile(clip, at.x, at.y, clip.width, clip.height))
}

/** 逐格產生，不先建立整個清單；整塊布可達一千萬格。 */
function* tile(
  clip: Extract<Clip, { kind: 'cells' }>,
  x0: number,
  y0: number,
  width: number,
  height: number,
): Generator<readonly [number, number, boolean]> {
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      yield [x0 + x, y0 + y, clip.cells[(y % clip.height) * clip.width + (x % clip.width)]]
}

/** 把選取範圍往右、往上重複。需要時延伸布面，超過上限的部分裁掉。 */
export function repeat(d: Draft, s: Selection, timesX: number, timesY: number): PasteResult {
  const clip = copy(d, s)
  if (clip.kind !== 'cells') {
    const times = alongX(s.region) ? timesX : timesY
    const [from] = threadRange(s)
    const wanted = clip.values.length * times
    const length = Math.min(wanted, (alongX(s.region) ? MAX_WARPS : MAX_PICKS) - from)
    const values = Array.from({ length }, (_, i) => clip.values[i % clip.values.length])
    const { draft } = writeThreads(grow(d, s.region, from + length), s.region as ThreadArray, from, values)
    return { draft, clipped: wanted - length }
  }
  const width = clip.width * timesX
  const height = clip.height * timesY
  const target =
    s.region === 'cloth'
      ? resizeDraft(
          d,
          Math.min(MAX_WARPS, Math.max(d.threading.length, s.x0 + width)),
          Math.min(MAX_PICKS, Math.max(d.treadling.length, s.y0 + height)),
        )
      : d
  // 先裁到區域內再產生格子；倍數很大時，裁掉的部分可能有數億格。
  const size = regionSize(target, s.region)
  const w = Math.min(width, size.width - s.x0)
  const h = Math.min(height, size.height - s.y0)
  const { draft } = writeCells(target, s.region as 'cloth' | 'tieup', tile(clip, s.x0, s.y0, w, h))
  return { draft, clipped: width * height - w * h }
}

function grow(d: Draft, region: Region, length: number): Draft {
  return alongX(region)
    ? resizeDraft(d, Math.min(MAX_WARPS, Math.max(d.threading.length, length)), d.treadling.length)
    : resizeDraft(d, d.threading.length, Math.min(MAX_PICKS, Math.max(d.treadling.length, length)))
}

/** 色帶只有一格寬，沿著窄邊翻轉沒有意義。 */
export const canMirror = (s: Selection, direction: 'horizontal' | 'vertical'): boolean =>
  !s.region.endsWith('Colors') || alongX(s.region) === (direction === 'horizontal')

/** 左右（horizontal）或上下（vertical）翻轉選取範圍，以畫面看到的方向為準。 */
export function mirror(d: Draft, s: Selection, direction: 'horizontal' | 'vertical'): Draft {
  const clip = copy(d, s)
  if (clip.kind === 'cells') {
    const { width, height, cells } = clip
    const flipped = cells.map((_, i) => {
      const x = i % width
      const y = Math.floor(i / width)
      return direction === 'horizontal'
        ? cells[y * width + (width - 1 - x)]
        : cells[(height - 1 - y) * width + x]
    })
    return paste(d, s.region, { x: s.x0, y: s.y0 }, { ...clip, cells: flipped }).draft
  }
  if (!canMirror(s, direction)) return d
  const reversesOrder = alongX(s.region) === (direction === 'horizontal')
  const low = Math.min(...clip.values)
  const high = Math.max(...clip.values)
  const values = reversesOrder ? clip.values.toReversed() : clip.values.map((v) => high + low - v)
  return paste(d, s.region, { x: s.x0, y: s.y0 }, { ...clip, values }).draft
}
