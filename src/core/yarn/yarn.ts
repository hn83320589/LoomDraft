import type { Draft } from '../draft/types'

export interface YarnParams {
  /** 經密、緯密：每公分根數。 */
  readonly endsPerCm: number
  readonly picksPerCm: number
  /** 縮率：0 到 50 的百分比。 */
  readonly warpTakeUp: number
  readonly weftTakeUp: number
  /** 機頭損耗：每根經紗多留的公尺數。 */
  readonly loomWaste: number
  /** 公制支數：每公克的公尺數。 */
  readonly warpNm: number
  readonly weftNm: number
}

export const DEFAULT_YARN: YarnParams = {
  endsPerCm: 8,
  picksPerCm: 8,
  warpTakeUp: 10,
  weftTakeUp: 8,
  loomWaste: 0.6,
  warpNm: 10,
  weftNm: 10,
}

export interface YarnLine {
  /** 色盤索引。 */
  readonly color: number
  readonly threads: number
  readonly meters: number
  readonly grams: number
}

export interface YarnReport {
  /** 筘幅與織長，單位公尺。 */
  readonly width: number
  readonly length: number
  readonly warp: YarnLine[]
  readonly weft: YarnLine[]
  readonly total: { readonly meters: number; readonly grams: number }
}

export type YarnErrors = Partial<Record<keyof YarnParams, string>>

export function validateYarn(p: YarnParams): YarnErrors {
  const errors: YarnErrors = {}
  for (const key of ['endsPerCm', 'picksPerCm', 'warpNm', 'weftNm'] as const) {
    if (!Number.isFinite(p[key]) || p[key] <= 0) errors[key] = '必須大於 0'
  }
  for (const key of ['warpTakeUp', 'weftTakeUp'] as const) {
    if (!Number.isFinite(p[key]) || p[key] < 0 || p[key] > 50) errors[key] = '必須介於 0 到 50'
  }
  if (!Number.isFinite(p.loomWaste) || p.loomWaste < 0) errors.loomWaste = '不可小於 0'
  return errors
}

function countColors(colors: Uint16Array): Map<number, number> {
  const counts = new Map<number, number>()
  for (const c of colors) counts.set(c, (counts.get(c) ?? 0) + 1)
  return new Map([...counts].sort((a, b) => a[0] - b[0]))
}

/** 傳回未進位的數值；顯示時才用 round2，避免先進位再加總。 */
export function calcYarn(d: Draft, p: YarnParams): YarnReport {
  const errors = Object.entries(validateYarn(p))
  if (errors.length > 0) throw new RangeError(errors.map(([k, m]) => `${k}：${m}`).join('；'))
  const width = d.threading.length / p.endsPerCm / 100
  const length = d.treadling.length / p.picksPerCm / 100
  const perWarp = length / (1 - p.warpTakeUp / 100) + p.loomWaste
  const perPick = width / (1 - p.weftTakeUp / 100)
  const lines = (colors: Uint16Array, perThread: number, nm: number): YarnLine[] =>
    [...countColors(colors)].map(([color, threads]) => ({
      color,
      threads,
      meters: threads * perThread,
      grams: (threads * perThread) / nm,
    }))
  const warp = lines(d.warpColors, perWarp, p.warpNm)
  const weft = lines(d.weftColors, perPick, p.weftNm)
  const all = [...warp, ...weft]
  return {
    width,
    length,
    warp,
    weft,
    total: { meters: all.reduce((s, l) => s + l.meters, 0), grams: all.reduce((s, l) => s + l.grams, 0) },
  }
}

/** 四捨五入到小數兩位；補償 1.005 這類二進位誤差。 */
export function round2(v: number): number {
  return Math.round(v * 100 * (1 + Number.EPSILON * 4)) / 100
}
