import { type Cloth, clothGet, clothSet, createCloth } from '../draft/cloth'

export interface LiftableSet {
  readonly warps: number[]
  readonly picks: number[]
}

function popcount(v: number): number {
  let x = v - ((v >>> 1) & 0x55555555)
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}

function rank(scores: Int32Array): { order: number[]; prefix: Float64Array } {
  const order = Array.from(scores, (_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b)
  const prefix = new Float64Array(scores.length + 1)
  order.forEach((item, i) => {
    prefix[i + 1] = prefix[i] + scores[item]
  })
  return { order, prefix }
}

/**
 * 找出可以整組掀起的紗；找不到代表布不會散開。
 *
 * 取 a 根經紗、b 根緯紗時，它們「壓在上面」的次數總和最多是 a·緯 + b·經 − a·b，
 * 而且只有在它們對所有組外紗都在上面時才會達到（Clapham, 1980）。
 * 所以每種 (a, b) 只需要檢查分數最高的那幾根。時間 O(經 × 緯)。
 */
export function findLiftable(cloth: Cloth): LiftableSet | null {
  const { warps, picks, stride, bits } = cloth
  const warpScore = new Int32Array(warps)
  const pickScore = new Int32Array(picks)
  for (let p = 0; p < picks; p++) {
    let up = 0
    for (let k = 0; k < stride; k++) {
      let word = bits[p * stride + k]
      up += popcount(word)
      while (word !== 0) {
        warpScore[k * 32 + 31 - Math.clz32(word & -word)]++
        word &= word - 1
      }
    }
    pickScore[p] = warps - up
  }
  const w = rank(warpScore)
  const f = rank(pickScore)
  let best: { a: number; b: number } | null = null
  for (let a = 0; a <= warps; a++) {
    // 只有更小的組合才值得記錄，所以 b 的範圍可以逐漸縮小。
    const limit = best ? best.a + best.b - 1 : warps + picks - 1
    for (let b = a === 0 ? 1 : 0; b <= Math.min(picks, limit - a); b++) {
      if (w.prefix[a] + f.prefix[b] === a * picks + b * warps - a * b) {
        best = { a, b }
        break
      }
    }
  }
  if (!best) return null
  const ascending = (x: number, y: number) => x - y
  return { warps: w.order.slice(0, best.a).sort(ascending), picks: f.order.slice(0, best.b).sort(ascending) }
}

/** 正面看到的紗屬於可掀起的那一組時標示，用來在布面標色。 */
export function liftableMask(cloth: Cloth, set: LiftableSet): Cloth {
  const mask = createCloth(cloth.warps, cloth.picks)
  const inWarps = new Uint8Array(cloth.warps)
  const inPicks = new Uint8Array(cloth.picks)
  for (const w of set.warps) inWarps[w] = 1
  for (const p of set.picks) inPicks[p] = 1
  for (let p = 0; p < cloth.picks; p++) {
    for (let w = 0; w < cloth.warps; w++) {
      if (clothGet(cloth, w, p) ? inWarps[w] : inPicks[p]) clothSet(mask, w, p, true)
    }
  }
  return mask
}
