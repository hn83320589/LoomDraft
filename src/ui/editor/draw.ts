import type { Cloth } from '../../core/draft/cloth'
import { getTie } from '../../core/draft/draft'
import type { Draft, Loom } from '../../core/draft/types'
import { STUDIO_LOOM } from '../../core/draft/types'
import type { LoomFit } from '../../core/loom/fit'
import { toHex } from '../../core/project/project'
import { overlayMask } from '../../core/raster/overlay'
import { rasterize } from '../../core/raster/raster'
import { columnToWarp, rowToPick, type View } from '../../core/raster/view'
import { draftOf, type EditorState, isFresh } from '../../state/session'
import { cellRect, GAP, type Layout, type Rect } from './layout'

const INK = '#16202c'
const PAPER = '#ffffff'
const LINE = '#cfd6de'
const OUTSIDE = '#e6eaef'
const MUTED = '#5a6673'
const ACCENT = '#0b63ce'
export const FLOAT_FRONT = 0xd3262e
export const FLOAT_BACK = 0xe08a00
export const LAYER = 0x00a08a
const EXCESS = 'rgba(190, 0, 150, 0.45)'

export interface Scene {
  readonly state: EditorState
  readonly fit: LoomFit
  readonly view: View
  readonly layout: Layout
  readonly dpr: number
}

/** 重複使用像素緩衝，平移時不必每一幀重新配置。 */
export class ClothPainter {
  private image: ImageData | null = null

  draw(ctx: CanvasRenderingContext2D, scene: Scene): void {
    const { state, view, dpr, layout } = scene
    const r = device(layout.rects.cloth, dpr)
    if (r.w < 1 || r.h < 1) return
    if (this.image?.width !== r.w || this.image.height !== r.h) this.image = ctx.createImageData(r.w, r.h)
    const { data } = this.image
    const draft = draftOf(state)
    rasterize(draft, view, state.mode, r.w, r.h, data)
    const { analysis } = state
    // 檢查結果來自稍早的設計時，尺寸可能已經不同。
    const matches = (m: Cloth) => m.warps === draft.threading.length && m.picks === draft.treadling.length
    if (analysis && isFresh(state)) {
      const near = view.scale >= 3
      if (state.showLayers && analysis.liftMask && matches(analysis.liftMask))
        overlayMask(analysis.liftMask, view, r.w, r.h, { rgb: LAYER, alpha: near ? 0.5 : 0.35 }, data)
      if (state.showFloats && analysis.floats.total > 0) {
        const { frontMask, backMask } = analysis.floats
        const seen = view.face === 'front' ? frontMask : backMask
        const hidden = view.face === 'front' ? backMask : frontMask
        const color = (m: Cloth) => (m === frontMask ? FLOAT_FRONT : FLOAT_BACK)
        overlayMask(hidden, view, r.w, r.h, { rgb: color(hidden), alpha: near ? 0.3 : 0.4 }, data)
        overlayMask(seen, view, r.w, r.h, { rgb: color(seen), alpha: near ? 0.55 : 0.8 }, data)
      }
    }
    ctx.putImageData(this.image, r.x, r.y)
  }
}

const device = (r: Rect, dpr: number): Rect => ({
  x: Math.round(r.x * dpr),
  y: Math.round(r.y * dpr),
  w: Math.round(r.w * dpr),
  h: Math.round(r.h * dpr),
})

export function drawEditor(ctx: CanvasRenderingContext2D, painter: ClothPainter, scene: Scene): void {
  const { state, view, layout, dpr, fit } = scene
  const draft = draftOf(state)
  const { rects } = layout
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = OUTSIDE
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  painter.draw(ctx, scene)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const step = view.scale / dpr
  const warps = draft.threading.length
  const picks = draft.treadling.length
  const col0 = Math.max(0, Math.floor(view.ox))
  const col1 = Math.min(warps, Math.ceil(view.ox + rects.cloth.w / step))
  const row0 = Math.max(0, Math.floor(view.oy))
  const row1 = Math.min(picks, Math.ceil(view.oy + rects.cloth.h / step))
  const colX = (c: number) => rects.cloth.x + (c - view.ox) * step
  const rowY = (r: number) => rects.cloth.y + (r - view.oy) * step
  // 縮到比一個像素還窄時仍至少畫一個像素。
  const thin = Math.max(step, 1 / dpr)
  const grid = step >= 6

  clip(ctx, rects.cloth, () => {
    if (grid) {
      ctx.fillStyle = 'rgba(90, 102, 115, 0.28)'
      const line = 1 / dpr
      for (let c = col0; c <= col1; c++) ctx.fillRect(colX(c), rowY(row0), line, (row1 - row0) * step)
      for (let r = row0; r <= row1; r++) ctx.fillRect(colX(col0), rowY(r), (col1 - col0) * step, line)
    }
    ctx.fillStyle = EXCESS
    for (const w of fit.excessWarps) {
      const c = columnToWarp(w, warps, view.face)
      if (c >= col0 && c < col1) ctx.fillRect(colX(c), rowY(row0), thin, (row1 - row0) * step)
    }
    for (const p of fit.excessPicks) {
      const r = rowToPick(p, picks)
      if (r >= row0 && r < row1) ctx.fillRect(colX(col0), rowY(r), (col1 - col0) * step, thin)
    }
  })

  const excessWarps = new Set(fit.excessWarps)
  const excessPicks = new Set(fit.excessPicks)
  const { shaftCell, treadleCell, shaftRows, treadleCols } = layout

  clip(ctx, rects.threading, () => {
    ctx.fillStyle = PAPER
    ctx.fillRect(colX(col0), rects.threading.y, (col1 - col0) * step, rects.threading.h)
    ctx.fillStyle = LINE
    for (let s = 0; s <= shaftRows; s++)
      ctx.fillRect(colX(col0), rects.threading.y + s * shaftCell, (col1 - col0) * step, 1)
    if (grid)
      for (let c = col0; c <= col1; c++) ctx.fillRect(colX(c), rects.threading.y, 1, rects.threading.h)
    for (let c = col0; c < col1; c++) {
      const warp = columnToWarp(c, warps, view.face)
      const shaft = draft.threading[warp]
      if (shaft >= shaftRows) continue
      ctx.fillStyle = excessWarps.has(warp) ? '#be0096' : INK
      const pad = grid ? 1 : 0
      ctx.fillRect(
        colX(c) + pad,
        rects.threading.y + (shaftRows - 1 - shaft) * shaftCell + 1,
        thin - pad,
        shaftCell - 1,
      )
    }
  })

  clip(ctx, rects.treadling, () => {
    ctx.fillStyle = PAPER
    ctx.fillRect(rects.treadling.x, rowY(row0), rects.treadling.w, (row1 - row0) * step)
    ctx.fillStyle = LINE
    for (let t = 0; t <= treadleCols; t++)
      ctx.fillRect(rects.treadling.x + t * treadleCell, rowY(row0), 1, (row1 - row0) * step)
    if (grid)
      for (let r = row0; r <= row1; r++) ctx.fillRect(rects.treadling.x, rowY(r), rects.treadling.w, 1)
    for (let r = row0; r < row1; r++) {
      const pick = rowToPick(r, picks)
      const treadle = draft.treadling[pick]
      if (treadle >= treadleCols) continue
      ctx.fillStyle = excessPicks.has(pick) ? '#be0096' : INK
      const pad = grid ? 1 : 0
      ctx.fillRect(rects.treadling.x + treadle * treadleCell + 1, rowY(r) + pad, treadleCell - 1, thin - pad)
    }
  })

  const colors = draft.palette.map((c) => toHex(c.rgb))
  clip(ctx, rects.warpColors, () => {
    for (let c = col0; c < col1; c++) {
      ctx.fillStyle = colors[draft.warpColors[columnToWarp(c, warps, view.face)]]
      ctx.fillRect(colX(c), rects.warpColors.y, thin, rects.warpColors.h)
    }
  })
  clip(ctx, rects.weftColors, () => {
    for (let r = row0; r < row1; r++) {
      ctx.fillStyle = colors[draft.weftColors[rowToPick(r, picks)]]
      ctx.fillRect(rects.weftColors.x, rowY(r), rects.weftColors.w, thin)
    }
  })

  drawTieup(ctx, draft, layout, STUDIO_LOOM)
  drawMarks(ctx, scene, draft)
}

function drawTieup(ctx: CanvasRenderingContext2D, draft: Draft, l: Layout, loom: Loom): void {
  const r = l.rects.tieup
  ctx.fillStyle = PAPER
  ctx.fillRect(r.x, r.y, r.w, r.h)
  ctx.fillStyle = LINE
  for (let s = 0; s <= l.shaftRows; s++) ctx.fillRect(r.x, r.y + s * l.shaftCell, r.w, 1)
  for (let t = 0; t <= l.treadleCols; t++) ctx.fillRect(r.x + t * l.treadleCell, r.y, 1, r.h)
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // 拖曳途中版面固定，設計的綜框或踏板可能暫時比版面少。
  for (let t = 0; t < Math.min(l.treadleCols, draft.tieup.length); t++) {
    for (let s = 0; s < Math.min(l.shaftRows, draft.shaftCount); s++) {
      if (!getTie(draft, t, s)) continue
      const x = r.x + t * l.treadleCell
      const y = r.y + (l.shaftRows - 1 - s) * l.shaftCell
      const w = l.treadleCell
      const h = l.shaftCell
      ctx.fillStyle = '#d9e6f7'
      ctx.fillRect(x + 1, y + 1, w - 1, h - 1)
      ctx.strokeStyle = '#1b4a8a'
      ctx.beginPath()
      ctx.moveTo(x + w * 0.26, y + h * 0.54)
      ctx.lineTo(x + w * 0.44, y + h * 0.74)
      ctx.lineTo(x + w * 0.76, y + h * 0.3)
      ctx.stroke()
    }
  }
  // 綜框編號寫在穿綜與綁綜之間，踏板編號寫在綁綜與踏序之間；超過織機的用紅字。
  ctx.font = `${Math.min(11, l.shaftCell - 1)}px system-ui, sans-serif`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  for (let s = 0; s < l.shaftRows; s++) {
    ctx.fillStyle = s >= loom.shafts ? '#be0096' : MUTED
    ctx.fillText(String(s + 1), r.x - GAP / 2, r.y + (l.shaftRows - s - 0.5) * l.shaftCell)
  }
  ctx.font = `${Math.min(11, l.treadleCell - 1)}px system-ui, sans-serif`
  for (let t = 0; t < l.treadleCols; t++) {
    ctx.fillStyle = t >= loom.treadles ? '#be0096' : MUTED
    ctx.fillText(String(t + 1), r.x + (t + 0.5) * l.treadleCell, r.y + r.h + GAP / 2)
  }
}

function drawMarks(ctx: CanvasRenderingContext2D, scene: Scene, draft: Draft): void {
  const { state, layout, view, dpr } = scene
  const size = { warps: draft.threading.length, picks: draft.treadling.length }
  const span = (region: keyof Layout['rects'], x0: number, y0: number, x1: number, y1: number): Rect => {
    const a = cellRect(layout, view, dpr, size, region, x0, y0)
    const b = cellRect(layout, view, dpr, size, region, x1, y1)
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
  }
  const outline = (r: Rect, color: string, width: number, dash: number[] = []) => {
    // 先畫白邊，深色與淺色布面上都看得清楚。
    for (const [stroke, w] of [
      ['#ffffff', width + 2],
      [color, width],
    ] as const) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = w
      ctx.setLineDash(stroke === color ? dash : [])
      ctx.strokeRect(r.x, r.y, Math.max(r.w, 3), Math.max(r.h, 3))
    }
    ctx.setLineDash([])
  }
  const { selection: s, cursor: c, focus: f } = state
  if (s)
    clip(ctx, layout.rects[s.region], () =>
      outline(span(s.region, s.x0, s.y0, s.x1, s.y1), ACCENT, 2, [5, 4]),
    )
  if (c && !s) clip(ctx, layout.rects[c.region], () => outline(span(c.region, c.x, c.y, c.x, c.y), ACCENT, 2))
  if (f) {
    const end = f.start + f.length - 1
    const r = f.kind.startsWith('warp')
      ? span('cloth', f.thread, f.start, f.thread, end)
      : span('cloth', f.start, f.thread, end, f.thread)
    clip(ctx, layout.rects.cloth, () => outline(r, '#7a0010', 3))
  }
}

function clip(ctx: CanvasRenderingContext2D, r: Rect, draw: () => void): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(r.x, r.y, r.w, r.h)
  ctx.clip()
  draw()
  ctx.restore()
}
