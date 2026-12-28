/**
 * 獨立的參考實作：只用最直接的迴圈與布林陣列，刻意不引用 src 的任何程式碼。
 * 布面以 grid[緯][經] 表示，true 代表正面看到經紗。
 */
export type Grid = boolean[][]

export interface PlainDraft {
  threading: number[]
  treadling: number[]
  /** ties[踏板][綜框] */
  ties: boolean[][]
}

export function refCloth(d: PlainDraft): Grid {
  const grid: Grid = []
  for (const treadle of d.treadling) {
    const row: boolean[] = []
    for (const shaft of d.threading) row.push(d.ties[treadle][shaft])
    grid.push(row)
  }
  return grid
}

function countDistinct(items: string[]): number {
  let n = 0
  for (let i = 0; i < items.length; i++) {
    let seen = false
    for (let j = 0; j < i; j++) if (items[j] === items[i]) seen = true
    if (!seen) n++
  }
  return n
}

export function refMinShafts(g: Grid): number {
  const columns: string[] = []
  for (let w = 0; w < g[0].length; w++) {
    let s = ''
    for (let p = 0; p < g.length; p++) s += g[p][w] ? '1' : '0'
    columns.push(s)
  }
  return countDistinct(columns)
}

export function refMinTreadles(g: Grid): number {
  return countDistinct(g.map((row) => row.map((v) => (v ? '1' : '0')).join('')))
}

export interface RefFloat {
  kind: 'warp-front' | 'warp-back' | 'weft-front' | 'weft-back'
  thread: number
  start: number
  length: number
}

/** 所有最長連續段，不論長短；從每一格出發往兩側看。 */
export function refRuns(g: Grid): RefFloat[] {
  const out: RefFloat[] = []
  const picks = g.length
  const warps = g[0].length
  for (let w = 0; w < warps; w++) {
    for (let p = 0; p < picks; p++) {
      if (p > 0 && g[p - 1][w] === g[p][w]) continue
      let len = 1
      while (p + len < picks && g[p + len][w] === g[p][w]) len++
      out.push({ kind: g[p][w] ? 'warp-front' : 'warp-back', thread: w, start: p, length: len })
    }
  }
  for (let p = 0; p < picks; p++) {
    for (let w = 0; w < warps; w++) {
      if (w > 0 && g[p][w - 1] === g[p][w]) continue
      let len = 1
      while (w + len < warps && g[p][w + len] === g[p][w]) len++
      out.push({ kind: g[p][w] ? 'weft-back' : 'weft-front', thread: p, start: w, length: len })
    }
  }
  return out
}

/** 依定義檢查：組內每根紗在與組外紗的交叉點上都在上面。 */
export function refIsLiftable(g: Grid, warps: number[], picks: number[]): boolean {
  for (let p = 0; p < g.length; p++) {
    for (let w = 0; w < g[0].length; w++) {
      const warpIn = warps.includes(w)
      const pickIn = picks.includes(p)
      if (warpIn && !pickIn && !g[p][w]) return false
      if (pickIn && !warpIn && g[p][w]) return false
    }
  }
  return true
}

/** 窮舉所有紗的組合，找出是否有一組可以掀起。 */
export function refFallsApart(g: Grid): boolean {
  const picks = g.length
  const warps = g[0].length
  const above: number[] = new Array(warps + picks).fill(0)
  for (let p = 0; p < picks; p++) {
    for (let w = 0; w < warps; w++) {
      if (g[p][w]) above[warps + p] |= 1 << w
      else above[w] |= 1 << (warps + p)
    }
  }
  const all = (1 << (warps + picks)) - 1
  for (let set = 1; set < all; set++) {
    let covering = 0
    for (let i = 0; i < warps + picks; i++) if ((set >> i) & 1) covering |= above[i]
    if ((covering & ~set) === 0) return true
  }
  return false
}

/** 老師手上的織布單，只有紙上看得到的內容（編號從 1 開始）。 */
export interface PaperSheet {
  /** 第 i 根經紗穿的綜框。 */
  threading: number[]
  /** 踏板編號 → 要綁的綜框。 */
  tie: Map<number, number[]>
  /** 每一緯踩的踏板。 */
  steps: number[]
}

/** 模擬工作室的織機：踩下踏板，綁住的綜框下沉，沒綁的留在上面；緯紗從開口通過。 */
export function weaveOnSinkingLoom(sheet: PaperSheet): Grid {
  const cloth: Grid = []
  for (const step of sheet.steps) {
    const tied = sheet.tie.get(step)
    if (!tied) throw new Error(`織布單沒有寫踏板 ${step} 要綁什麼`)
    const height = new Map<number, 'up' | 'down'>()
    for (let shaft = 1; shaft <= 8; shaft++) height.set(shaft, 'up')
    for (const shaft of tied) {
      if (!height.has(shaft)) throw new Error(`織機沒有第 ${shaft} 片綜`)
      height.set(shaft, 'down')
    }
    cloth.push(
      sheet.threading.map((shaft) => {
        const h = height.get(shaft)
        if (!h) throw new Error(`織機沒有第 ${shaft} 片綜`)
        return h === 'up'
      }),
    )
  }
  return cloth
}
