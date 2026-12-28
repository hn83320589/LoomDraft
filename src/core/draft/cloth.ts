import { getBit, setBit, wordsFor } from './draft'
import type { Structure } from './types'

/** 布面的正面。每一緯一列位元，1 代表看到經紗。 */
export interface Cloth {
  readonly warps: number
  readonly picks: number
  /** 每一緯佔幾個 32 位元字。 */
  readonly stride: number
  readonly bits: Uint32Array
}

export function createCloth(warps: number, picks: number): Cloth {
  const stride = wordsFor(warps)
  return { warps, picks, stride, bits: new Uint32Array(stride * picks) }
}

export function clothGet(c: Cloth, warp: number, pick: number): boolean {
  return ((c.bits[pick * c.stride + (warp >>> 5)] >>> (warp & 31)) & 1) === 1
}

export function clothSet(c: Cloth, warp: number, pick: number, up: boolean): void {
  const i = pick * c.stride + (warp >>> 5)
  if (up) c.bits[i] |= 1 << (warp & 31)
  else c.bits[i] &= ~(1 << (warp & 31))
}

export function cloneCloth(c: Cloth): Cloth {
  return { ...c, bits: c.bits.slice() }
}

/** 同一踏板的橫列完全相同，所以每個踏板只算一次再複製。O(踏板 × 經 + 經 × 緯 / 32)。 */
export function computeCloth(d: Structure): Cloth {
  const cloth = createCloth(d.threading.length, d.treadling.length)
  const rows = new Map<number, Uint32Array>()
  for (let pick = 0; pick < cloth.picks; pick++) {
    const treadle = d.treadling[pick]
    let row = rows.get(treadle)
    if (!row) {
      row = new Uint32Array(cloth.stride)
      const tie = d.tieup[treadle]
      for (let w = 0; w < cloth.warps; w++) if (getBit(tie, d.threading[w])) setBit(row, w, true)
      rows.set(treadle, row)
    }
    cloth.bits.set(row, pick * cloth.stride)
  }
  return cloth
}

/** 把布左右翻過來：經紗順序相反，而且原本看到經紗的地方變成看到緯紗。 */
export function flipCloth(c: Cloth): Cloth {
  const out = createCloth(c.warps, c.picks)
  for (let p = 0; p < c.picks; p++) {
    for (let w = 0; w < c.warps; w++) {
      if (!clothGet(c, c.warps - 1 - w, p)) clothSet(out, w, p, true)
    }
  }
  return out
}
