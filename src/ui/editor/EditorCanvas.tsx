import { useEffect, useMemo, useRef } from 'react'
import { makeSelection, type Region, regionSize } from '../../core/draft/select'
import type { LoomFit } from '../../core/loom/fit'
import { type Cell, draftOf, type EditorSession } from '../../state/session'
import { ClothPainter, drawEditor } from './draw'
import { cellAt, computeLayout, type Layout, lineCells, MAX_SHOWN, regionAt } from './layout'
import { Stroke } from './stroke'
import type { Viewport } from './viewport'

const REGION_NAMES: Record<Region, string> = {
  cloth: '布面',
  threading: '穿綜',
  treadling: '踏序',
  tieup: '綁綜',
  warpColors: '經紗顏色',
  weftColors: '緯紗顏色',
}
const REGION_ORDER: Region[] = ['cloth', 'threading', 'tieup', 'treadling', 'warpColors', 'weftColors']

export function describeCell(c: Cell): string {
  const [x, y] = [c.x + 1, c.y + 1]
  const where = {
    cloth: `第 ${x} 經 × 第 ${y} 緯`,
    threading: `第 ${x} 經、第 ${y} 片綜`,
    treadling: `第 ${y} 緯、踏板 ${x}`,
    tieup: `踏板 ${x}、第 ${y} 片綜`,
    warpColors: `第 ${x} 經`,
    weftColors: `第 ${y} 緯`,
  }[c.region]
  return `${REGION_NAMES[c.region]}：${where}`
}

type Gesture =
  | { kind: 'stroke'; stroke: Stroke; last: { x: number; y: number } }
  | { kind: 'select'; region: Region; start: { x: number; y: number } }
  | { kind: 'pan'; x: number; y: number }

export function EditorCanvas({
  session,
  viewport,
  fit,
}: {
  session: EditorSession
  viewport: Viewport
  fit: () => LoomFit
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const painter = useMemo(() => new ClothPainter(), [])
  const layoutRef = useRef<Layout | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d', { alpha: false })!
    let frame = 0
    let width = 0
    let height = 0

    const relayout = () => {
      // 拖曳途中綜框或踏板可能變多；版面放開後才更新，布面才不會在游標下移動。
      const d = session.state.history.present
      const dpr = window.devicePixelRatio || 1
      const layout = computeLayout(width, height, d.shaftCount, d.tieup.length)
      layoutRef.current = layout
      const { cloth } = layout.rects
      viewport.resize(Math.round(cloth.w * dpr), Math.round(cloth.h * dpr), dpr)
    }
    const draw = () => {
      frame = 0
      const layout = layoutRef.current
      if (!layout || width === 0) return
      const { view, dpr } = viewport.current
      const w = Math.round(width * dpr)
      const h = Math.round(height * dpr)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      drawEditor(ctx, painter, { state: session.state, fit: fit(), view, layout, dpr })
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(draw)
    }

    let shape = ''
    const onState = () => {
      const s = session.state
      const d = draftOf(s)
      const { shaftCount, tieup } = s.history.present
      const next = [d.threading.length, d.treadling.length, shaftCount, tieup.length, s.face].join()
      if (next !== shape) {
        shape = next
        if (width > 0) {
          relayout()
          viewport.sync()
        }
      }
      schedule()
    }
    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width
      height = entry.contentRect.height
      relayout()
      viewport.sync()
      schedule()
    })
    observer.observe(canvas)
    const offs = [session.store.subscribe(onState), viewport.store.subscribe(schedule)]
    onState()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      for (const off of offs) off()
    }
  }, [session, viewport, fit, painter])

  useEffect(() => {
    const canvas = canvasRef.current!
    const pointers = new Map<number, { x: number; y: number }>()
    let gesture: Gesture | null = null
    let pinch: { distance: number; scale: number; x: number; y: number } | null = null

    const point = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const locate = (region: Region, p: { x: number; y: number }) => {
      const d = draftOf(session.state)
      const { view, dpr } = viewport.current
      const size = { warps: d.threading.length, picks: d.treadling.length }
      return cellAt(layoutRef.current!, view, dpr, size, region, p.x, p.y)
    }
    const inside = (region: Region, c: { x: number; y: number }) => {
      const { width, height } = regionSize(draftOf(session.state), region)
      return c.x >= 0 && c.y >= 0 && c.x < width && c.y < height
    }
    const cancelStroke = () => {
      if (gesture?.kind === 'stroke') session.setPreview(null)
      gesture = null
    }
    const pinchState = () => {
      const [a, b] = [...pointers.values()]
      return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }

    const down = (e: PointerEvent) => {
      const p = point(e)
      pointers.set(e.pointerId, p)
      canvas.setPointerCapture(e.pointerId)
      canvas.focus({ preventScroll: true })
      if (pointers.size === 2) {
        cancelStroke()
        pinch = { ...pinchState(), scale: viewport.current.view.scale }
        return
      }
      if (pointers.size > 2) return
      const s = session.state
      if (s.tool === 'pan' || e.button === 1) {
        e.preventDefault()
        gesture = { kind: 'pan', ...p }
        return
      }
      const region = regionAt(layoutRef.current!, p.x, p.y)
      if (e.button !== 0 || !region) return
      const cell = locate(region, p)
      if (!inside(region, cell)) {
        session.store.set({ selection: null })
        return
      }
      if (s.tool === 'select') {
        gesture = { kind: 'select', region, start: cell }
        session.store.set({
          selection: makeSelection(draftOf(s), region, cell, cell),
          cursor: { region, ...cell },
        })
        return
      }
      const problem = cannotDraw(session, viewport, region)
      if (problem) {
        session.store.set({ notice: problem })
        return
      }
      const stroke = new Stroke(s.history.present, region, cell, s.color)
      gesture = { kind: 'stroke', stroke, last: cell }
      session.store.set({ selection: null, cursor: { region, ...cell }, notice: null })
      session.setPreview(stroke.result)
    }

    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      const p = point(e)
      pointers.set(e.pointerId, p)
      if (pinch && pointers.size === 2) {
        const now = pinchState()
        const { cloth } = layoutRef.current!.rects
        viewport.pan(pinch.x - now.x, pinch.y - now.y)
        viewport.zoomTo((pinch.scale * now.distance) / pinch.distance, now.x - cloth.x, now.y - cloth.y)
        pinch = { ...pinch, x: now.x, y: now.y }
        return
      }
      if (!gesture) return
      if (gesture.kind === 'pan') {
        viewport.pan(gesture.x - p.x, gesture.y - p.y)
        gesture = { kind: 'pan', ...p }
      } else if (gesture.kind === 'select') {
        const { region, start } = gesture
        session.store.set({
          selection: makeSelection(draftOf(session.state), region, start, locate(region, p)),
        })
      } else {
        const { stroke, last } = gesture
        const cell = locate(stroke.region, p)
        if (cell.x === last.x && cell.y === last.y) return
        stroke.add(lineCells(last, cell))
        gesture.last = cell
        session.setPreview(stroke.result)
      }
    }

    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return
      if (pinch) {
        // 兩指縮放結束後，要等手指全部離開才能再畫，避免留下誤觸的格子。
        if (pointers.size === 0) pinch = null
        return
      }
      if (gesture?.kind === 'stroke') {
        if (e.type === 'pointercancel') session.setPreview(null)
        else session.commit(gesture.stroke.result)
      }
      gesture = null
    }

    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : 1
      if (e.ctrlKey || e.metaKey) {
        const p = point(e)
        const { cloth } = layoutRef.current!.rects
        const { scale } = viewport.current.view
        const wanted = scale * Math.exp(-e.deltaY * unit * 0.01)
        // 放大時比例只能是整數，滾動量太小也至少前進一級。
        const next = scale >= 1 && Math.round(wanted) === scale ? scale + (e.deltaY < 0 ? 1 : -1) : wanted
        viewport.zoomTo(next < 1 && scale === 1 ? 0.9 : next, p.x - cloth.x, p.y - cloth.y)
      } else if (e.shiftKey && e.deltaX === 0) viewport.pan(e.deltaY * unit, 0)
      else viewport.pan(e.deltaX * unit, e.deltaY * unit)
    }

    const options = { passive: false }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('wheel', wheel, options)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
    }
  }, [session, viewport])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const s = session.state
    const draft = s.history.present
    const cursor: Cell = s.cursor ?? { region: 'cloth', x: 0, y: 0 }
    const { region } = cursor
    const mirrored =
      s.face === 'back' && (region === 'cloth' || region === 'threading' || region === 'warpColors')
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [mirrored ? 1 : -1, 0],
      ArrowRight: [mirrored ? -1 : 1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    }
    const goTo = (next: Cell) => {
      session.store.set({ cursor: next, selection: null })
      // 只捲動與這一區有關的方向，例如移動綁綜時布面不動。
      const alongWarps = ['cloth', 'threading', 'warpColors'].includes(next.region)
      const alongPicks = ['cloth', 'treadling', 'weftColors'].includes(next.region)
      viewport.reveal(alongWarps ? next.x : null, alongPicks ? next.y : null)
    }
    const step = arrows[e.key]
    if (step) {
      const { width, height } = regionSize(draft, region)
      goTo({
        region,
        x: Math.min(width - 1, Math.max(0, cursor.x + step[0])),
        y: Math.min(height - 1, Math.max(0, cursor.y + step[1])),
      })
    } else if (e.key === ' ' || e.key === 'Enter') {
      const problem = cannotDraw(session, viewport, region)
      if (problem) session.store.set({ notice: problem })
      else session.commit(new Stroke(draft, region, cursor, s.color).result)
      session.store.set({ cursor })
    } else if (e.key === '[' || e.key === ']') {
      const i = REGION_ORDER.indexOf(region) + (e.key === ']' ? 1 : REGION_ORDER.length - 1)
      goTo({ region: REGION_ORDER[i % REGION_ORDER.length], x: 0, y: 0 })
    } else if (e.key === 'Escape') session.store.set({ selection: null, focus: null })
    else return
    e.preventDefault()
  }

  return (
    // biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: 畫布自行處理方向鍵、空白鍵與中括號，需要 application 角色
    <canvas
      ref={canvasRef}
      className="editor-canvas"
      tabIndex={0}
      onKeyDown={onKeyDown}
      role="application"
      aria-label="組織圖編輯器。方向鍵移動格子，空白鍵填格，中括號切換穿綜、綁綜、踏序與布面。"
    />
  )
}

function cannotDraw(session: EditorSession, viewport: Viewport, region: Region): string | null {
  const s = session.state
  if (s.readOnly) return '這個專案正在另一個分頁編輯，這裡只能檢視。'
  const { view, dpr } = viewport.current
  if (region !== 'tieup' && view.scale / dpr < 3) return '格子太小，請先放大再畫。'
  const d = s.history.present
  if (
    region !== 'cloth' &&
    !region.endsWith('Colors') &&
    (d.shaftCount > MAX_SHOWN || d.tieup.length > MAX_SHOWN)
  )
    return `這個圖案需要超過 ${MAX_SHOWN} 片綜或踏板，請直接在布面上修改。`
  return null
}
