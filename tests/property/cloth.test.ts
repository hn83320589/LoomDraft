import { describe, expect, it } from 'vitest'
import { clothGet, computeCloth, flipCloth } from '../../src/core/draft/cloth'
import { isWarpUp, padToLoom, withTie } from '../../src/core/draft/draft'
import { refCloth } from '../reference/reference'
import { draftOf, fromGrid, picture, randomCloth, randomDraft, toGrid, toPlain } from '../support/convert'
import { forAll } from '../support/forAll'

describe('布面計算', () => {
  it('2,000 組隨機穿綜、綁綜、踏序，與參考實作逐格相同', () => {
    forAll(
      2000,
      (r) => randomDraft(r),
      (d) => expect(toGrid(computeCloth(d))).toEqual(refCloth(toPlain(d))),
    )
  })

  it('超過 32 片綜時仍與參考實作相同', () => {
    forAll(
      100,
      (r) => randomDraft(r, 90, 60, 70, 50),
      (d) => expect(toGrid(computeCloth(d))).toEqual(refCloth(toPlain(d))),
    )
  })

  it('單格查詢與整塊計算一致', () => {
    forAll(
      200,
      (r) => randomDraft(r),
      (d) => {
        const c = computeCloth(d)
        for (let p = 0; p < c.picks; p++)
          for (let w = 0; w < c.warps; w++) expect(isWarpUp(d, w, p)).toBe(clothGet(c, w, p))
      },
    )
  })

  it('補足到織機的片數不會改變布面', () => {
    forAll(
      200,
      (r) => randomDraft(r),
      (d) => {
        const padded = padToLoom(d)
        expect(padded.shaftCount).toBeGreaterThanOrEqual(8)
        expect(padded.tieup.length).toBeGreaterThanOrEqual(10)
        expect(computeCloth(padded)).toEqual(computeCloth(d))
      },
    )
  })

  it('修改一格綁綜只影響那片綜與那個踏板，原設計不變', () => {
    const d = draftOf([0, 1, 0, 1], [[0], [1]], [0, 1, 0], 2)
    const next = withTie(d, 0, 1, true)
    expect(toGrid(computeCloth(next))).toEqual([
      [true, true, true, true],
      [false, true, false, true],
      [true, true, true, true],
    ])
    expect(isWarpUp(d, 1, 0)).toBe(false)
    expect(withTie(d, 0, 0, true)).toBe(d)
  })
})

describe('背面', () => {
  it('手算 4×4 非對稱案例：左右翻轉，而且黑白互換', () => {
    const front = picture('XX..', 'X...', '.XX.', 'XXXX')
    // 第一行由右往左讀是 ..XX，再黑白互換成 XX..
    const back = picture('XX..', 'XXX.', 'X..X', '....')
    expect(toGrid(flipCloth(front))).toEqual(toGrid(back))
  })

  it('連續翻面兩次回到原圖', () => {
    forAll(
      500,
      (r) => fromGrid(randomCloth(r, 70, 20)),
      (c) => expect(flipCloth(flipCloth(c))).toEqual(c),
    )
  })
})
