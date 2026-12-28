import { describe, expect, it } from 'vitest'
import { calcYarn, round2, validateYarn, type YarnParams } from '../../src/core/yarn/yarn'
import { draftOf } from '../support/convert'

const swatch = (warpColors: number[], weftColors: number[]) => ({
  ...draftOf(
    warpColors.map(() => 0),
    [[0]],
    weftColors.map(() => 0),
    1,
  ),
  warpColors: Uint16Array.from(warpColors),
  weftColors: Uint16Array.from(weftColors),
})
const repeat = (n: number, v: number) => new Array<number>(n).fill(v)

describe('用紗計算', () => {
  it('手算案例一：單色圍巾', () => {
    // 200 根 ÷ 10 根/公分 = 20 公分 = 0.2 公尺；1,000 緯 ÷ 8 = 125 公分 = 1.25 公尺
    // 經：200 × (1.25 ÷ 0.9 + 0.5) = 377.7778 公尺；÷ 10 = 37.7778 公克
    // 緯：1000 × 0.2 ÷ 0.95 = 210.5263 公尺；÷ 8 = 26.3158 公克
    const p: YarnParams = {
      endsPerCm: 10,
      picksPerCm: 8,
      warpTakeUp: 10,
      weftTakeUp: 5,
      loomWaste: 0.5,
      warpNm: 10,
      weftNm: 8,
    }
    const r = calcYarn(swatch(repeat(200, 1), repeat(1000, 0)), p)
    expect(r.width).toBeCloseTo(0.2, 10)
    expect(r.length).toBeCloseTo(1.25, 10)
    expect(round2(r.warp[0].meters)).toBe(377.78)
    expect(round2(r.warp[0].grams)).toBe(37.78)
    expect(round2(r.weft[0].meters)).toBe(210.53)
    expect(round2(r.weft[0].grams)).toBe(26.32)
    expect(round2(r.total.meters)).toBe(588.3)
    expect(round2(r.total.grams)).toBe(64.09)
  })

  it('手算案例二：雙色，經緯紗支不同，無縮率', () => {
    // 筘幅 120 ÷ 6 ÷ 100 = 0.2；織長 90 ÷ 5 ÷ 100 = 0.18
    // 每根經紗 0.18 + 1 = 1.18：白 80 根 94.4 公尺 4.72 公克；靛 40 根 47.2 公尺 2.36 公克
    // 每根緯紗 0.2：白 30 根 6 公尺 0.5 公克；茜 60 根 12 公尺 1 公克
    const p: YarnParams = {
      endsPerCm: 6,
      picksPerCm: 5,
      warpTakeUp: 0,
      weftTakeUp: 0,
      loomWaste: 1,
      warpNm: 20,
      weftNm: 12,
    }
    const r = calcYarn(swatch([...repeat(80, 0), ...repeat(40, 1)], [...repeat(30, 0), ...repeat(60, 2)]), p)
    const rounded = (l: { color: number; threads: number; meters: number; grams: number }) => [
      l.color,
      l.threads,
      round2(l.meters),
      round2(l.grams),
    ]
    expect(r.warp.map(rounded)).toEqual([
      [0, 80, 94.4, 4.72],
      [1, 40, 47.2, 2.36],
    ])
    expect(r.weft.map(rounded)).toEqual([
      [0, 30, 6, 0.5],
      [2, 60, 12, 1],
    ])
    expect(round2(r.total.meters)).toBe(159.6)
    expect(round2(r.total.grams)).toBe(8.58)
  })

  it('加總後才四捨五入', () => {
    // 三個顏色的經紗各 0.004 公尺，緯紗 0.03 公尺：先進位再加總是 0.03，正確答案是 0.042 → 0.04
    const p: YarnParams = {
      endsPerCm: 1,
      picksPerCm: 2.5,
      warpTakeUp: 0,
      weftTakeUp: 0,
      loomWaste: 0,
      warpNm: 1,
      weftNm: 1,
    }
    const r = calcYarn(swatch([0, 1, 2], [0]), p)
    const roundedFirst = [...r.warp, ...r.weft].reduce((s, l) => s + round2(l.meters), 0)
    expect(roundedFirst).toBeCloseTo(0.03, 10)
    expect(round2(r.total.meters)).toBe(0.04)
  })

  it('拒絕超出範圍的輸入，並指出是哪一欄', () => {
    const p: YarnParams = {
      endsPerCm: 0,
      picksPerCm: 8,
      warpTakeUp: 51,
      weftTakeUp: 50,
      loomWaste: -1,
      warpNm: Number.NaN,
      weftNm: 8,
    }
    expect(Object.keys(validateYarn(p)).sort()).toEqual(['endsPerCm', 'loomWaste', 'warpNm', 'warpTakeUp'])
    expect(() => calcYarn(swatch([0], [0]), p)).toThrow(/endsPerCm/)
  })

  it('round2 補償二進位誤差', () => {
    expect([round2(1.005), round2(2.675), round2(0.004999), round2(0)]).toEqual([1.01, 2.68, 0, 0])
  })
})
