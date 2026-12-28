import { getTie } from '../draft/draft'
import type { Draft, Loom, PaletteColor } from '../draft/types'
import { STUDIO_LOOM } from '../draft/types'
import { loomFit } from './fit'

/** 給老師看的織布單。所有編號從 1 開始。畫面與列印都只能使用這份資料。 */
export interface WeavingPlan {
  readonly threading: readonly { warp: number; shaft: number; color: PaletteColor }[]
  /** 每個用到的踏板要綁的綜框：踩下後會下沉。 */
  readonly treadles: readonly { treadle: number; tie: readonly number[] }[]
  readonly picks: readonly { pick: number; treadle: number; color: PaletteColor }[]
  readonly usedShafts: readonly number[]
  readonly unusedShafts: readonly number[]
}

export type PlanResult = { ok: true; plan: WeavingPlan } | { ok: false; problems: string[] }

const distinct = (values: Uint16Array): number[] => [...new Set(values)].sort((a, b) => a - b)

export function buildWeavingPlan(d: Draft, loom: Loom = STUDIO_LOOM): PlanResult {
  const fit = loomFit(d, loom)
  const shafts = distinct(d.threading)
  const treadles = distinct(d.treadling)
  const problems: string[] = []
  if (fit.usedShafts > loom.shafts) problems.push(`需要 ${fit.usedShafts} 片綜，織機只有 ${loom.shafts} 片。`)
  else if (shafts.at(-1)! >= loom.shafts)
    problems.push(`用到編號第 ${shafts.at(-1)! + 1} 片綜，請先按「化簡」重新編號。`)
  if (fit.usedTreadles > loom.treadles)
    problems.push(`需要 ${fit.usedTreadles} 個踏板，織機只有 ${loom.treadles} 個。`)
  else if (treadles.at(-1)! >= loom.treadles)
    problems.push(`用到編號第 ${treadles.at(-1)! + 1} 個踏板，請先按「化簡」重新編號。`)
  if (problems.length > 0) return { ok: false, problems }

  return {
    ok: true,
    plan: {
      threading: Array.from(d.threading, (shaft, i) => ({
        warp: i + 1,
        shaft: shaft + 1,
        color: d.palette[d.warpColors[i]],
      })),
      // 這台織機踩下時綁住的綜框會下沉，所以要綁的是「編輯器沒有打勾」的綜框。
      treadles: treadles.map((t) => ({
        treadle: t + 1,
        tie: shafts.filter((s) => !getTie(d, t, s)).map((s) => s + 1),
      })),
      picks: Array.from(d.treadling, (treadle, i) => ({
        pick: i + 1,
        treadle: treadle + 1,
        color: d.palette[d.weftColors[i]],
      })),
      usedShafts: shafts.map((s) => s + 1),
      unusedShafts: Array.from({ length: loom.shafts }, (_, s) => s + 1).filter(
        (s) => !shafts.includes(s - 1),
      ),
    },
  }
}

/** 織布單前若干緯的指紋，用來判斷已經織好的部分是否受設計修改影響。 */
export function planFingerprint(plan: WeavingPlan, picks = plan.picks.length): string {
  let h1 = 0x811c9dc5
  let h2 = 0x1b873593
  const mix = (v: number) => {
    h1 = Math.imul(h1 ^ v, 0x01000193)
    h2 = Math.imul((h2 << 13) | (h2 >>> 19), 5) + (v ^ 0x6b64e654)
    h2 |= 0
  }
  const count = Math.min(picks, plan.picks.length)
  const ties = new Map(plan.treadles.map((t) => [t.treadle, t.tie]))
  for (const t of plan.threading) {
    mix(t.shaft)
    mix(t.color.rgb)
  }
  for (let i = 0; i < count; i++) {
    const p = plan.picks[i]
    mix(p.color.rgb)
    mix(p.treadle)
    for (const s of ties.get(p.treadle)!) mix(s + 100)
    mix(-1)
  }
  return `${count}:${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}
