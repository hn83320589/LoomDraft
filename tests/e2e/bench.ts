import { writeFile } from 'node:fs/promises'
import { cpus, release, totalmem } from 'node:os'
import { expect, type Page, test } from '@playwright/test'
import { fromJson, toJson } from '../../src/core/project/json'
import { blankContent } from '../../src/core/project/samples'
import { Rng } from '../support/random'
import { cellPoint } from './helpers'

const WARPS = 1000
const PICKS = 3000
const ROUNDS = 40

/** 8 片綜 × 10 踏板全部用到的隨機設計，浮線數量遠多於一般圖案，屬於較慢的情況。 */
function bigProject() {
  const rng = new Rng(20261228)
  const base = blankContent('效能量測', WARPS, PICKS)
  const draft = {
    ...base.draft,
    threading: Uint16Array.from({ length: WARPS }, () => rng.int(0, 7)),
    treadling: Uint16Array.from({ length: PICKS }, () => rng.int(0, 9)),
  }
  const json = JSON.parse(toJson({ ...base, draft }))
  json.tieup = Array.from({ length: 10 }, () => [1, 2, 3, 4, 5, 6, 7, 8].filter(() => rng.bool()))
  return JSON.stringify(json)
}

const sorted = (a: number[]) => [...a].sort((x, y) => x - y)
const at = (a: number[], q: number) => sorted(a)[Math.min(a.length - 1, Math.floor(a.length * q))]
const stats = (a: number[]) => ({ median: at(a, 0.5), p95: at(a, 0.95), max: Math.max(...a) })

async function open(page: Page) {
  await page.goto('./')
  await page.getByLabel('選擇要匯入的檔案').setInputFiles({
    name: 'big.json',
    mimeType: 'application/json',
    buffer: Buffer.from(bigProject()),
  })
  await expect(page.getByTestId('check-status')).toHaveText(/浮線/, { timeout: 10_000 })
}

test('1,000 × 3,000 的編輯、檢查與平移', async ({ page, browser }) => {
  test.setTimeout(90_000)
  await open(page)
  const loaded = fromJson(bigProject())
  if (!loaded.ok) throw new Error(loaded.error)
  const tie = await cellPoint(page, loaded.content.draft, 'tieup', 4, 3)
  // 布面緊鄰綁綜的左側；全覽時布面靠右，這裡在兩種檢視都看得到布面。
  const right = (await cellPoint(page, loaded.content.draft, 'tieup', 0, 0)).x - 30

  const result: Record<string, unknown> = {}
  for (const view of ['可編輯大小', '全覽'] as const) {
    if (view === '全覽') await page.getByRole('button', { name: '全覽' }).click()
    result[view] = await page.evaluate(
      async ({ tie, right, rounds }) => {
        const canvas = document.querySelector<HTMLCanvasElement>('.editor-canvas')!
        const status = document.querySelector('[data-testid=check-status]')!
        const box = canvas.getBoundingClientRect()
        const frame = () => new Promise<number>((r) => requestAnimationFrame(r))
        const fire = (type: string, x: number, y: number) =>
          canvas.dispatchEvent(
            new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, bubbles: true }),
          )
        const left = (right - box.left) * devicePixelRatio - 400
        const probe = document.createElement('canvas')
        probe.width = 400
        probe.height = 400
        const pctx = probe.getContext('2d', { willReadFrequently: true })!
        /** 布面右側中段的像素雜湊，用來確認畫面真的更新了。 */
        const look = () => {
          pctx.drawImage(canvas, left, canvas.height / 2, 400, 400, 0, 0, 400, 400)
          let h = 0
          for (const v of new Uint32Array(pctx.getImageData(0, 0, 400, 400).data.buffer))
            h = (Math.imul(h, 31) + v) | 0
          return h
        }
        // 合成事件沒有真正的指標可以擷取。
        canvas.setPointerCapture = () => {}
        const settled = async () => {
          while (status.textContent === '檢查中…') await frame()
        }

        const edit: number[] = []
        const check: number[] = []
        let unchanged = 0
        for (let i = 0; i < rounds; i++) {
          await settled()
          await frame()
          const before = look()
          const start = performance.now()
          fire('pointerdown', tie.x, tie.y)
          fire('pointerup', tie.x, tie.y)
          await frame()
          // 產品的繪製排在同一幀、比這個回呼更早，讀回像素會等到繪製真正完成。
          const after = look()
          edit.push(performance.now() - start)
          if (after === before) unchanged++
          while (status.textContent !== '檢查中…' && performance.now() - start < 200) await frame()
          await settled()
          check.push(performance.now() - start)
        }

        // 檢查不斷重新執行時平移：記錄每一幀的間隔。
        const frames: number[] = []
        let checking = 0
        let moved = 0
        const cx = right - 100
        const cy = box.bottom - 200
        let last = await frame()
        for (let i = 0; i < 180; i++) {
          if (i % 6 === 0) {
            fire('pointerdown', tie.x, tie.y)
            fire('pointerup', tie.x, tie.y)
          }
          const before = look()
          const dy = Math.floor(i / 30) % 2 === 0 ? -24 : 24
          canvas.dispatchEvent(
            new WheelEvent('wheel', {
              deltaY: dy,
              clientX: cx,
              clientY: cy,
              bubbles: true,
              cancelable: true,
            }),
          )
          const now = await frame()
          if (look() !== before) moved++
          if (status.textContent === '檢查中…') checking++
          frames.push(now - last)
          last = now
        }
        return { edit, check, unchanged, frames, moved, checking }
      },
      { tie, right, rounds: ROUNDS },
    )
  }

  const report = {
    machine: `${cpus()[0].model}，${Math.round(totalmem() / 2 ** 30)} GB，${process.platform} ${release()}`,
    browser: `Chromium ${browser.version()}，1440×900，像素比 2`,
    size: `${WARPS} 經 × ${PICKS} 緯`,
    results: Object.fromEntries(
      Object.entries(
        result as Record<
          string,
          {
            edit: number[]
            check: number[]
            unchanged: number
            frames: number[]
            moved: number
            checking: number
          }
        >,
      ).map(([view, r]) => [
        view,
        {
          edit: stats(r.edit),
          check: stats(r.check),
          frame: stats(r.frames),
          unchanged: r.unchanged,
          moved: r.moved,
          checking: r.checking,
          panFrames: r.frames.length,
        },
      ]),
    ),
  }
  console.log(JSON.stringify(report, null, 2))
  if (process.env.BENCH_OUT) await writeFile(process.env.BENCH_OUT, JSON.stringify(report, null, 2))
  for (const r of Object.values(report.results)) {
    expect(r.unchanged).toBe(0)
    expect(r.edit.p95).toBeLessThan(50)
    expect(r.check.max).toBeLessThan(1000)
  }
  // 全覽時整塊布都在畫面上，沒有可以平移的範圍，所以只要求可編輯大小。
  expect(report.results.可編輯大小.moved).toBe(report.results.可編輯大小.panFrames)
  expect(report.results.可編輯大小.frame.p95).toBeLessThan(34)
})
