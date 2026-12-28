import { describe, expect, it } from 'vitest'
import { FLOAT_KINDS, findFloats, floatAt } from '../../src/core/analyze/floats'
import { findLiftable, liftableMask } from '../../src/core/analyze/layers'
import { clothGet } from '../../src/core/draft/cloth'
import { type Grid, refFallsApart, refIsLiftable, refRuns } from '../reference/reference'
import { fromGrid, picture, randomCloth } from '../support/convert'
import { forAll } from '../support/forAll'

const tile = (rows: string[], n: number) =>
  picture(...Array.from({ length: n }, () => rows.map((r) => r.repeat(n))).flat())
const TWILL = tile(['X..X', '..XX', '.XX.', 'XX..'], 4)
const SATIN = tile(['X....', '..X..', '....X', '.X...', '...X.'], 4)

const list = (cloth: Parameters<typeof findFloats>[0], limit: number) => {
  const report = findFloats(cloth, limit)
  return Array.from({ length: report.listed }, (_, i) => floatAt(report, i))
}
const sortKey = (f: { kind: string; thread: number; start: number; length: number }) =>
  `${f.kind}/${f.thread}/${f.start}/${f.length}`

describe('浮線', () => {
  it('2/2 斜紋最長為 2，五枚緞紋最長為 4', () => {
    expect(Math.max(...findFloats(TWILL, 5).longest)).toBe(2)
    expect(Math.max(...findFloats(SATIN, 5).longest)).toBe(4)
  })

  it('等於上限不算超過，多一格才算', () => {
    const cloth = picture('.XXXXX.', 'X.X.X.X')
    expect(findFloats(cloth, 5).total).toBe(0)
    expect(list(cloth, 4)).toEqual([{ kind: 'weft-back', thread: 1, start: 1, length: 5 }])
  })

  it('分辨正面與背面、經浮與緯浮', () => {
    const cloth = picture('X...', 'X.XX', 'XX.X')
    const found = list(cloth, 2)
    expect(found).toContainEqual({ kind: 'warp-front', thread: 0, start: 0, length: 3 })
    expect(found).toContainEqual({ kind: 'weft-front', thread: 2, start: 1, length: 3 })
    expect(found).toHaveLength(2)
  })

  it('碰到布邊即結束，不與另一端相接', () => {
    expect(findFloats(picture('XX.XX'), 1).longest).toEqual([1, 1, 1, 2])
  })

  it.each([1, 2, 3, 5])('1,000 個隨機布面，上限 %i 時位置與長度和參考實作一致', (limit) => {
    forAll(
      1000,
      (r) => randomCloth(r, 40, 24),
      (g) => {
        const cloth = fromGrid(g)
        const runs = refRuns(g)
        expect(list(cloth, limit).map(sortKey).sort()).toEqual(
          runs
            .filter((f) => f.length > limit)
            .map(sortKey)
            .sort(),
        )
        const report = findFloats(cloth, limit)
        FLOAT_KINDS.forEach((kind, k) => {
          expect(report.longest[k]).toBe(
            Math.max(0, ...runs.filter((f) => f.kind === kind).map((f) => f.length)),
          )
        })
      },
    )
  })

  it('標示的格子剛好就是超長浮線經過的格子', () => {
    forAll(
      300,
      (r) => randomCloth(r, 40, 20),
      (g) => {
        const report = findFloats(fromGrid(g), 3)
        const front = g.map((row) => row.map(() => false))
        const back = g.map((row) => row.map(() => false))
        for (const f of refRuns(g).filter((x) => x.length > 3)) {
          const target = f.kind.endsWith('front') ? front : back
          for (let i = f.start; i < f.start + f.length; i++) {
            if (f.kind.startsWith('warp')) target[i][f.thread] = true
            else target[f.thread][i] = true
          }
        }
        g.forEach((row, p) => {
          row.forEach((_, w) => {
            expect(clothGet(report.frontMask, w, p)).toBe(front[p][w])
            expect(clothGet(report.backMask, w, p)).toBe(back[p][w])
          })
        })
      },
    )
  })

  it('清單截斷時，總數與標示仍然完整', () => {
    const cloth = tile(['XXXX', '....'], 8)
    const full = findFloats(cloth, 1)
    const cut = findFloats(cloth, 1, 3)
    expect(cut.listed).toBe(3)
    expect(cut.total).toBe(full.total)
    expect(cut.backMask).toEqual(full.backMask)
  })
})

function* allGrids(warps: number, picks: number): Generator<Grid> {
  for (let v = 0; v < 2 ** (warps * picks); v++) {
    yield Array.from({ length: picks }, (_, p) =>
      Array.from({ length: warps }, (_, w) => ((v >>> (p * warps + w)) & 1) === 1),
    )
  }
}

describe('分層', () => {
  it.each([
    [2, 2, 2],
    [2, 3, 6],
    [3, 3, 102],
    [3, 4, 906],
    [4, 4, 22730],
  ])('%i×%i 窮舉：不會散開的有 %i 種，且列出的紗都能掀起', (warps, picks, expected) => {
    let holds = 0
    for (const g of allGrids(warps, picks)) {
      const set = findLiftable(fromGrid(g))
      if (!set) holds++
      else if (
        set.warps.length + set.picks.length === 0 ||
        set.warps.length + set.picks.length === warps + picks ||
        !refIsLiftable(g, set.warps, set.picks)
      )
        expect.fail(`列出的紗無法掀起：${JSON.stringify(g)}`)
    }
    expect(holds).toBe(expected)
  })

  it('1,500 個隨機布面的判斷與窮舉所有紗組相同', () => {
    forAll(
      1500,
      (r) => randomCloth(r, 7, 6),
      (g) => {
        const set = findLiftable(fromGrid(g))
        expect(set !== null).toBe(refFallsApart(g))
        if (set) expect(refIsLiftable(g, set.warps, set.picks)).toBe(true)
      },
    )
  })

  it('較大的隨機布面：列出的紗組通過逐點檢查', () => {
    forAll(
      500,
      (r) => randomCloth(r, 60, 60),
      (g) => {
        const set = findLiftable(fromGrid(g))
        if (set) expect(refIsLiftable(g, set.warps, set.picks)).toBe(true)
      },
    )
  })

  it('雙層平紋：列出上層的經紗與緯紗，標色等於上層露出的格子', () => {
    // 奇數經緯是上層平紋，偶數是下層平紋。
    const g = Array.from({ length: 8 }, (_, p) =>
      Array.from({ length: 8 }, (_, w) => {
        const top = { w: w % 2 === 0, p: p % 2 === 0 }
        if (top.w && !top.p) return true
        if (!top.w && top.p) return false
        return (Math.floor(w / 2) + Math.floor(p / 2)) % 2 === 0
      }),
    )
    const cloth = fromGrid(g)
    const set = findLiftable(cloth)!
    expect(set).toEqual({ warps: [0, 2, 4, 6], picks: [0, 2, 4, 6] })
    const mask = liftableMask(cloth, set)
    // 上層經緯交會處與上層壓住下層處都看得到上層。
    expect(clothGet(mask, 0, 1)).toBe(true)
    expect(clothGet(mask, 1, 0)).toBe(true)
    expect(clothGet(mask, 1, 1)).toBe(false)
  })

  it('單根經紗或單根緯紗的布必定散開', () => {
    for (const cloth of [picture('X'), picture('.'), picture('X.X.'), picture('X', '.', 'X')]) {
      expect(findLiftable(cloth)).not.toBeNull()
    }
  })
})
