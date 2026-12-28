import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import { computeCloth } from '../../src/core/draft/cloth'
import type { Draft } from '../../src/core/draft/types'
import { fromJson } from '../../src/core/project/json'
import { readWif } from '../../src/core/wif/read'
import { toGrid } from '../support/convert'
import { clickCell, dragCells, openSample, sampleDraft, saved } from './helpers'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function download(page: Page, name: string): Promise<string> {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, name).click()])
  return readFile(await file.path(), 'utf8')
}
async function exported(page: Page): Promise<Draft> {
  const r = fromJson(await download(page, '匯出 JSON'))
  if (!r.ok) throw new Error(r.error)
  return r.content.draft
}
const importFile = (page: Page, path: string) => page.getByLabel('選擇要匯入的檔案').setInputFiles(path)

test('在布面拖曳連續填格，算一個復原步驟；存檔後重新整理仍在', async ({ page }) => {
  await openSample(page, 'plain')
  const before = sampleDraft('plain')
  // 第 1 緯：第 2 經原本看到緯紗，由此開始填滿到第 12 經。
  await dragCells(page, before, 'cloth', [1, 0], [11, 0])
  const after = await exported(page)
  const expected = toGrid(computeCloth(before))
  for (let w = 1; w <= 11; w++) expected[0][w] = true
  expect(toGrid(computeCloth(after))).toEqual(expected)
  await saved(page)
  await page.reload()
  await expect(page.getByTestId('loom-usage')).toContainText('踏板 3/10')

  await clickCell(page, after, 'cloth', 20, 5)
  await button(page, '復原').click()
  expect(toGrid(computeCloth(await exported(page)))).toEqual(expected)
  await button(page, '重做').click()
  expect(toGrid(computeCloth(await exported(page)))[5][20]).toBe(!expected[5][20])
})

test('一次拖曳只算一步：復原一次就完全回到原樣', async ({ page }) => {
  await openSample(page, 'plain')
  const d = sampleDraft('plain')
  await dragCells(page, d, 'threading', [0, 2], [9, 5])
  expect([...(await exported(page)).threading.slice(0, 10)]).toEqual([2, 2, 3, 3, 3, 4, 4, 4, 5, 5])
  await page.keyboard.press('ControlOrMeta+z')
  await expect(button(page, '復原')).toBeDisabled()
  expect([...(await exported(page)).threading]).toEqual([...d.threading])
})

test('選取、複製、貼上、鏡射與重複', async ({ page }) => {
  await openSample(page, 'twill')
  const d = sampleDraft('twill')
  await button(page, '選取').click()
  const canvas = page.locator('.editor-canvas')
  const before = await canvas.boundingBox()
  await dragCells(page, d, 'threading', [0, 0], [3, 0])
  await expect(button(page, '水平鏡射')).toBeVisible()
  expect(await canvas.boundingBox()).toEqual(before)
  await button(page, '水平鏡射').click()
  expect([...(await exported(page)).threading.slice(0, 6)]).toEqual([3, 2, 1, 0, 0, 1])
  await button(page, '複製').click()
  await clickCell(page, d, 'threading', 10, 0)
  await button(page, '貼上').click()
  expect([...(await exported(page)).threading.slice(9, 15)]).toEqual([1, 3, 2, 1, 0, 2])

  await dragCells(page, d, 'cloth', [0, 0], [47, 47])
  const up = page.getByLabel('往上')
  await up.fill('2')
  await up.press('Enter')
  await button(page, '重複').click()
  const r = await exported(page)
  expect([r.threading.length, r.treadling.length]).toEqual([96, 96])
})

test('需要 9 片綜：顯示數量、標出經紗、保留原圖，而且不能進入織布模式', async ({ page }) => {
  await page.goto('./')
  await importFile(page, 'tests/fixtures/projects/nine-shafts.json')
  const report = page.getByTestId('over-limit')
  await expect(report).toContainText('需要 9 片綜')
  await expect(report).toContainText('第 9、18 根經紗')
  await expect(page.getByTestId('loom-usage')).toContainText('綜框 9/8')
  const source = fromJson(await readFile('tests/fixtures/projects/nine-shafts.json', 'utf8'))
  if (!source.ok) throw new Error(source.error)
  expect(computeCloth(await exported(page))).toEqual(computeCloth(source.content.draft))
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByTestId('plan-problems')).toContainText('需要 9 片綜')
})

test('浮線逐一跳轉：先列正面，跳到背面浮線時自動翻面', async ({ page }) => {
  await openSample(page, 'long-floats')
  await button(page, '下一條').click()
  const current = page.getByTestId('floats').locator('[aria-current=true]')
  await expect(current).toHaveText(/正面緯浮.*第 1 緯，經 2–8（7 格）/)
  await expect(button(page, '正面')).toHaveAttribute('aria-pressed', 'true')
  await page
    .getByTestId('floats')
    .locator('.float-list')
    .evaluate((e) => {
      e.scrollTop = e.scrollHeight
    })
  await page.getByTestId('floats').getByRole('listitem').last().getByRole('button').click()
  await expect(current).toHaveText(/背面經浮/)
  await expect(button(page, '背面')).toHaveAttribute('aria-pressed', 'true')

  const limit = page.getByLabel('上限（格）')
  await limit.fill('7')
  await limit.press('Enter')
  await expect(page.getByTestId('floats')).toContainText('沒有超過 7 格的浮線')
  // 清單捲到底後消失再出現，要從頭顯示，不能是空白。
  await limit.fill('5')
  await limit.press('Enter')
  await expect(page.getByTestId('floats').getByRole('listitem').first()).toBeInViewport()
})

test('加大布面會接續循環；循環不明確時提示接縫位置', async ({ page }) => {
  await openSample(page, 'point-twill')
  const status = await page.getByTestId('check-status').textContent()
  await page.getByRole('tab', { name: '尺寸' }).click()
  const resize = async (label: RegExp, n: number) => {
    await page.getByLabel(label).fill(String(n))
    await page.getByLabel(label).press('Enter')
    await saved(page)
  }
  const seam = page.getByRole('status').filter({ hasText: '推測' })
  await resize(/經紗根數/, 80)
  await expect(page.getByTestId('check-status')).toHaveText(status!)
  await expect(seam).toHaveCount(0)
  await resize(/經紗根數/, 10)
  await resize(/經紗根數/, 40)
  await expect(seam).toContainText('第 11 根經紗起')
  await expect(seam).toContainText('穿綜')
})

test('匯入損壞的 WIF：指出區段與鍵值，不建立專案', async ({ page }) => {
  await page.goto('./')
  await importFile(page, 'tests/fixtures/wif/broken.wif')
  const dialog = page.getByTestId('wif-import')
  await expect(dialog).toContainText('無法匯入')
  await expect(dialog).toContainText('[THREADING] 4（第 ')
  await expect(button(page, '匯入')).toHaveCount(0)
  await button(page, '關閉').click()
  await expect(page.getByText('還沒有專案')).toBeVisible()
})

test('匯入沉綜 WIF 並匯出，再由讀取器解讀後布面相同', async ({ page }) => {
  await page.goto('./')
  await importFile(page, 'tests/fixtures/wif/sinking-multi-treadle.wif')
  await expect(page.getByTestId('wif-import')).toContainText('同時踩多個踏板')
  await expect(page.getByLabel(/沉綜/)).toBeChecked()
  await button(page, '匯入').click()
  await expect(page.getByTestId('check-status')).not.toHaveText('檢查中…')
  const source = readWif(await readFile('tests/fixtures/wif/sinking-multi-treadle.wif', 'utf8')).content!
  const back = readWif(await download(page, '匯出 WIF'))
  expect(back.diagnostics).toEqual([])
  expect(computeCloth(back.content!.draft)).toEqual(computeCloth(source.draft))
})

test('損壞的 JSON 顯示原因，既有專案不受影響', async ({ page }) => {
  await openSample(page, 'plain')
  await saved(page)
  await page.getByRole('link', { name: '專案', exact: true }).click()
  await page.getByLabel('選擇要匯入的檔案').setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"format":"loomdraft","ver'),
  })
  await expect(page.getByRole('alert')).toContainText('可能被截斷')
  await expect(page.getByRole('region', { name: '我的專案' }).getByRole('listitem')).toHaveCount(1)
})

test('瀏覽器無法寫入時，明確顯示未儲存', async ({ page }) => {
  await openSample(page, 'plain')
  await saved(page)
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await clickCell(page, sampleDraft('plain'), 'tieup', 5, 5)
  await expect(page.getByRole('alert').filter({ hasText: '空間不足' })).toBeVisible()
  await expect(page.getByTestId('save-status')).toHaveText('未儲存')
})

test('第二個分頁只能檢視，第一個關閉後自動可以編輯', async ({ page, context }) => {
  await openSample(page, 'plain')
  await saved(page)
  const second = await context.newPage()
  await second.goto(page.url())
  await expect(second.getByText('正在另一個分頁編輯')).toBeVisible()
  await clickCell(second, sampleDraft('plain'), 'tieup', 5, 5)
  await expect(button(second, '復原')).toBeDisabled()
  await clickCell(page, sampleDraft('plain'), 'tieup', 6, 6)
  await saved(page)
  await page.close()
  await expect(second.getByText('正在另一個分頁編輯')).toHaveCount(0)
  expect((await exported(second)).tieup[6][0]).toBe(1 << 6)
})

test('配色序列、用紗與鍵盤操作', async ({ page }) => {
  await openSample(page, 'plain')
  await page.getByRole('tab', { name: '紗色' }).click()
  await page.getByLabel(/色號 x 根數/).fill('3x2 4x1')
  await button(page, '套用到經紗').click()
  expect([...(await exported(page)).warpColors.slice(0, 6)]).toEqual([2, 2, 3, 2, 2, 3])
  await page.getByLabel(/色號 x 根數/).fill('9x2')
  await button(page, '套用到緯紗').click()
  await expect(page.getByRole('alert').filter({ hasText: '第 9 號' })).toBeVisible()

  await page.getByRole('tab', { name: '用紗' }).click()
  await expect(page.getByTestId('yarn').getByRole('row').nth(1)).toContainText('茜紅')
  await page.getByLabel('經向縮率（%）').fill('60')
  await page.getByLabel('經向縮率（%）').press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: '0 到 50' })).toBeVisible()

  await page.locator('.editor-canvas').focus()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowUp', 'Space']) await page.keyboard.press(key)
  const grid = toGrid(computeCloth(await exported(page)))
  expect(grid[1][2]).toBe(true)
})

test('拖曳途中綜框變多時，布面不移動，畫的位置與游標一致', async ({ page }) => {
  await page.goto('./')
  await button(page, '建立新設計').click()
  await expect(page.getByTestId('check-status')).not.toHaveText('檢查中…')
  const before = await exported(page)
  await dragCells(page, before, 'cloth', [5, 5], [20, 20])
  const expected = toGrid(computeCloth(before))
  const on = !expected[5][5]
  for (let i = 5; i <= 20; i++) expected[i][i] = on
  expect(toGrid(computeCloth(await exported(page)))).toEqual(expected)
})

test('複製的顏色已經被復原掉時，拒絕貼上', async ({ page }) => {
  await openSample(page, 'plain')
  const d = sampleDraft('plain')
  await page.getByRole('tab', { name: '紗色' }).click()
  await button(page, '新增顏色').click()
  await dragCells(page, d, 'warpColors', [0, 0], [3, 0])
  const added = (await exported(page)).warpColors[0]
  expect(added).toBe(d.palette.length)
  await button(page, '選取').click()
  await dragCells(page, d, 'warpColors', [0, 0], [3, 0])
  await button(page, '複製').click()
  await button(page, '復原').click()
  await button(page, '復原').click()
  await button(page, '貼上').click()
  await expect(page.getByText('複製的顏色已經不在色盤裡')).toBeVisible()
  expect([...(await exported(page)).warpColors]).toEqual([...d.warpColors])
})

test('編號超過織機時提供化簡，化簡後就能織', async ({ page }) => {
  const json = JSON.parse(await readFile('tests/fixtures/projects/houndstooth.json', 'utf8'))
  json.shafts = 12
  json.threading = json.threading.map((s: number) => s + 8)
  json.tieup = json.tieup.map((t: number[]) => t.map((s) => s + 8))
  await page.goto('./')
  await page.getByLabel('選擇要匯入的檔案').setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(json)),
  })
  await button(page, '化簡').click()
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByTestId('tieup')).toBeVisible()
})

test('讀不到進度時仍能匯出設計，並說明檔案不含進度', async ({ page }) => {
  await openSample(page, 'plain')
  await saved(page)
  await page.evaluate(() => {
    IDBDatabase.prototype.transaction = () => {
      throw new DOMException('closed', 'InvalidStateError')
    }
  })
  expect([...(await exported(page)).threading]).toEqual([...sampleDraft('plain').threading])
  await expect(page.getByText('檔案裡沒有進度')).toBeVisible()
})

test('首頁匯出的是最新內容，不是開啟首頁當時的舊版', async ({ page, context }) => {
  await openSample(page, 'plain')
  await saved(page)
  const home = await context.newPage()
  await home.goto('./')
  await expect(button(home, '匯出 JSON')).toBeVisible()
  await dragCells(page, sampleDraft('plain'), 'threading', [0, 2], [9, 5])
  await saved(page)
  expect([...(await exported(home)).threading]).toEqual([...(await exported(page)).threading])
})
