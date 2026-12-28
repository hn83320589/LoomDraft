import { expect, type Page } from '@playwright/test'
import type { Region } from '../../src/core/draft/select'
import type { Draft } from '../../src/core/draft/types'
import { SAMPLES } from '../../src/core/project/samples'
import type { EditorSession } from '../../src/state/session'
import { cellRect, computeLayout } from '../../src/ui/editor/layout'
import { Viewport } from '../../src/ui/editor/viewport'

export const sampleDraft = (id: string): Draft => SAMPLES.find((s) => s.id === id)!.content.draft
const nameOf = (id: string) => SAMPLES.find((s) => s.id === id)!.content.name

export async function openSample(page: Page, id: string): Promise<void> {
  await page.goto('./')
  await page
    .getByRole('region', { name: '範例' })
    .getByRole('button', { name: nameOf(id) })
    .first()
    .click()
  await expect(page.getByTestId('check-status')).not.toHaveText('檢查中…')
}

/** 以產品的版面函式算出某一格的畫面座標。假設還沒平移過；縮放比例由狀態列讀取。 */
export async function cellPoint(page: Page, draft: Draft, region: Region, x: number, y: number) {
  const canvas = page.locator('.editor-canvas')
  const box = (await canvas.boundingBox())!
  const dpr = await page.evaluate(() => window.devicePixelRatio)
  const layout = computeLayout(box.width, box.height, draft.shaftCount, draft.tieup.length)
  const session = {
    state: { preview: null, history: { present: draft }, face: 'front' },
  } as unknown as EditorSession
  const viewport = new Viewport(session)
  const { cloth } = layout.rects
  viewport.resize(Math.round(cloth.w * dpr), Math.round(cloth.h * dpr), dpr)
  const zoom = await page.getByText(/^每格 \d+ 像素$/).textContent()
  viewport.zoomTo(Number(zoom!.match(/\d+/)![0]), 0, 0)
  viewport.pan(-1e6, 1e6)
  const size = { warps: draft.threading.length, picks: draft.treadling.length }
  const r = cellRect(layout, viewport.current.view, dpr, size, region, x, y)
  return { x: box.x + r.x + r.w / 2, y: box.y + r.y + r.h / 2 }
}

export async function clickCell(page: Page, draft: Draft, region: Region, x: number, y: number) {
  const p = await cellPoint(page, draft, region, x, y)
  await page.mouse.click(p.x, p.y)
}

export async function dragCells(
  page: Page,
  draft: Draft,
  region: Region,
  from: [number, number],
  to: [number, number],
) {
  const a = await cellPoint(page, draft, region, ...from)
  const b = await cellPoint(page, draft, region, ...to)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 3 })
  await page.mouse.up()
}

export const saved = (page: Page) => expect(page.getByTestId('save-status')).toHaveText('已儲存')
