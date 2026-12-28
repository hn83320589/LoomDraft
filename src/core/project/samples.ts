import { padToLoom, tieupFromLists } from '../draft/draft'
import type { Draft, PaletteColor } from '../draft/types'
import { contentOf, type ProjectContent } from './project'

export interface Sample {
  readonly id: string
  readonly note: string
  readonly content: ProjectContent
}

const WHITE: PaletteColor = { name: '生白', rgb: 0xf4f1e8 }
const INDIGO: PaletteColor = { name: '靛藍', rgb: 0x27477f }
const MADDER: PaletteColor = { name: '茜紅', rgb: 0xa63a35 }
const WELD: PaletteColor = { name: '梔子黃', rgb: 0xe0a92e }
const INK: PaletteColor = { name: '墨', rgb: 0x23272e }
const PALETTE = [WHITE, INDIGO, MADDER, WELD, INK]

/** 各參數都是一個循環，會重複填滿整塊布；編號從 1 開始。 */
interface Recipe {
  warps: number
  picks: number
  threading: number[]
  tieup: number[][]
  treadling: number[]
  warpColors: number[]
  weftColors: number[]
}

function weave(r: Recipe): Draft {
  const fill = (cycle: number[], length: number) =>
    Uint16Array.from({ length }, (_, i) => cycle[i % cycle.length] - 1)
  const shaftCount = Math.max(...r.threading)
  return padToLoom({
    threading: fill(r.threading, r.warps),
    treadling: fill(r.treadling, r.picks),
    tieup: tieupFromLists(
      r.tieup.map((t) => t.map((s) => s - 1)),
      shaftCount,
    ),
    shaftCount,
    warpColors: fill(r.warpColors, r.warps),
    weftColors: fill(r.weftColors, r.picks),
    palette: PALETTE,
  })
}

const TWILL_TIE = [
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 1],
]

const sample = (id: string, name: string, note: string, recipe: Recipe): Sample => ({
  id,
  note,
  content: contentOf(name, weave(recipe)),
})

export const SAMPLES: readonly Sample[] = [
  sample('plain', '平紋', '2 片綜、2 個踏板。最牢固的組織。', {
    warps: 48,
    picks: 48,
    threading: [1, 2],
    tieup: [[1], [2]],
    treadling: [1, 2],
    warpColors: [2],
    weftColors: [1],
  }),
  sample('twill', '2/2 斜紋', '4 片綜、4 個踏板。浮線最長 2。', {
    warps: 48,
    picks: 48,
    threading: [1, 2, 3, 4],
    tieup: TWILL_TIE,
    treadling: [1, 2, 3, 4],
    warpColors: [2],
    weftColors: [1],
  }),
  sample('satin', '五枚緞紋', '5 片綜、5 個踏板。浮線最長 4。', {
    warps: 50,
    picks: 50,
    threading: [1, 2, 3, 4, 5],
    tieup: [[1], [3], [5], [2], [4]],
    treadling: [1, 2, 3, 4, 5],
    warpColors: [3],
    weftColors: [4],
  }),
  sample('houndstooth', '千鳥格', '2/2 斜紋，經緯都是深色 4 根、淺色 4 根。請切到「配色」看花紋。', {
    warps: 64,
    picks: 64,
    threading: [1, 2, 3, 4],
    tieup: TWILL_TIE,
    treadling: [1, 2, 3, 4],
    warpColors: [5, 5, 5, 5, 1, 1, 1, 1],
    weftColors: [5, 5, 5, 5, 1, 1, 1, 1],
  }),
  sample('double', '雙層布（會分層）', '兩層平紋疊在一起，彼此沒有接結，整塊布會散開。', {
    warps: 48,
    picks: 48,
    threading: [1, 2, 3, 4],
    // 1、3 片綜是上層，2、4 片是下層。織下層時上層經紗全部浮起。
    tieup: [[1], [1, 3, 2], [3], [1, 3, 4]],
    treadling: [1, 2, 3, 4],
    warpColors: [2, 4],
    weftColors: [2, 4],
  }),
  sample('long-floats', '浮線過長', '8 片綜的 1/7 斜紋，緯紗浮線長達 7，超過預設上限 5。', {
    warps: 48,
    picks: 48,
    threading: [1, 2, 3, 4, 5, 6, 7, 8],
    tieup: [[1], [2], [3], [4], [5], [6], [7], [8]],
    treadling: [1, 2, 3, 4, 5, 6, 7, 8],
    warpColors: [5],
    weftColors: [3],
  }),
  sample('point-twill', '山形斜紋', '8 片綜山形穿法。可以試著修改綁綜，看整塊布如何改變。', {
    warps: 57,
    picks: 56,
    threading: [1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2],
    tieup: [
      [1, 2, 5, 6],
      [2, 3, 6, 7],
      [3, 4, 7, 8],
      [4, 5, 8, 1],
      [5, 6, 1, 2],
      [6, 7, 2, 3],
      [7, 8, 3, 4],
      [8, 1, 4, 5],
    ],
    treadling: [1, 2, 3, 4, 5, 6, 7, 8],
    warpColors: [2],
    weftColors: [1],
  }),
]

/** 新專案：小塊平紋，馬上可以修改。 */
export const blankContent = (name: string, warps: number, picks: number): ProjectContent =>
  contentOf(
    name,
    weave({
      warps,
      picks,
      threading: [1, 2],
      tieup: [[1], [2]],
      treadling: [1, 2],
      warpColors: [2],
      weftColors: [1],
    }),
  )
