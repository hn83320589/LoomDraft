import { expect, type Page, test } from '@playwright/test'
import { computeCloth } from '../../src/core/draft/cloth'
import { withTie } from '../../src/core/draft/draft'
import { weaveOnSinkingLoom } from '../reference/reference'
import { toGrid } from '../support/convert'
import { clickCell, dragCells, openSample, sampleDraft, saved } from './helpers'

const next = (page: Page) => page.getByRole('button', { name: '下一緯' })
const pick = (page: Page) => page.getByTestId('pick')
const importFile = (page: Page, path: string) => page.getByLabel('選擇要匯入的檔案').setInputFiles(path)

async function startWeaving(page: Page, picks: number) {
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await page.getByRole('button', { name: /開始織/ }).click()
  for (let i = 0; i < picks; i++) await next(page).click()
  await expect(pick(page)).toHaveText(String(picks + 1))
}

test('完整流程：開範例 → 修改 → 檢查 → 織布模式 → 重新整理 → 進度仍在', async ({ page }) => {
  await openSample(page, 'twill')
  await expect(page.getByTestId('check-status')).toHaveText('不會散開　浮線正常')

  // 第 1 個踏板的綁綜全部打勾：第 1 緯所有經紗都浮起，產生過長的背面緯浮，而且布會散開。
  const d = sampleDraft('twill')
  await dragCells(page, d, 'tieup', [0, 2], [0, 3])
  await expect(page.getByTestId('check-status')).toHaveText(/會散開　浮線超過 \d+ 條/)
  await expect(page.getByTestId('layers')).toContainText('這塊布會散開')

  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByTestId('tieup').getByRole('row').nth(1)).toHaveText(/1\s*不綁任何綜框/)
  await expect(page.getByTestId('tieup').getByRole('row').nth(2)).toHaveText(/2\s*1、4/)
  await page.getByRole('button', { name: /開始織/ }).click()
  for (let i = 0; i < 5; i++) await next(page).click()
  await expect(pick(page)).toHaveText('6')
  await expect(page.getByTestId('treadle')).toHaveText('2')
  await expect(page.getByTestId('yarn-now')).toContainText('生白')
  await expect(page.getByTestId('upcoming').getByRole('listitem')).toHaveText([
    /第 7 緯.*踏板 3/,
    /第 8 緯.*踏板 4/,
    /第 9 緯.*踏板 1/,
  ])

  await page.reload()
  await expect(pick(page)).toHaveText('6')
})

test('連續快點每一下都算數，跳到指定緯與後退也會保存', async ({ page }) => {
  await openSample(page, 'plain')
  await startWeaving(page, 0)
  // 在同一個事件迴圈內連點，不等畫面更新。
  await next(page).evaluate((b: HTMLButtonElement) => {
    for (let i = 0; i < 20; i++) b.click()
  })
  await expect(pick(page)).toHaveText('21')
  await page.reload()
  await expect(pick(page)).toHaveText('21')

  const jump = page.getByLabel('跳到第幾緯')
  await jump.fill('48')
  await jump.press('Enter')
  await expect(pick(page)).toHaveText('48')
  // 跳轉後不必先點別處，藍牙踏板送出的 PageUp 就要有作用。
  await page.keyboard.press('PageUp')
  await page.keyboard.press('PageDown')
  await page.keyboard.press('PageUp')
  await expect(pick(page)).toHaveText('47')
  await page.keyboard.press('PageDown')
  await expect(pick(page)).toHaveText('48')
  await page.getByRole('button', { name: '上一緯' }).click()
  await expect(pick(page)).toHaveText('47')
  await page.reload()
  await expect(pick(page)).toHaveText('47')

  await jump.fill('99')
  await jump.press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: '請輸入 1 到 48' })).toBeVisible()
  await expect(pick(page)).toHaveText('47')
})

test('踩住踏板或按住按鍵只算一次，放開再踩才前進', async ({ page }) => {
  await openSample(page, 'twill')
  await startWeaving(page, 0)
  const hold = async (key: string) => {
    // 沒有放開就再次按下，瀏覽器會標成重複訊號，與實際按住相同。
    for (let i = 0; i < 15; i++) await page.keyboard.down(key)
    await page.keyboard.up(key)
  }
  await hold('PageDown')
  await expect(pick(page)).toHaveText('2')
  await page.keyboard.press('PageDown')
  await expect(pick(page)).toHaveText('3')
  await hold('PageUp')
  await expect(pick(page)).toHaveText('2')
  // 有些踏板送出 Enter，會按下目前焦點所在的按鈕。
  await next(page).focus()
  await hold('Enter')
  await expect(pick(page)).toHaveText('3')
  await page.reload()
  await expect(pick(page)).toHaveText('3')
})

test('焦點在按鈕上時，空白鍵按下那個按鈕，而不是前進', async ({ page }) => {
  await openSample(page, 'twill')
  await startWeaving(page, 5)
  await page.getByRole('button', { name: '上一緯' }).focus()
  await page.keyboard.press('Space')
  await expect(pick(page)).toHaveText('5')
  await next(page).focus()
  await page.keyboard.press('Space')
  await expect(pick(page)).toHaveText('6')
  await page.getByRole('button', { name: '穿綜與綁綜' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('heading', { name: '開始前的準備' })).toBeVisible()
  await page.getByRole('button', { name: '繼續織第 6 緯' }).click()
  await expect(pick(page)).toHaveText('6')
  // 焦點不在任何按鈕上時，空白鍵仍然是前進。
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Space')
  await expect(pick(page)).toHaveText('7')
})

test('最後一緯織完後顯示已織完，重新整理仍在，也能退回或加長再織', async ({ page }) => {
  await openSample(page, 'plain')
  await startWeaving(page, 0)
  const jump = page.getByLabel('跳到第幾緯')
  await jump.fill('48')
  await jump.press('Enter')
  await expect(pick(page)).toHaveText('48')
  await expect(page.getByTestId('finished')).toHaveCount(0)
  await page.keyboard.press('PageDown')
  await expect(page.getByTestId('finished')).toContainText('48 緯都織好了')
  await page.keyboard.press('PageDown')
  await page.reload()
  await expect(page.getByTestId('finished')).toBeVisible()

  await page.getByRole('button', { name: '上一緯' }).click()
  await expect(pick(page)).toHaveText('48')
  await page.getByRole('button', { name: '織完了' }).click()
  await expect(page.getByTestId('finished')).toBeVisible()

  await page.getByRole('link', { name: '回到設計' }).click()
  await page.getByRole('link', { name: '專案', exact: true }).click()
  await expect(page.getByText('已織完，共 48 緯')).toBeVisible()
  await page.getByRole('link', { name: /平紋/ }).click()

  await page.getByRole('tab', { name: '尺寸' }).click()
  const size = page.getByLabel(/緯紗根數/)
  await size.fill('60')
  await size.press('Enter')
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByTestId('design-changed')).toContainText('已經織好的 48 緯不受影響')
  await page.getByRole('button', { name: '從第 49 緯繼續' }).click()
  await expect(pick(page)).toHaveText('49')
})

test('織完後修改設計，說明已織好的布與目前設計不同', async ({ page }) => {
  await openSample(page, 'twill')
  await startWeaving(page, 0)
  const jump = page.getByLabel('跳到第幾緯')
  await jump.fill('48')
  await jump.press('Enter')
  await page.getByRole('button', { name: '織完了' }).click()
  await expect(page.getByTestId('finished')).toBeVisible()
  await page.getByRole('link', { name: '回到設計' }).click()
  await clickCell(page, sampleDraft('twill'), 'tieup', 0, 2)
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByTestId('design-changed')).toContainText('已經織好的 48 緯與目前的設計不同')
  await page.getByRole('button', { name: '維持已織完' }).click()
  await expect(page.getByTestId('finished')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('finished')).toBeVisible()
})

test('點完立刻重新整理，畫面上出現過的緯數不會倒退', async ({ page }) => {
  await openSample(page, 'plain')
  await startWeaving(page, 0)
  for (let round = 0; round < 5; round++) {
    await next(page).click()
    const shown = Number(await pick(page).textContent())
    await page.reload()
    expect(Number(await pick(page).textContent())).toBeGreaterThanOrEqual(shown)
  }
})

test('修改設計後說明進度如何處理；布面變短時停在最後一緯', async ({ page }) => {
  await openSample(page, 'twill')
  await startWeaving(page, 9)

  await page.getByRole('link', { name: '回到設計' }).click()
  await clickCell(page, sampleDraft('twill'), 'tieup', 0, 2)
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByTestId('design-changed')).toContainText(
    '已經織好的 9 緯與目前的設計不同，進度保留在第 10 緯',
  )
  await page.getByRole('button', { name: '從第 10 緯繼續' }).click()
  await expect(pick(page)).toHaveText('10')
  await page.reload()
  await expect(pick(page)).toHaveText('10')

  await page.getByRole('link', { name: '回到設計' }).click()
  await page.getByRole('tab', { name: '尺寸' }).click()
  const size = page.getByLabel(/緯紗根數/)
  await size.fill('6')
  await size.press('Enter')
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByTestId('design-changed')).toContainText(
    '目前只有 6 緯，但上次已經織好 9 緯。進度停在最後一緯',
  )
  await page.getByRole('button', { name: '從第 6 緯繼續' }).click()
  await expect(pick(page)).toHaveText('6')
})

test('只看列印的織布單，在沉綜織機上織出的布與畫面正面相同', async ({ page }) => {
  await openSample(page, 'point-twill')
  const d = withTie(sampleDraft('point-twill'), 0, 4, true)
  await clickCell(page, sampleDraft('point-twill'), 'tieup', 0, 4)
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  const screen = [
    await page.getByTestId('tieup').innerText(),
    await page.getByTestId('threading').innerText(),
  ]
  await page.getByRole('link', { name: '列印織布單' }).click()
  await expect(page.getByTestId('picks')).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  expect([
    await page.getByTestId('tieup').innerText(),
    await page.getByTestId('threading').innerText(),
  ]).toEqual(screen)

  const cells = (id: string) =>
    page
      .getByTestId(id)
      .locator('tbody tr')
      .evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => c.textContent!.trim())))
  const sheet = {
    tie: new Map(
      (await cells('tieup')).map(([t, s]) => [
        Number(t),
        s.startsWith('不綁') ? [] : s.split('、').map(Number),
      ]),
    ),
    threading: (await cells('threading')).flatMap((r) => r.slice(1, 11).filter(Boolean).map(Number)),
    steps: (await cells('picks')).map((r) => Number(r[1])),
  }
  expect(sheet.steps).toHaveLength(56)
  expect(weaveOnSinkingLoom(sheet)).toEqual(toGrid(computeCloth(d)))
})

test('斷網後重新整理，仍能開啟並回到同一緯', async ({ page, context }) => {
  await openSample(page, 'twill')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await startWeaving(page, 3)
  await context.setOffline(true)
  // 先確認真的斷網，否則這個測試沒有意義。
  expect(
    await page.evaluate(() =>
      fetch('./not-cached').then(
        () => 'online',
        () => 'offline',
      ),
    ),
  ).toBe('offline')
  await page.reload()
  await expect(pick(page)).toHaveText('4')
  await next(page).click()
  await expect(pick(page)).toHaveText('5')
  // 編輯器與背景檢查的 Worker 也要能離線載入。
  await page.getByRole('link', { name: '回到設計' }).click()
  await expect(page.getByTestId('check-status')).toHaveText('不會散開　浮線正常')
})

test('手機尺寸也能使用織布模式', async ({ page }) => {
  await openSample(page, 'houndstooth')
  await page.setViewportSize({ width: 390, height: 780 })
  await startWeaving(page, 2)
  for (const item of [next(page), page.getByTestId('treadle'), page.getByTestId('upcoming')])
    await expect(item).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('JSON 專案檔連同織布進度搬到另一台裝置', async ({ page }) => {
  await page.goto('./')
  await importFile(page, 'tests/fixtures/projects/in-progress.json')
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(pick(page)).toHaveText('21')
})

test('改短設計後匯出，到另一台裝置仍能匯入並提示設計已修改', async ({ page }) => {
  await openSample(page, 'twill')
  await startWeaving(page, 9)
  await page.getByRole('link', { name: '回到設計' }).click()
  await page.getByRole('tab', { name: '尺寸' }).click()
  const size = page.getByLabel(/緯紗根數/)
  await size.fill('6')
  await size.press('Enter')
  await saved(page)
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '匯出 JSON' }).click(),
  ])
  await page.getByRole('link', { name: '專案', exact: true }).click()
  await importFile(page, await file.path())
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByTestId('design-changed')).toContainText('目前只有 6 緯，但上次已經織好 9 緯')
})

test('讀取進度失敗時不當成沒有進度，重試後回到同一緯', async ({ page }) => {
  await openSample(page, 'twill')
  await startWeaving(page, 9)
  await page.getByRole('link', { name: '回到設計' }).click()
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      if (this.name !== 'progress') return get.call(this, key)
      IDBObjectStore.prototype.get = get
      throw new DOMException('broken', 'UnknownError')
    }
  })
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('讀不到織布進度')
  await expect(page.getByRole('button', { name: /開始織/ })).toHaveCount(0)
  await page.getByRole('button', { name: '重試' }).click()
  await expect(pick(page)).toHaveText('10')
})
