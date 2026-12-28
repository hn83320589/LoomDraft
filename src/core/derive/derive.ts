import type { Cloth } from '../draft/cloth'
import { computeCloth } from '../draft/cloth'
import { getBit, setBit, wordsFor } from '../draft/draft'
import type { Structure } from '../draft/types'

interface Groups {
  /** 每個項目屬於哪一組，依首次出現的順序編號。 */
  readonly groupOf: Uint32Array
  /** 每組第一個項目的索引。 */
  readonly first: number[]
}

/** 把內容完全相同的列分成一組。雜湊只用來縮小範圍，最後一定逐字比對。 */
function groupRows(bits: Uint32Array, stride: number, count: number): Groups {
  const groupOf = new Uint32Array(count)
  const first: number[] = []
  const buckets = new Map<number, number[]>()
  for (let i = 0; i < count; i++) {
    const base = i * stride
    let h = 0x811c9dc5
    for (let k = 0; k < stride; k++) {
      h = Math.imul(h ^ bits[base + k], 0x01000193)
      h ^= h >>> 15
    }
    let bucket = buckets.get(h)
    if (!bucket) {
      bucket = []
      buckets.set(h, bucket)
    }
    let group = -1
    for (const candidate of bucket) {
      const other = first[candidate] * stride
      let same = true
      for (let k = 0; k < stride && same; k++) same = bits[base + k] === bits[other + k]
      if (same) {
        group = candidate
        break
      }
    }
    if (group < 0) {
      group = first.length
      first.push(i)
      bucket.push(group)
    }
    groupOf[i] = group
  }
  return { groupOf, first }
}

function groupCloth(cloth: Cloth): { rows: Groups; columns: Groups } {
  const rows = groupRows(cloth.bits, cloth.stride, cloth.picks)
  // 直行是否相同，只需要看不同的橫列；先轉置成「每根經紗一列」。
  const stride = wordsFor(rows.first.length)
  const turned = new Uint32Array(cloth.warps * stride)
  rows.first.forEach((pick, r) => {
    const base = pick * cloth.stride
    const word = r >>> 5
    const mask = 1 << (r & 31)
    for (let w = 0; w < cloth.warps; w++) {
      if ((cloth.bits[base + (w >>> 5)] >>> (w & 31)) & 1) turned[w * stride + word] |= mask
    }
  })
  return { rows, columns: groupRows(turned, stride, cloth.warps) }
}

/** 盡量沿用原本的編號；新編號一定落在 0..組數-1，所以不會增加片數。 */
function keepNumbers(groups: Groups, previous: Uint16Array | undefined): Uint16Array {
  const total = groups.first.length
  const number = new Int32Array(total).fill(-1)
  const taken = new Uint8Array(total)
  if (previous && previous.length === groups.groupOf.length) {
    groups.first.forEach((item, g) => {
      const wanted = previous[item]
      if (wanted < total && !taken[wanted]) {
        number[g] = wanted
        taken[wanted] = 1
      }
    })
  }
  let free = 0
  for (let g = 0; g < total; g++) {
    if (number[g] >= 0) continue
    while (taken[free]) free++
    number[g] = free
    taken[free] = 1
  }
  return Uint16Array.from(groups.groupOf, (g) => number[g])
}

/**
 * 由布面反推。相同的直行共用一片綜，相同的橫列共用一個踏板；
 * 同一片綜上的經紗直行必然相同，所以片數不可能更少。O(經 × 緯 / 32 + 經 × 不同橫列數)。
 */
export function deriveFromCloth(cloth: Cloth, hint?: Pick<Structure, 'threading' | 'treadling'>): Structure {
  const { rows, columns } = groupCloth(cloth)
  const threading = keepNumbers(columns, hint?.threading)
  const treadling = keepNumbers(rows, hint?.treadling)
  const shaftCount = columns.first.length
  const tieup = rows.first.map(() => new Uint32Array(wordsFor(shaftCount)))
  for (const pick of rows.first) {
    const row = cloth.bits.subarray(pick * cloth.stride, (pick + 1) * cloth.stride)
    const tie = tieup[treadling[pick]]
    for (const warp of columns.first) if (getBit(row, warp)) setBit(tie, threading[warp], true)
  }
  return { threading, treadling, tieup, shaftCount }
}

export function minimumFor(cloth: Cloth): { shafts: number; treadles: number } {
  const { rows, columns } = groupCloth(cloth)
  return { shafts: columns.first.length, treadles: rows.first.length }
}

/** 合併重複、移除沒用到的綜框與踏板；布面不變。 */
export function simplify<T extends Structure>(d: T): T {
  return { ...d, ...deriveFromCloth(computeCloth(d), d) }
}
