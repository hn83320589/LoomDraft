import { test } from '@playwright/test'
import { clickCell, openSample, sampleDraft, saved } from './helpers'

const dir = process.env.SHOTS_DIR ?? 'docs/screenshots'

test('編輯器', async ({ page }) => {
  await openSample(page, 'point-twill')
  await clickCell(page, sampleDraft('point-twill'), 'tieup', 8, 0)
  await saved(page)
  await page.screenshot({ path: `${dir}/editor.png` })
})

test('浮線檢查', async ({ page }) => {
  await openSample(page, 'long-floats')
  await page.getByRole('button', { name: '下一條' }).click()
  await page.screenshot({ path: `${dir}/check-floats.png` })
})

test('分層檢查', async ({ page }) => {
  await openSample(page, 'double')
  await page.screenshot({ path: `${dir}/check-layers.png` })
})

test('配色布面', async ({ page }) => {
  await openSample(page, 'houndstooth')
  await page.getByRole('button', { name: '配色' }).click()
  await page.getByRole('tab', { name: '紗色' }).click()
  await page.screenshot({ path: `${dir}/color.png` })
})

test('織布模式', async ({ page, context }) => {
  await context.grantPermissions(['screen-wake-lock'])
  await openSample(page, 'houndstooth')
  await saved(page)
  await page.getByRole('link', { name: '織布' }).click()
  await page.screenshot({ path: `${dir}/weave-prepare.png` })
  await page.getByRole('button', { name: /開始織/ }).click()
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: '下一緯' }).click()
  await page.getByTestId('pick').getByText('7').waitFor()
  await page.screenshot({ path: `${dir}/weave.png` })
})

test('首頁', async ({ page }) => {
  await openSample(page, 'houndstooth')
  await saved(page)
  await page.getByRole('link', { name: '專案' }).click()
  await page.getByText('尚未備份').waitFor()
  await page.screenshot({ path: `${dir}/home.png` })
})
