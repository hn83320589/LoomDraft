import { describe, expect, it } from 'vitest'
import { deriveFromCloth, minimumFor, simplify } from '../../src/core/derive/derive'
import { computeCloth } from '../../src/core/draft/cloth'
import { STUDIO_LOOM } from '../../src/core/draft/types'
import { loomFit } from '../../src/core/loom/fit'
import { refCloth, refMinShafts, refMinTreadles } from '../reference/reference'
import { draftOf, fromGrid, picture, randomCloth, randomDraft, toGrid, toPlain } from '../support/convert'
import { forAll } from '../support/forAll'

const tile = (rows: string[], n: number) =>
  picture(...Array.from({ length: n }, () => rows.map((r) => r.repeat(n))).flat())

const PLAIN = tile(['X.', '.X'], 4)
const TWILL = tile(['X..X', '..XX', '.XX.', 'XX..'], 3)
const SATIN = tile(['X....', '..X..', '....X', '.X...', '...X.'], 3)

/** 對角線圖案：n 根經紗的直行全部不同。 */
const diagonal = (n: number) =>
  fromGrid(Array.from({ length: n }, (_, p) => Array.from({ length: n }, (_, w) => w === p)))

describe('由布面反推', () => {
  it.each([
    ['平紋', PLAIN, 2, 2],
    ['2/2 斜紋', TWILL, 4, 4],
    ['五枚緞紋', SATIN, 5, 5],
  ])('%s 的最少片數與踏板數', (_name, cloth, shafts, treadles) => {
    const s = deriveFromCloth(cloth)
    expect([s.shaftCount, s.tieup.length]).toEqual([shafts, treadles])
    expect(computeCloth(s)).toEqual(cloth)
  })

  it('全空或全滿的布也需要一片綜與一個踏板', () => {
    for (const cloth of [picture('...', '...'), picture('XX', 'XX', 'XX')]) {
      expect(minimumFor(cloth)).toEqual({ shafts: 1, treadles: 1 })
      expect(computeCloth(deriveFromCloth(cloth))).toEqual(cloth)
    }
  })

  it('2,000 個隨機布面：還原後逐格相同，數量等於參考最小值', () => {
    forAll(
      2000,
      (r) => randomCloth(r),
      (g) => {
        const s = deriveFromCloth(fromGrid(g))
        expect(toGrid(computeCloth(s))).toEqual(g)
        expect(s.shaftCount).toBe(refMinShafts(g))
        expect(s.tieup.length).toBe(refMinTreadles(g))
      },
    )
  })

  it('窮舉所有 3×3 布面與所有兩片綜、兩踏板的組合，證實無法更少', () => {
    const reachable = new Set<string>()
    const key = (g: boolean[][]) => g.flat().map(Number).join('')
    for (let tie = 0; tie < 16; tie++)
      for (let th = 0; th < 8; th++)
        for (let tr = 0; tr < 8; tr++)
          reachable.add(
            key(
              refCloth({
                threading: [th & 1, (th >> 1) & 1, (th >> 2) & 1],
                treadling: [tr & 1, (tr >> 1) & 1, (tr >> 2) & 1],
                ties: [
                  [!!(tie & 1), !!(tie & 2)],
                  [!!(tie & 4), !!(tie & 8)],
                ],
              }),
            ),
          )
    for (let v = 0; v < 512; v++) {
      const g = [0, 1, 2].map((p) => [0, 1, 2].map((w) => ((v >> (p * 3 + w)) & 1) === 1))
      const m = minimumFor(fromGrid(g))
      expect(m.shafts <= 2 && m.treadles <= 2).toBe(reachable.has(key(g)))
    }
  })

  it('沿用原編號時仍是最小值，布面不變', () => {
    forAll(
      500,
      (r) => randomDraft(r),
      (d) => {
        const s = simplify(d)
        const grid = refCloth(toPlain(d))
        expect(toGrid(computeCloth(s))).toEqual(grid)
        expect(s.shaftCount).toBe(refMinShafts(grid))
        expect(s.tieup.length).toBe(refMinTreadles(grid))
      },
    )
  })

  it('已經是最小的設計，化簡後編號完全不變', () => {
    const d = draftOf(
      [3, 2, 1, 0, 1, 2],
      [
        [0, 1],
        [1, 2],
        [2, 3],
        [0, 3],
      ],
      [2, 1, 0, 3],
      4,
    )
    const s = simplify(d)
    expect([...s.threading]).toEqual([...d.threading])
    expect([...s.treadling]).toEqual([...d.treadling])
    expect(s.tieup).toEqual(d.tieup)
  })

  it.each([
    [1, 1],
    [1, 7],
    [7, 1],
  ])('%i 根經紗、%i 根緯紗也能處理', (warps, picks) => {
    const g = Array.from({ length: picks }, (_, p) =>
      Array.from({ length: warps }, (_, w) => (p + w) % 2 === 0),
    )
    expect(toGrid(computeCloth(deriveFromCloth(fromGrid(g))))).toEqual(g)
  })
})

describe('超過織機限制', () => {
  it('需要 9 片綜：顯示需要 9 片並標出造成的經紗，布面不受影響', () => {
    const cloth = diagonal(9)
    const s = deriveFromCloth(cloth)
    const fit = loomFit(s, STUDIO_LOOM)
    expect(fit).toMatchObject({
      usedShafts: 9,
      usedTreadles: 9,
      ok: false,
      excessWarps: [8],
      excessPicks: [],
    })
    expect(computeCloth(s)).toEqual(cloth)
  })

  it('需要 11 個踏板時標出緯紗', () => {
    const fit = loomFit(deriveFromCloth(diagonal(11)))
    expect(fit.usedTreadles).toBe(11)
    expect(fit.excessPicks).toEqual([10])
  })

  it('標出的是根數最少的那一組，不是最後出現的', () => {
    const threading = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8]
    const fit = loomFit(draftOf(threading, [[0]], [0], 9))
    expect(fit.excessWarps).toEqual([0])
  })

  it('拿掉標出的紗之後就能放進織機', () => {
    forAll(
      300,
      (r) => randomDraft(r, 60, 60, 20, 20),
      (d) => {
        const fit = loomFit(d)
        const keepW = [...d.threading].filter((_, i) => !fit.excessWarps.includes(i))
        const keepP = [...d.treadling].filter((_, i) => !fit.excessPicks.includes(i))
        expect(new Set(keepW).size).toBe(Math.min(8, fit.usedShafts))
        expect(new Set(keepP).size).toBe(Math.min(10, fit.usedTreadles))
      },
    )
  })
})
