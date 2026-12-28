import { describe, expect, it } from 'vitest'
import { clothGet, clothSet, computeCloth, createCloth, flipCloth } from '../../src/core/draft/cloth'
import type { Draft } from '../../src/core/draft/types'
import { overlayMask } from '../../src/core/raster/overlay'
import { type ClothMode, rasterize } from '../../src/core/raster/raster'
import { clampView, fitScale, snapScale, stepScale, type View, zoomAt } from '../../src/core/raster/view'
import { draftOf, randomDraft } from '../support/convert'
import { forAll } from '../support/forAll'

const COLORS = { warp: 0x000000, weft: 0xffffff, outside: 0x808080 }
const view = (v: Partial<View> = {}): View => ({ scale: 1, ox: 0, oy: 0, face: 'front', ...v })

function paint(d: Draft, v: View, w: number, h: number, mode: ClothMode = 'structure') {
  const out = new Uint8ClampedArray(w * h * 4)
  rasterize(d, v, mode, w, h, out, COLORS)
  return {
    out,
    at: (x: number, y: number) =>
      (out[(y * w + x) * 4] << 16) | (out[(y * w + x) * 4 + 1] << 8) | out[(y * w + x) * 4 + 2],
  }
}
const luminance = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
const cyc = (n: number, k: number) => Array.from({ length: n }, (_, i) => i % k)

describe('放大顯示', () => {
  it('隨機布面：每個像素都是正確的格，第 1 緯在最下面、第 1 經在最左邊', () => {
    forAll(
      200,
      (r) => ({ d: randomDraft(r, 20, 15), s: r.int(1, 5) }),
      ({ d, s }) => {
        const c = computeCloth(d)
        const img = paint(d, view({ scale: s }), c.warps * s, c.picks * s)
        for (let y = 0; y < c.picks * s; y++)
          for (let x = 0; x < c.warps * s; x++) {
            const up = clothGet(c, Math.floor(x / s), c.picks - 1 - Math.floor(y / s))
            expect(img.at(x, y)).toBe(up ? COLORS.warp : COLORS.weft)
          }
      },
    )
  })

  it('右斜紋在畫面上由左下往右上走', () => {
    const d = draftOf([0, 1, 2, 3], [[0], [1], [2], [3]], [0, 1, 2, 3], 4)
    const img = paint(d, view(), 4, 4)
    for (let i = 0; i < 4; i++) expect(img.at(i, 3 - i)).toBe(COLORS.warp)
  })

  it('背面等於把布左右翻過來', () => {
    forAll(
      100,
      (r) => randomDraft(r, 20, 15),
      (d) => {
        const back = flipCloth(computeCloth(d))
        const img = paint(d, view({ face: 'back' }), back.warps, back.picks)
        for (let p = 0; p < back.picks; p++)
          for (let w = 0; w < back.warps; w++)
            expect(img.at(w, back.picks - 1 - p)).toBe(clothGet(back, w, p) ? COLORS.warp : COLORS.weft)
      },
    )
  })

  it('配色畫法用實際紗色，背面看到的是另一面的紗', () => {
    const d = {
      ...draftOf([0, 1], [[0]], [0], 2),
      warpColors: Uint16Array.of(1, 2),
      weftColors: Uint16Array.of(0),
    }
    const front = paint(d, view(), 2, 1, 'color')
    expect([front.at(0, 0), front.at(1, 0)]).toEqual([0x1f3a6e, 0xffffff])
    const back = paint(d, view({ face: 'back' }), 2, 1, 'color')
    expect([back.at(0, 0), back.at(1, 0)]).toEqual([0xa83232, 0xffffff])
  })
})

/** 去掉邊緣後，每 16 像素平均一次，看最亮與最暗相差多少。 */
function ripple(img: ReturnType<typeof paint>, w: number, h: number, along: 'x' | 'y'): number {
  const n = along === 'x' ? w : h
  const values = Array.from({ length: n }, (_, i) =>
    luminance(along === 'x' ? img.out[((h >> 1) * w + i) * 4] : img.out[(i * w + (w >> 1)) * 4]),
  )
  let low = 1
  let high = 0
  for (let i = 8; i + 24 <= n; i++) {
    const avg = values.slice(i, i + 16).reduce((a, b) => a + b) / 16
    low = Math.min(low, avg)
    high = Math.max(high, avg)
  }
  return high - low
}

describe('縮小顯示', () => {
  it.each([1.1, 1.3, 1.9, 2.05, 2.5, 3.1, 4.03, 7.7])(
    '每像素 %f 格：一黑一白的經紗或緯紗不會出現假條紋',
    (cells) => {
      const stripes = draftOf(cyc(1500, 2), [[0]], cyc(200, 1), 2)
      const w = Math.floor(1500 / cells)
      const a = paint(stripes, view({ scale: 1 / cells }), w, 40)
      expect(ripple(a, w, 40, 'x')).toBeLessThan(0.01)
      const rows = draftOf(cyc(200, 1), [[0], []], cyc(1500, 2), 1)
      const b = paint(rows, view({ scale: 1 / cells }), 40, w)
      expect(ripple(b, 40, w, 'y')).toBeLessThan(0.01)
    },
  )

  it('平紋與斜紋縮小後是均勻的灰，亮度為經緯各半', () => {
    for (const k of [2, 4]) {
      const ties = Array.from({ length: k }, (_, t) => Array.from({ length: k / 2 }, (_, i) => (t + i) % k))
      const img = paint(draftOf(cyc(900, k), ties, cyc(900, k), k), view({ scale: 1 / 3.7 }), 240, 240)
      for (const x of [20, 100, 101, 102, 200])
        expect(luminance(img.out[(120 * 240 + x) * 4])).toBeCloseTo(0.5, 1)
    }
  })

  it('任何一格移動位置，影響的總亮度都相同，沒有漏畫或加重', () => {
    const base = draftOf(new Array(400).fill(0), [[]], new Array(400).fill(0), 2)
    const blank = paint(base, view({ scale: 0.27 }), 108, 108)
    const total = (warp: number, pick: number) => {
      const threading = base.threading.slice()
      const treadling = base.treadling.slice()
      threading[warp] = 1
      treadling[pick] = 1
      const img = paint(
        { ...draftOf([...threading], [[], [1]], [...treadling], 2) },
        view({ scale: 0.27 }),
        108,
        108,
      )
      let sum = 0
      for (let i = 0; i < img.out.length; i += 4) sum += luminance(blank.out[i]) - luminance(img.out[i])
      return sum
    }
    for (const at of [
      [100, 100],
      [101, 100],
      [202, 203],
      [303, 117],
    ])
      expect(Math.abs(total(at[0], at[1]) - 0.27 ** 2)).toBeLessThan(0.02)
  })

  it('不同縮放的平均亮度一致，不會忽明忽暗', () => {
    const d = draftOf(cyc(600, 8), [[0], [1], [2]], cyc(600, 3), 8)
    for (const s of [0.9, 0.5, 0.31, 0.2]) {
      const n = Math.floor(600 * s) - 20
      const img = paint(d, view({ scale: s, ox: 5 / s, oy: 5 / s }), n, n)
      let sum = 0
      for (let i = 0; i < img.out.length; i += 4) sum += luminance(img.out[i])
      expect(sum / (n * n)).toBeCloseTo(7 / 8, 2)
    }
  })

  it.each([
    [1, 1],
    [1, 3000],
    [2000, 1],
  ])('%i 經 × %i 緯也能縮小', (w, p) => {
    const img = paint(draftOf(cyc(w, 1), [[0]], cyc(p, 1), 1), view({ scale: 0.05 }), 120, 160)
    expect(img.out.every((_, i) => i % 4 !== 3 || img.out[i] === 255)).toBe(true)
  })
})

describe('標示', () => {
  it.each([4, 1, 0.5, 0.13, 0.05])('縮放 %f 時，單獨一格的標示仍然看得到', (scale) => {
    for (const face of ['front', 'back'] as const) {
      const mask = createCloth(1000, 900)
      clothSet(mask, 733, 12, true)
      const w = Math.ceil(1000 * scale)
      const h = Math.ceil(900 * scale)
      const out = new Uint8ClampedArray(w * h * 4)
      overlayMask(mask, view({ scale, face }), w, h, { rgb: 0xff0000, alpha: 1 }, out)
      const hits: [number, number][] = []
      for (let i = 0; i < w * h; i++) if (out[i * 4] === 255) hits.push([i % w, Math.floor(i / w)])
      expect(hits.length).toBeGreaterThan(0)
      const column = face === 'front' ? 733 : 1000 - 1 - 733
      for (const [x, y] of hits) {
        expect(Math.abs(x / scale - column)).toBeLessThanOrEqual(1 / scale + 1)
        expect(Math.abs(y / scale - (899 - 12))).toBeLessThanOrEqual(1 / scale + 1)
      }
    }
  })
})

describe('視窗', () => {
  it('放大時每格一定是整數像素', () => {
    expect([snapScale(1.4), snapScale(7.6), snapScale(0.43), snapScale(500)]).toEqual([1, 8, 0.43, 96])
  })

  it('一路縮小再放大都能走到兩端', () => {
    const fit = fitScale(1000, 3000, 900, 700)
    let s = 96
    for (let i = 0; i < 100; i++) s = stepScale(s, -1, fit)
    expect(s).toBeCloseTo(fit, 10)
    for (let i = 0; i < 100; i++) s = stepScale(s, 1, fit)
    expect(s).toBe(96)
  })

  it('縮放時游標底下的格子不動，且視窗不會離開布面', () => {
    const v = view({ scale: 4, ox: 100, oy: 50 })
    const z = zoomAt(v, 12, 80, 40)
    expect(z.ox + 80 / 12).toBeCloseTo(120, 10)
    expect(z.oy + 40 / 12).toBeCloseTo(60, 10)
    const c = clampView(view({ scale: 2, ox: -50, oy: 9999 }), 1000, 3000, 400, 300)
    expect([c.ox, c.oy]).toEqual([0, 2850])
    expect(clampView(view({ scale: 10 }), 20, 10, 400, 300)).toMatchObject({ ox: -20, oy: 0 })
  })
})
