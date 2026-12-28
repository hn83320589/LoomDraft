import { expect, type Locator, type Page, test } from '@playwright/test'
import { openSample, saved } from './helpers'

declare global {
  interface Window {
    /** 目前還沒釋放的螢幕常亮鎖。 */
    held: Set<EventTarget>
    dropLocks: () => void
  }
}

const notice = (page: Page) => page.getByTestId('wake-lock')
const pick = (page: Page) => page.getByTestId('pick')
const held = (page: Page) => expect.poll(() => page.evaluate(() => window.held.size))

/**
 * 依 Safari 的規則模擬：頁面載入後還沒有點擊或按鍵時拒絕，頁面隱藏時拒絕，釋放後不能重用。
 * Playwright 的 WebKit 不檢查點擊，無頭 Chromium 一律拒絕，都測不到實機的行為。
 */
async function fakeWakeLock(page: Page) {
  await page.addInitScript(() => {
    let touched = false
    for (const type of ['pointerdown', 'keydown'])
      window.addEventListener(type, () => (touched = true), { capture: true })
    window.held = new Set()
    class Sentinel extends EventTarget {
      released = false
      async release() {
        if (this.released) return
        this.released = true
        window.held.delete(this)
        this.dispatchEvent(new Event('release'))
      }
    }
    window.dropLocks = () => {
      for (const lock of [...window.held]) void (lock as Sentinel).release()
    }
    const request = async () => {
      if (!touched || document.visibilityState !== 'visible')
        throw new DOMException('Permission was denied', 'NotAllowedError')
      const lock = new Sentinel()
      window.held.add(lock)
      return lock
    }
    Object.defineProperty(navigator, 'wakeLock', { value: { request } })
  })
}

async function startWeaving(page: Page) {
  await openSample(page, 'twill')
  await saved(page)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await page.getByRole('button', { name: /開始織/ }).click()
  await expect(pick(page)).toHaveText('1')
}

test('織布模式期間螢幕保持常亮，離開後釋放', async ({ page }) => {
  await fakeWakeLock(page)
  await openSample(page, 'twill')
  await saved(page)
  await held(page).toBe(0)
  await page.getByRole('link', { name: '織布', exact: true }).click()
  // 穿綜時雙手也沒空碰螢幕，準備畫面就要常亮。
  await expect(page.getByRole('button', { name: /開始織/ })).toBeVisible()
  await held(page).toBe(1)
  await page.getByRole('button', { name: /開始織/ }).click()
  await page.getByRole('button', { name: '下一緯' }).click()
  await expect(pick(page)).toHaveText('2')
  await held(page).toBe(1)
  await expect(notice(page)).toHaveCount(0)
  await page.getByRole('link', { name: '回到設計' }).click()
  await held(page).toBe(0)
})

test('切到別的 App 再回來，自動恢復常亮', async ({ page }) => {
  await fakeWakeLock(page)
  await startWeaving(page)
  await held(page).toBe(1)
  const show = (state: string) =>
    page.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
      if (state === 'hidden') window.dropLocks()
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  await show('hidden')
  await held(page).toBe(0)
  await show('visible')
  await held(page).toBe(1)
  await expect(notice(page)).toHaveCount(0)
})

test('重新整理後瀏覽器要求先點擊：提示使用者，按下一緯就恢復', async ({ page }) => {
  await fakeWakeLock(page)
  await startWeaving(page)
  await page.reload()
  await expect(notice(page)).toContainText('點一下畫面')
  await held(page).toBe(0)
  await page.getByRole('button', { name: '下一緯' }).click()
  await expect(pick(page)).toHaveText('2')
  await held(page).toBe(1)
  await expect(notice(page)).toHaveCount(0)
})

test('系統中途收回常亮時提示，踩藍牙踏板也會恢復', async ({ page }) => {
  await fakeWakeLock(page)
  await startWeaving(page)
  await held(page).toBe(1)
  await page.evaluate(() => window.dropLocks())
  await expect(notice(page)).toContainText('螢幕可能會自動變暗')
  await page.keyboard.press('PageDown')
  await expect(pick(page)).toHaveText('2')
  await held(page).toBe(1)
  await expect(notice(page)).toHaveCount(0)
})

test('瀏覽器不支援時說明替代做法，織布不受影響', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { value: undefined }))
  await startWeaving(page)
  await expect(notice(page)).toContainText('不支援螢幕常亮')
  await page.getByRole('button', { name: '下一緯' }).click()
  await expect(pick(page)).toHaveText('2')
})

test('真實瀏覽器核准時，不顯示提示', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['screen-wake-lock'])
  await page.addInitScript(() => {
    // WebKit 會回收 navigator.wakeLock 再重建，直接改它的屬性會消失，所以改在 prototype。
    const real = WakeLock.prototype.request
    window.held = new Set()
    WakeLock.prototype.request = async function (type) {
      const lock = await real.call(this, type)
      window.held.add(lock)
      lock.addEventListener('release', () => window.held.delete(lock))
      return lock
    }
  })
  await startWeaving(page)
  await held(page).toBe(1)
  await expect(notice(page)).toHaveCount(0)
  await page.getByRole('link', { name: '回到設計' }).click()
  await held(page).toBe(0)
})

test('手機尺寸也看得到完整的提示，而且不會把下一緯擠出畫面', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { value: undefined }))
  await openSample(page, 'houndstooth')
  await saved(page)
  await page.setViewportSize({ width: 390, height: 780 })
  await page.getByRole('link', { name: '織布', exact: true }).click()
  await expect(notice(page)).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: /開始織/ }).click()
  await expect(pick(page)).toHaveText('1')
  for (const item of [
    notice(page),
    page.getByRole('button', { name: '下一緯' }),
    page.getByTestId('treadle'),
    page.getByTestId('upcoming'),
  ])
    await expect(item).toBeInViewport({ ratio: 1 })
  // 提示列佔掉高度後，踏板與緯紗要縮小，不能疊到上下的內容。
  const box = async (l: Locator) => (await l.boundingBox())!
  const above = await box(page.getByRole('progressbar'))
  const below = await box(page.getByTestId('upcoming'))
  for (const part of [page.getByTestId('treadle').locator('..'), page.getByTestId('yarn-now')]) {
    const b = await box(part)
    expect(b.y).toBeGreaterThanOrEqual(above.y + above.height)
    expect(b.y + b.height).toBeLessThanOrEqual(below.y)
  }
})
