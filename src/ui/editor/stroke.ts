import { type Cloth, cloneCloth, clothGet, clothSet, computeCloth } from '../../core/draft/cloth'
import { getTie, setBit } from '../../core/draft/draft'
import { setThreads, withCloth } from '../../core/draft/edit'
import type { Region } from '../../core/draft/select'
import type { Draft } from '../../core/draft/types'

interface Point {
  readonly x: number
  readonly y: number
}

/** 一次拖曳。所有經過的格子累積在這裡，放開後整筆成為一個復原步驟。 */
export class Stroke {
  private readonly cloth: Cloth | null
  private readonly on: boolean
  private readonly threads = new Map<number, number>()
  private tieup: Uint32Array[] | null = null
  result: Draft

  constructor(
    private readonly base: Draft,
    readonly region: Region,
    start: Point,
    private readonly color: number,
  ) {
    this.result = base
    this.cloth = region === 'cloth' ? cloneCloth(computeCloth(base)) : null
    // 第一格決定這次是填滿還是清除，之後經過的格子都套用相同動作。
    this.on = this.cloth
      ? !clothGet(this.cloth, start.x, start.y)
      : region === 'tieup'
        ? !getTie(base, start.x, start.y)
        : true
    this.add([start])
  }

  add(cells: readonly Point[]): void {
    const { base, region, cloth, on, threads } = this
    switch (region) {
      case 'cloth':
        for (const c of cells) if (this.inside(c)) clothSet(cloth!, c.x, c.y, on)
        this.result = withCloth(base, cloth!)
        return
      case 'tieup':
        this.tieup ??= base.tieup.map((r) => r.slice())
        for (const c of cells) if (this.inside(c)) setBit(this.tieup[c.x], c.y, on)
        this.result = { ...base, tieup: this.tieup.map((r) => r.slice()) }
        return
      case 'threading':
        for (const c of cells) if (c.y >= 0 && c.y < base.shaftCount) threads.set(c.x, c.y)
        break
      case 'treadling':
        for (const c of cells) if (c.x >= 0 && c.x < base.tieup.length) threads.set(c.y, c.x)
        break
      case 'warpColors':
        for (const c of cells) threads.set(c.x, this.color)
        break
      case 'weftColors':
        for (const c of cells) threads.set(c.y, this.color)
    }
    this.result = setThreads(base, region, threads)
  }

  private inside({ x, y }: Point): boolean {
    const { base } = this
    return this.region === 'cloth'
      ? x >= 0 && x < base.threading.length && y >= 0 && y < base.treadling.length
      : x >= 0 && x < base.tieup.length && y >= 0 && y < base.shaftCount
  }
}
