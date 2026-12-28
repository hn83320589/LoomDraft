import type { Draft, Loom, Structure } from './types'
import { STUDIO_LOOM } from './types'

export const wordsFor = (bits: number): number => Math.ceil(bits / 32)

export function getBit(words: Uint32Array, index: number): boolean {
  return ((words[index >>> 5] >>> (index & 31)) & 1) === 1
}

export function setBit(words: Uint32Array, index: number, on: boolean): void {
  if (on) words[index >>> 5] |= 1 << (index & 31)
  else words[index >>> 5] &= ~(1 << (index & 31))
}

export function getTie(d: Structure, treadle: number, shaft: number): boolean {
  return getBit(d.tieup[treadle], shaft)
}

export function withTie(d: Draft, treadle: number, shaft: number, up: boolean): Draft {
  if (getTie(d, treadle, shaft) === up) return d
  const row = d.tieup[treadle].slice()
  setBit(row, shaft, up)
  return { ...d, tieup: d.tieup.map((r, i) => (i === treadle ? row : r)) }
}

export function isWarpUp(d: Structure, warp: number, pick: number): boolean {
  return getTie(d, d.treadling[pick], d.threading[warp])
}

/** 由「每個踏板的綜框清單」建立綁綜；清單內的綜框浮在正面。 */
export function tieupFromLists(lists: readonly (readonly number[])[], shaftCount: number): Uint32Array[] {
  return lists.map((shafts) => {
    const row = new Uint32Array(wordsFor(shaftCount))
    for (const s of shafts) {
      if (s < 0 || s >= shaftCount) throw new RangeError(`綜框編號 ${s} 超出範圍 0–${shaftCount - 1}`)
      setBit(row, s, true)
    }
    return row
  })
}

export function tieupToLists(d: Structure): number[][] {
  return d.tieup.map((row) => {
    const out: number[] = []
    for (let s = 0; s < d.shaftCount; s++) if (getBit(row, s)) out.push(s)
    return out
  })
}

/** 補足到織機的片數與踏板數，讓編輯器有空位可用；已經夠大時原樣傳回。 */
export function padToLoom<T extends Structure>(d: T, loom: Loom = STUDIO_LOOM): T {
  const shaftCount = Math.max(d.shaftCount, loom.shafts)
  const treadles = Math.max(d.tieup.length, loom.treadles)
  if (shaftCount === d.shaftCount && treadles === d.tieup.length) return d
  const words = wordsFor(shaftCount)
  const tieup = Array.from({ length: treadles }, (_, t) => {
    const row = d.tieup[t]
    if (row && row.length === words) return row
    const next = new Uint32Array(words)
    if (row) next.set(row)
    return next
  })
  return { ...d, shaftCount, tieup }
}
