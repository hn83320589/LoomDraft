import { describe, expect, it } from 'vitest'
import { computeCloth } from '../../src/core/draft/cloth'
import { padToLoom, tieupToLists } from '../../src/core/draft/draft'
import {
  applyColorSequence,
  guessedFields,
  parseColorSequence,
  resizeDraft,
  setThreads,
  withCloth,
} from '../../src/core/draft/edit'
import {
  canMirror,
  copy,
  makeSelection,
  mirror,
  paste,
  type Region,
  repeat,
} from '../../src/core/draft/select'
import { SAMPLES } from '../../src/core/project/samples'
import { HISTORY_LIMIT, record, redo, startHistory, undo } from '../../src/state/history'
import { draftOf, picture, randomDraft, toGrid } from '../support/convert'
import { forAll } from '../support/forAll'

const base = padToLoom(draftOf([0, 1, 2, 3, 2, 1], [[0, 1], [1, 2], [2, 3], [0]], [0, 1, 2, 3, 0], 4))
const sel = (region: Region, x0: number, y0: number, x1: number, y1: number, d = base) =>
  makeSelection(d, region, { x: x0, y: y0 }, { x: x1, y: y1 })
const grid = (d: typeof base) => toGrid(computeCloth(d))

describe('選取操作', () => {
  it('選取範圍會整理順序並限制在區域內；穿綜與踏序一律選整根紗', () => {
    expect(sel('cloth', 99, 3, 2, -5)).toEqual({ region: 'cloth', x0: 2, x1: 5, y0: 0, y1: 3 })
    expect(sel('threading', 1, 2, 3, 2)).toMatchObject({ x0: 1, x1: 3, y0: 0, y1: 7 })
    expect(sel('treadling', 1, 2, 1, 4)).toMatchObject({ x0: 0, x1: 9, y0: 2, y1: 4 })
  })

  it('布面：複製後貼上，只有目標範圍改變', () => {
    const clip = copy(base, sel('cloth', 0, 0, 1, 1))
    const { draft, clipped } = paste(base, 'cloth', { x: 4, y: 3 }, clip)
    const before = grid(base)
    const after = grid(draft)
    expect(clipped).toBe(0)
    after.forEach((row, p) => {
      row.forEach((v, w) => {
        const inside = w >= 4 && p >= 3
        expect(v).toBe(inside ? before[p - 3][w - 4] : before[p][w])
      })
    })
  })

  it('貼到邊界外會裁切並回報數量', () => {
    const clip = copy(base, sel('cloth', 0, 0, 2, 1))
    expect(paste(base, 'cloth', { x: 5, y: 4 }, clip).clipped).toBe(5)
    const threads = copy(base, sel('threading', 0, 0, 3, 0))
    const r = paste(base, 'threading', { x: 4, y: 0 }, threads)
    expect(r.clipped).toBe(2)
    expect([...r.draft.threading]).toEqual([0, 1, 2, 3, 0, 1])
  })

  it('穿綜可以貼到踏序，但不能貼到布面', () => {
    const clip = copy(base, sel('threading', 0, 0, 4, 0))
    expect([...paste(base, 'treadling', { x: 0, y: 0 }, clip).draft.treadling]).toEqual([0, 1, 2, 3, 2])
    expect(() => paste(base, 'cloth', { x: 0, y: 0 }, clip)).toThrow('不能貼')
  })

  it('重複：布面往右往上延伸，每一塊都與原選取相同', () => {
    const s = sel('cloth', 0, 0, 3, 2)
    const { draft } = repeat(base, s, 3, 4)
    const before = grid(base)
    const after = grid(draft)
    expect([draft.threading.length, draft.treadling.length]).toEqual([12, 12])
    after.forEach((row, p) => {
      row.forEach((v, w) => {
        expect(v).toBe(before[p % 3][w % 4])
      })
    })
  })

  it('重複：穿綜與色帶沿著紗的方向延伸', () => {
    const a = repeat(base, sel('threading', 0, 0, 2, 0), 4, 9).draft
    expect([...a.threading]).toEqual([0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2])
    const b = repeat(base, sel('weftColors', 0, 0, 0, 1), 9, 3).draft
    expect(b.treadling.length).toBe(6)
  })

  it('重複超過上限時裁切並回報', () => {
    const r = repeat(base, sel('threading', 0, 0, 5, 0), 400, 1)
    expect(r.draft.threading.length).toBe(2000)
    expect(r.clipped).toBe(400)
  })

  it('倍數填到最大時，先裁切再產生格子，不會耗盡記憶體', () => {
    const twill = SAMPLES.find((s) => s.id === 'twill')!.content.draft
    const all = makeSelection(twill, 'cloth', { x: 0, y: 0 }, { x: 47, y: 47 })
    const r = repeat(twill, all, 500, 500)
    expect([r.draft.threading.length, r.draft.treadling.length]).toEqual([2000, 5000])
    expect(r.clipped).toBe(24000 * 24000 - 2000 * 5000)
  })

  it('鏡射：左右與上下方向正確', () => {
    const d = withCloth(base, picture('X..X..', '......', 'XX....', '.X....', 'X.....'))
    const h = grid(mirror(d, sel('cloth', 0, 0, 2, 4), 'horizontal'))
    expect(h).toEqual(toGrid(picture('..XX..', '......', '.XX...', '.X....', '..X...')))
    const v = grid(mirror(d, sel('cloth', 0, 0, 5, 4), 'vertical'))
    expect(v).toEqual(toGrid(picture('X.....', '.X....', 'XX....', '......', 'X..X..')))
  })

  it('鏡射：穿綜左右為順序相反，上下為綜框編號相反', () => {
    const s = sel('threading', 0, 0, 3, 0)
    expect([...mirror(base, s, 'horizontal').threading]).toEqual([3, 2, 1, 0, 2, 1])
    expect([...mirror(base, s, 'vertical').threading]).toEqual([3, 2, 1, 0, 2, 1])
    const t = sel('treadling', 0, 0, 0, 1)
    expect([...mirror(base, t, 'vertical').treadling]).toEqual([1, 0, 2, 3, 0])
    expect([...mirror(base, t, 'horizontal').treadling]).toEqual([1, 0, 2, 3, 0])
  })

  it('任何區域鏡射兩次都還原', () => {
    const regions: Region[] = ['cloth', 'threading', 'treadling', 'tieup', 'warpColors', 'weftColors']
    forAll(
      400,
      (r) => {
        const d = padToLoom(randomDraft(r, 20, 20))
        const region = r.pick(regions)
        const corner = () => ({ x: r.int(0, 25), y: r.int(0, 25) })
        return {
          d,
          s: makeSelection(d, region, corner(), corner()),
          dir: r.pick(['horizontal', 'vertical'] as const),
        }
      },
      ({ d, s, dir }) => {
        const twice = mirror(mirror(d, s, dir), s, dir)
        expect(grid(twice)).toEqual(grid(d))
        expect(tieupToLists(padToLoom(twice)).length).toBeGreaterThanOrEqual(10)
        if (s.region !== 'cloth') expect(twice).toEqual(d)
      },
    )
  })

  it('色帶沿窄邊鏡射沒有作用，介面據此停用按鈕', () => {
    expect(canMirror(sel('warpColors', 0, 0, 3, 0), 'horizontal')).toBe(true)
    expect(canMirror(sel('warpColors', 0, 0, 3, 0), 'vertical')).toBe(false)
    expect(canMirror(sel('weftColors', 0, 0, 0, 3), 'vertical')).toBe(true)
  })
})

describe('尺寸與配色', () => {
  it('加大時沿續循環，縮小時從尾端移除，超過上限時拒絕', () => {
    const big = resizeDraft(base, 9, 7)
    expect([...big.threading]).toEqual([0, 1, 2, 3, 2, 1, 0, 1, 2])
    expect([...big.treadling]).toEqual([0, 1, 2, 3, 0, 1, 2])
    expect([...resizeDraft(big, 6, 5).threading]).toEqual([...base.threading])
    expect(() => resizeDraft(base, 2001, 5)).toThrow('2000')
    expect(() => resizeDraft(base, 6, 0)).toThrow('5000')
  })

  it('布面大小不是循環的整數倍時，加大仍接續循環，不會在接縫處斷開', () => {
    const point = SAMPLES.find((s) => s.id === 'point-twill')!.content.draft
    const motif = [...point.threading.slice(0, 14)]
    expect(point.threading.length % 14).not.toBe(0)
    expect([...resizeDraft(point, 80, 56).threading]).toEqual(
      Array.from({ length: 80 }, (_, i) => motif[i % 14]),
    )
    const twill = SAMPLES.find((s) => s.id === 'twill')!.content.draft
    expect(resizeDraft(resizeDraft(twill, 6, 6), 48, 48)).toEqual(twill)
  })

  it('任何至少出現兩次的循環，加大後都與一開始就織這麼大相同，而且不算推測', () => {
    forAll(
      500,
      (r) => {
        const motif = Array.from({ length: r.int(1, 12) }, () => r.int(0, 3))
        const from = r.int(motif.length * 2, motif.length * 5)
        return { motif, from, to: from + r.int(1, 60) }
      },
      ({ motif, from, to }) => {
        const weave = (n: number) =>
          draftOf(
            Array.from({ length: n }, (_, i) => motif[i % motif.length]),
            [[0]],
            [0],
            4,
          )
        const d = weave(from)
        expect([...resizeDraft(d, to, 1).threading]).toEqual([...weave(to).threading])
        expect(guessedFields(d, to, 1)).toEqual([])
      },
    )
  })

  it('循環沒有出現兩次時，指出哪些部分是推測的；沒有加大的方向不列', () => {
    expect(guessedFields(base, 9, 7)).toEqual(['threading', 'treadling'])
    expect(guessedFields(base, 9, 5)).toEqual(['threading'])
    expect(guessedFields(base, 4, 3)).toEqual([])
  })

  it('配色序列重複套用到指定範圍', () => {
    expect([...applyColorSequence(base, 'warp', [2, 2, 0]).warpColors]).toEqual([2, 2, 0, 2, 2, 0])
    expect([...applyColorSequence(base, 'weft', [1], 1, 2).weftColors]).toEqual([0, 1, 1, 0, 0])
    expect(() => applyColorSequence(base, 'warp', [7])).toThrow('不存在')
  })

  it('解析配色序列文字，錯誤時指出是哪一段', () => {
    expect(parseColorSequence('1x4 2×2,3', 3)).toEqual([0, 0, 0, 0, 1, 1, 2])
    expect(() => parseColorSequence('1x4 9x2', 3)).toThrow('第 9 號')
    expect(() => parseColorSequence('藍4', 3)).toThrow('藍4')
    expect(() => parseColorSequence('1x99999999', 3)).toThrow('根數')
    expect(() => parseColorSequence('  ', 3)).toThrow()
  })

  it('沒有實際變動時傳回同一個物件，不會產生空的復原步驟', () => {
    expect(
      setThreads(base, 'threading', [
        [0, 0],
        [99, 3],
      ]),
    ).toBe(base)
    expect(record(startHistory(base), base).past).toHaveLength(0)
  })
})

describe('復原與重做', () => {
  it('至少 100 步，全部復原再全部重做', () => {
    expect(HISTORY_LIMIT).toBeGreaterThanOrEqual(100)
    let h = startHistory(0)
    for (let i = 1; i <= 150; i++) h = record(h, i)
    for (let i = 0; i < 150; i++) h = undo(h)
    expect(h.present).toBe(0)
    expect(undo(h)).toBe(h)
    for (let i = 0; i < 150; i++) h = redo(h)
    expect(h.present).toBe(150)
    expect(redo(h)).toBe(h)
  })

  it('復原後再修改會清除重做；超過上限時丟棄最舊的', () => {
    let h = record(record(startHistory('a'), 'b'), 'c')
    h = record(undo(h), 'd')
    expect(h.future).toEqual([])
    expect(undo(h).present).toBe('b')
    let long = startHistory(0)
    for (let i = 1; i <= HISTORY_LIMIT + 50; i++) long = record(long, i)
    expect(long.past).toHaveLength(HISTORY_LIMIT)
    expect(long.past[0]).toBe(50)
  })
})
