import type { Loom, Structure } from '../draft/types'
import { STUDIO_LOOM } from '../draft/types'

export interface LoomFit {
  readonly usedShafts: number
  readonly usedTreadles: number
  /** 造成超限的經紗與緯紗。 */
  readonly excessWarps: number[]
  readonly excessPicks: number[]
  readonly ok: boolean
  /** 數量放得下，但編號超過織機，要重新編號才能織。 */
  readonly renumber: boolean
}

/** 保留使用根數最多的幾組，其餘標為超限，讓需要修改的紗最少。 */
function excess(assign: Uint16Array, capacity: number): { used: number; items: number[] } {
  const counts = new Map<number, number>()
  for (const v of assign) counts.set(v, (counts.get(v) ?? 0) + 1)
  // Map 依首次出現排序，而且 sort 是穩定的，所以根數相同時先出現的優先保留。
  const kept = new Set(
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, capacity)
      .map(([v]) => v),
  )
  const items: number[] = []
  if (counts.size > capacity) {
    assign.forEach((v, i) => {
      if (!kept.has(v)) items.push(i)
    })
  }
  return { used: counts.size, items }
}

export function loomFit(d: Structure, loom: Loom = STUDIO_LOOM): LoomFit {
  const warps = excess(d.threading, loom.shafts)
  const picks = excess(d.treadling, loom.treadles)
  return {
    usedShafts: warps.used,
    usedTreadles: picks.used,
    excessWarps: warps.items,
    excessPicks: picks.items,
    ok: warps.used <= loom.shafts && picks.used <= loom.treadles,
    renumber:
      (warps.used <= loom.shafts && d.threading.some((s) => s >= loom.shafts)) ||
      (picks.used <= loom.treadles && d.treadling.some((t) => t >= loom.treadles)),
  }
}
