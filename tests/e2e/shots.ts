import { execFileSync } from 'node:child_process'
import { test } from '@playwright/test'
import { cellPoint, clickCell, openSample, sampleDraft, saved } from './helpers'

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

/** README 開頭的動畫：逐格修改綁綜，整塊布跟著變。需要 ffmpeg。 */
test('操作動畫', async ({ page }, info) => {
  await page.setViewportSize({ width: 1000, height: 640 })
  await openSample(page, 'point-twill')
  // 截圖不含系統游標，自己畫一個，才看得出點了哪裡。
  await page.evaluate(() => {
    const dot = document.createElement('div')
    dot.style.cssText =
      'position:fixed;z-index:99;width:22px;height:22px;margin:-11px;border-radius:50%;pointer-events:none;' +
      'background:#e0a92e99;border:2px solid #a63a35;box-sizing:border-box'
    document.body.append(dot)
    const move = (e: PointerEvent) => {
      dot.style.left = `${e.clientX}px`
      dot.style.top = `${e.clientY}px`
      dot.style.scale = e.buttons ? '0.6' : '1'
    }
    for (const type of ['pointermove', 'pointerdown', 'pointerup'] as const)
      window.addEventListener(type, move, { capture: true })
  })
  const FPS = 10
  let frame = 0
  const shoot = async (count = 1) => {
    for (let i = 0; i < count; i++)
      await page.screenshot({
        path: info.outputPath(`${String(frame++).padStart(3, '0')}.png`),
        scale: 'css',
      })
  }
  const d = sampleDraft('point-twill')
  const cells = [
    [0, 3],
    [1, 4],
    [2, 5],
    [3, 6],
    [4, 7],
    [5, 0],
    [6, 1],
    [7, 2],
  ]
  let at = { x: 500, y: 420 }
  await page.mouse.move(at.x, at.y)
  await shoot(8)
  for (const [x, y] of cells) {
    const to = await cellPoint(page, d, 'tieup', x, y)
    for (let i = 1; i <= 4; i++) {
      await page.mouse.move(at.x + ((to.x - at.x) * i) / 4, at.y + ((to.y - at.y) * i) / 4)
      await shoot()
    }
    await page.mouse.down()
    await shoot()
    await page.mouse.up()
    await shoot(5)
    at = to
  }
  await shoot(12)
  execFileSync('ffmpeg', [
    ...['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', info.outputPath('%03d.png')],
    ...['-vf', 'split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none'],
    `${dir}/demo.gif`,
  ])
})
