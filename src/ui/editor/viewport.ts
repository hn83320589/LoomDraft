import type { FloatRecord } from '../../core/analyze/floats'
import {
  clampView,
  columnToWarp,
  fitScale,
  rowToPick,
  snapScale,
  stepScale,
  type View,
  zoomAt,
} from '../../core/raster/view'
import type { EditorSession } from '../../state/session'
import { draftOf } from '../../state/session'
import { Store } from '../../state/store'

interface ViewportState {
  readonly view: View
  /** 布面區域的大小，單位為裝置像素。 */
  readonly width: number
  readonly height: number
  readonly dpr: number
}

/** 布面的捲動與縮放。與編輯狀態分開，平移時不會重新渲染 React 元件。 */
export class Viewport {
  readonly store = new Store<ViewportState>({
    view: { scale: 1, ox: 0, oy: 0, face: 'front' },
    width: 0,
    height: 0,
    dpr: 1,
  })

  constructor(private readonly session: EditorSession) {}

  private get size() {
    const d = draftOf(this.session.state)
    return { warps: d.threading.length, picks: d.treadling.length }
  }

  get current(): ViewportState {
    return this.store.get()
  }

  resize(width: number, height: number, dpr: number): void {
    const s = this.current
    if (s.width === width && s.height === height && s.dpr === dpr) return
    const first = s.width === 0
    this.store.set({ width, height, dpr })
    if (first) {
      // 一開始看左下角：第 1 經與第 1 緯。
      const { warps, picks } = this.size
      const cozy = snapScale(16 * dpr)
      const fit = fitScale(warps, picks, width, height)
      this.apply({ ...s.view, scale: Math.min(cozy, Math.max(fit, snapScale(6 * dpr))), ox: 0, oy: picks })
      return
    }
    // 織布由下往上，所以高度改變時底部不動；例如工具列出現時，第 1 緯仍看得到。
    const scale = snapScale((s.view.scale * dpr) / s.dpr)
    const bottom = s.view.oy + s.height / s.view.scale
    this.apply({ ...s.view, scale, oy: bottom - height / scale })
  }

  /** 設計尺寸或正反面改變後，重新限制在布面內。 */
  sync(): void {
    const { face } = this.session.state
    const { view } = this.current
    const { warps } = this.size
    // 翻面時讓同一群經紗留在視窗內。
    const ox = face === view.face ? view.ox : warps - view.ox - this.current.width / view.scale
    this.apply({ ...view, face, ox })
  }

  pan(dx: number, dy: number): void {
    const { view, dpr } = this.current
    this.apply({ ...view, ox: view.ox + (dx * dpr) / view.scale, oy: view.oy + (dy * dpr) / view.scale })
  }

  /** x、y 為布面區域內的 CSS 像素。 */
  zoomTo(scale: number, x: number, y: number): void {
    const { view, dpr } = this.current
    const min = Math.min(1, this.fit())
    this.apply(zoomAt(view, snapScale(Math.max(min, scale)), x * dpr, y * dpr))
  }

  step(direction: 1 | -1): void {
    const { view, width, height, dpr } = this.current
    this.zoomTo(stepScale(view.scale, direction, this.fit()), width / dpr / 2, height / dpr / 2)
  }

  fitAll(): void {
    this.apply({ ...this.current.view, scale: this.fit(), ox: 0, oy: 0 })
  }

  /** 把某一格移到視窗內；已經看得到，或傳入 null 的方向，就不動。 */
  reveal(warp: number | null, pick: number | null, center = false): void {
    const { view, width, height } = this.current
    const { warps, picks } = this.size
    const u = warp === null ? null : columnToWarp(warp, warps, view.face)
    const v = pick === null ? null : rowToPick(pick, picks)
    const w = width / view.scale
    const h = height / view.scale
    const place = (at: number | null, origin: number, span: number) =>
      at === null
        ? origin
        : center
          ? at + 0.5 - span / 2
          : at < origin
            ? at
            : at + 1 > origin + span
              ? at + 1 - span
              : origin
    this.apply({ ...view, ox: place(u, view.ox, w), oy: place(v, view.oy, h) })
  }

  showFloat(f: FloatRecord): void {
    const face = f.kind.endsWith('front') ? 'front' : 'back'
    this.session.store.set({ focus: f, face, showFloats: true, selection: null })
    this.sync()
    const { view, width, height, dpr } = this.current
    if (view.scale < 6 * dpr) this.apply(zoomAt(view, snapScale(10 * dpr), width / 2, height / 2))
    const middle = f.start + Math.floor(f.length / 2)
    if (f.kind.startsWith('warp')) this.reveal(f.thread, middle, true)
    else this.reveal(middle, f.thread, true)
  }

  private fit(): number {
    const { warps, picks } = this.size
    const { width, height } = this.current
    return fitScale(warps, picks, width, height)
  }

  private apply(view: View): void {
    const { warps, picks } = this.size
    const { width, height } = this.current
    if (width === 0) return
    this.store.set({ view: clampView(view, warps, picks, width, height) })
  }
}
