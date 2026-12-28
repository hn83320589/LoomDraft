import { type Cloth, clothGet, clothSet, createCloth } from '../../src/core/draft/cloth'
import { getTie, tieupFromLists } from '../../src/core/draft/draft'
import type { Draft, Structure } from '../../src/core/draft/types'
import type { Grid, PlainDraft } from '../reference/reference'
import type { Rng } from './random'

export function toPlain(d: Structure): PlainDraft {
  return {
    threading: [...d.threading],
    treadling: [...d.treadling],
    ties: d.tieup.map((_, t) => Array.from({ length: d.shaftCount }, (_, s) => getTie(d, t, s))),
  }
}

export function toGrid(c: Cloth): Grid {
  return Array.from({ length: c.picks }, (_, p) =>
    Array.from({ length: c.warps }, (_, w) => clothGet(c, w, p)),
  )
}

export function fromGrid(g: Grid): Cloth {
  const c = createCloth(g[0].length, g.length)
  g.forEach((row, p) => {
    row.forEach((up, w) => {
      clothSet(c, w, p, up)
    })
  })
  return c
}

/** 圖案由下往上畫：最後一行是第 1 緯，與畫面一致。X 代表經紗。 */
export function picture(...rows: string[]): Cloth {
  return fromGrid(rows.toReversed().map((r) => [...r].map((ch) => ch === 'X')))
}

export const PALETTE = [
  { name: '白', rgb: 0xffffff },
  { name: '靛', rgb: 0x1f3a6e },
  { name: '茜', rgb: 0xa83232 },
]

export function draftOf(
  threading: number[],
  ties: number[][],
  treadling: number[],
  shaftCount: number,
): Draft {
  return {
    threading: Uint16Array.from(threading),
    treadling: Uint16Array.from(treadling),
    tieup: tieupFromLists(ties, shaftCount),
    shaftCount,
    warpColors: new Uint16Array(threading.length).fill(1),
    weftColors: new Uint16Array(treadling.length),
    palette: PALETTE,
  }
}

export function randomDraft(rng: Rng, maxWarps = 70, maxPicks = 40, maxShafts = 8, maxTreadles = 10): Draft {
  const warps = rng.int(1, maxWarps)
  const picks = rng.int(1, maxPicks)
  const shafts = rng.int(1, maxShafts)
  const treadles = rng.int(1, maxTreadles)
  const d = draftOf(
    Array.from({ length: warps }, () => rng.int(0, shafts - 1)),
    Array.from({ length: treadles }, () =>
      Array.from({ length: shafts }, (_, s) => s).filter(() => rng.bool()),
    ),
    Array.from({ length: picks }, () => rng.int(0, treadles - 1)),
    shafts,
  )
  return {
    ...d,
    warpColors: d.warpColors.map(() => rng.int(0, 2)),
    weftColors: d.weftColors.map(() => rng.int(0, 2)),
  }
}

/** 隨機布面：一半完全隨機，一半由少量直行組成，才會有重複可合併。 */
export function randomCloth(rng: Rng, maxWarps = 24, maxPicks = 24): Grid {
  const warps = rng.int(1, maxWarps)
  const picks = rng.int(1, maxPicks)
  if (rng.bool()) {
    const p = rng.next()
    return Array.from({ length: picks }, () => Array.from({ length: warps }, () => rng.bool(p)))
  }
  const base = Array.from({ length: rng.int(1, 6) }, () =>
    Array.from({ length: rng.int(1, 6) }, () => rng.bool()),
  )
  const width = Math.min(...base.map((r) => r.length))
  const cols = Array.from({ length: warps }, () => rng.int(0, width - 1))
  return Array.from({ length: picks }, () => {
    const row = rng.pick(base)
    return cols.map((c) => row[c])
  })
}
