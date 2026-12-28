import { useEffect, useRef } from 'react'
import type { Draft } from '../core/draft/types'
import { type ClothMode, rasterize } from '../core/raster/raster'
import { clampView, snapScale } from '../core/raster/view'

/** 小張預覽圖。較大的布縮到寬度剛好，並從左下角的第 1 經、第 1 緯開始顯示。 */
export function ClothPreview({
  draft,
  mode = 'color',
  width,
  height,
  label,
}: {
  draft: Draft
  mode?: ClothMode
  width: number
  height: number
  label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const dpr = window.devicePixelRatio || 1
    const w = Math.round(width * dpr)
    const h = Math.round(height * dpr)
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(w, h)
    const warps = draft.threading.length
    const picks = draft.treadling.length
    const scale = snapScale(Math.min(8 * dpr, Math.max(w / warps, h / picks)), Math.ceil)
    const view = clampView({ scale, ox: 0, oy: picks, face: 'front' }, warps, picks, w, h)
    try {
      rasterize(draft, view, mode, w, h, image.data)
    } catch (e) {
      // 一個損壞的專案只留下空白縮圖，不能讓整個專案清單打不開。
      console.error('預覽圖繪製失敗', e)
    }
    ctx.putImageData(image, 0, 0)
  }, [draft, mode, width, height])
  return (
    <canvas ref={ref} className="cloth-preview" style={{ width, height }} role="img" aria-label={label} />
  )
}
