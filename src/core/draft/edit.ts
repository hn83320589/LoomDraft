import { deriveFromCloth } from '../derive/derive'
import type { Cloth } from './cloth'
import { padToLoom } from './draft'
import { type Draft, MAX_PICKS, MAX_WARPS } from './types'

/** 以新布面取代結構，紗色不變；編號盡量沿用。 */
export function withCloth(d: Draft, cloth: Cloth): Draft {
  return { ...d, ...padToLoom(deriveFromCloth(cloth, d)) }
}

/** 最短循環的長度：每一項都與往前這麼多項的那一項相同。完全沒有重複時就是總長度。 */
function shortestCycle(values: Uint16Array): number {
  // KMP 失敗函數：border[i] 是前 i + 1 項中，開頭與結尾相同的最長一段（不含整段本身）。
  const border = new Uint16Array(values.length)
  for (let i = 1, k = 0; i < values.length; i++) {
    while (k > 0 && values[i] !== values[k]) k = border[k - 1]
    if (values[i] === values[k]) k++
    border[i] = k
  }
  return values.length - border[values.length - 1]
}

function extend(values: Uint16Array, length: number): Uint16Array {
  const cycle = shortestCycle(values)
  return Uint16Array.from({ length }, (_, i) => values[i < values.length ? i : i % cycle])
}

/** 加大時，哪些部分的循環沒有完整出現兩次，延伸出來的內容只能算推測。 */
export function guessedFields(d: Draft, warps: number, picks: number): ThreadArray[] {
  const guessed = (field: ThreadArray, length: number) =>
    length > d[field].length && shortestCycle(d[field]) * 2 > d[field].length
  return [
    ...(['threading', 'warpColors'] as const).filter((f) => guessed(f, warps)),
    ...(['treadling', 'weftColors'] as const).filter((f) => guessed(f, picks)),
  ]
}

/** 改變布面大小；變大時從最短的循環接續下去，變小時從尾端移除。 */
export function resizeDraft(d: Draft, warps: number, picks: number): Draft {
  if (!Number.isInteger(warps) || warps < 1 || warps > MAX_WARPS)
    throw new RangeError(`經紗必須是 1 到 ${MAX_WARPS} 根`)
  if (!Number.isInteger(picks) || picks < 1 || picks > MAX_PICKS)
    throw new RangeError(`緯紗必須是 1 到 ${MAX_PICKS} 根`)
  if (warps === d.threading.length && picks === d.treadling.length) return d
  return {
    ...d,
    threading: extend(d.threading, warps),
    warpColors: extend(d.warpColors, warps),
    treadling: extend(d.treadling, picks),
    weftColors: extend(d.weftColors, picks),
  }
}

export type ThreadArray = 'threading' | 'treadling' | 'warpColors' | 'weftColors'

/** 修改多根紗的數值；沒有實際變動時傳回原物件，才不會產生空的復原步驟。 */
export function setThreads(
  d: Draft,
  field: ThreadArray,
  entries: Iterable<readonly [number, number]>,
): Draft {
  let next: Uint16Array | null = null
  for (const [i, value] of entries) {
    if (i < 0 || i >= d[field].length || (next ?? d[field])[i] === value) continue
    next ??= d[field].slice()
    next[i] = value
  }
  if (!next) return d
  const out: Draft = { ...d, [field]: next }
  const shafts = field === 'threading' ? Math.max(...next) + 1 : 0
  const treadles = field === 'treadling' ? Math.max(...next) + 1 : 0
  return shafts > d.shaftCount || treadles > d.tieup.length ? padToLoom(out, { shafts, treadles }) : out
}

/** 在指定範圍重複套用配色序列。 */
export function applyColorSequence(
  d: Draft,
  axis: 'warp' | 'weft',
  sequence: readonly number[],
  from = 0,
  to = (axis === 'warp' ? d.warpColors : d.weftColors).length - 1,
): Draft {
  if (sequence.length === 0) throw new RangeError('配色序列不可為空')
  if (sequence.some((c) => !Number.isInteger(c) || c < 0 || c >= d.palette.length))
    throw new RangeError('配色序列含有不存在的顏色')
  const entries = Array.from(
    { length: Math.max(0, to - from + 1) },
    (_, i) => [from + i, sequence[i % sequence.length]] as const,
  )
  return setThreads(d, axis === 'warp' ? 'warpColors' : 'weftColors', entries)
}

/**
 * 解析配色序列，例如「1x4 2x4」代表 1 號色四根、2 號色四根。
 * 編號從 1 開始，傳回值從 0 開始。
 */
export function parseColorSequence(text: string, colors: number): number[] {
  const out: number[] = []
  for (const part of text.trim().split(/[\s,，、]+/)) {
    const m = /^(\d+)(?:[x×*](\d+))?$/i.exec(part)
    if (!m) throw new RangeError(`看不懂「${part}」，請寫成像「1x4 2x4」`)
    const color = Number(m[1])
    const count = m[2] === undefined ? 1 : Number(m[2])
    if (color < 1 || color > colors) throw new RangeError(`沒有第 ${color} 號顏色`)
    if (count < 1 || out.length + count > MAX_PICKS) throw new RangeError(`「${part}」的根數不正確`)
    for (let i = 0; i < count; i++) out.push(color - 1)
  }
  return out
}
