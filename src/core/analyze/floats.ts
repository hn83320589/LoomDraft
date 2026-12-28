import { type Cloth, clothSet, createCloth } from '../draft/cloth'

export const FLOAT_KINDS = ['warp-front', 'warp-back', 'weft-front', 'weft-back'] as const
export type FloatKind = (typeof FLOAT_KINDS)[number]

export interface FloatReport {
  readonly limit: number
  /** 超過上限的總數；可能大於清單筆數。 */
  readonly total: number
  /** 每筆四個數字：種類、紗、起點、長度。 */
  readonly records: Int32Array
  readonly listed: number
  /** 各種浮線的最大長度，順序同 FLOAT_KINDS。 */
  readonly longest: readonly [number, number, number, number]
  /** 超過上限的格子：正面看得到的，與背面看得到的。 */
  readonly frontMask: Cloth
  readonly backMask: Cloth
}

export interface FloatRecord {
  readonly kind: FloatKind
  readonly thread: number
  readonly start: number
  readonly length: number
}

/** 清單上限。標示用的遮罩永遠完整，只有清單會截斷，介面需註明。 */
export const MAX_LISTED = 200_000

export function floatAt(report: FloatReport, index: number): FloatRecord {
  const i = index * 4
  const r = report.records
  return { kind: FLOAT_KINDS[r[i]], thread: r[i + 1], start: r[i + 2], length: r[i + 3] }
}

/** 先列正面、再列背面，逐一跳轉時才不會一直翻面。 */
function frontFirst(buffer: Int32Array, listed: number): Int32Array {
  const out = new Int32Array(listed * 4)
  let at = 0
  for (const kind of [0, 2, 1, 3]) {
    for (let i = 0; i < listed * 4; i += 4) {
      if (buffer[i] !== kind) continue
      out.set(buffer.subarray(i, i + 4), at)
      at += 4
    }
  }
  return out
}

/**
 * 找出超過上限（嚴格大於）的浮線。碰到布邊即結束，不與另一端相接。
 * 以相鄰列互斥或找出變化點，所以時間為 O(經 × 緯 / 32 + 變化點數)。
 */
export function findFloats(cloth: Cloth, limit: number, maxListed = MAX_LISTED): FloatReport {
  const { warps, picks, stride, bits } = cloth
  const longest: [number, number, number, number] = [0, 0, 0, 0]
  const frontMask = createCloth(warps, picks)
  const backMask = createCloth(warps, picks)
  let buffer = new Int32Array(1024)
  let listed = 0
  let total = 0

  const add = (kind: number, thread: number, start: number, length: number) => {
    if (length > longest[kind]) longest[kind] = length
    if (length <= limit) return
    total++
    const mask = kind === 0 || kind === 2 ? frontMask : backMask
    if (kind < 2) for (let p = start; p < start + length; p++) clothSet(mask, thread, p, true)
    else for (let w = start; w < start + length; w++) clothSet(mask, w, thread, true)
    if (listed >= maxListed) return
    if (listed * 4 === buffer.length) {
      const grown = new Int32Array(buffer.length * 2)
      grown.set(buffer)
      buffer = grown
    }
    buffer.set([kind, thread, start, length], listed * 4)
    listed++
  }

  const warpStart = new Int32Array(warps)
  for (let p = 1; p <= picks; p++) {
    for (let k = 0; k < stride; k++) {
      const before = bits[(p - 1) * stride + k]
      let changed = p === picks ? 0xffffffff : before ^ bits[p * stride + k]
      while (changed !== 0) {
        const bit = 31 - Math.clz32(changed & -changed)
        changed &= changed - 1
        const w = k * 32 + bit
        if (w >= warps) break
        add((before >>> bit) & 1 ? 0 : 1, w, warpStart[w], p - warpStart[w])
        warpStart[w] = p
      }
    }
  }

  for (let p = 0; p < picks; p++) {
    let start = 0
    let up = bits[p * stride] & 1
    for (let k = 0; k < stride; k++) {
      const word = bits[p * stride + k]
      // 每一位元與前一根經紗比較；第一根沒有前一根，視為沒有變化。
      const carry = k === 0 ? word & 1 : bits[p * stride + k - 1] >>> 31
      let changed = word ^ ((word << 1) | carry)
      while (changed !== 0) {
        const bit = 31 - Math.clz32(changed & -changed)
        changed &= changed - 1
        const w = k * 32 + bit
        if (w >= warps) break
        add(up ? 3 : 2, p, start, w - start)
        start = w
        up ^= 1
      }
    }
    add(up ? 3 : 2, p, start, warps - start)
  }

  return { limit, total, listed, longest, frontMask, backMask, records: frontFirst(buffer, listed) }
}
