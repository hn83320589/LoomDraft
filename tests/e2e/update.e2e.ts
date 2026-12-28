import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { expect, test } from '@playwright/test'

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}

/** 提供正式建置的內容；換到第二版後，所有程式檔改名，舊檔案不再存在，與重新部署相同。 */
function site() {
  let release = 'v1'
  const names = readdirSync('dist', { recursive: true, encoding: 'utf8' }).filter((f) => extname(f))
  const rename = (s: string) => (release === 'v1' ? s : s.replace(/-[\w-]{8}\.(js|css)/g, `-${release}.$1`))
  const server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://x').pathname.replace(/^\/LoomDraft\//, '') || 'index.html'
    const name = names.find((f) => rename(f) === path)
    if (!name) return response.writeHead(404).end()
    const type = TYPES[extname(name)]
    let body: string | Buffer = readFileSync(`dist/${name}`)
    if (!type.startsWith('image')) body = rename(body.toString())
    if (name === 'sw.js') body = body.toString().replace(/VERSION = '\w+'/, `VERSION = '${release}'`)
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(body)
  })
  return {
    deploy: () => {
      release = 'v2'
    },
    start: () =>
      new Promise<number>((r) => server.listen(0, () => r((server.address() as AddressInfo).port))),
    stop: () => server.close(),
  }
}

test('部署新版後可以更新；還開著舊版的分頁仍能正常使用', async ({ page, context }) => {
  const s = site()
  const url = `http://localhost:${await s.start()}/LoomDraft/`
  try {
    await page.goto(url)
    await page.evaluate(() => navigator.serviceWorker.ready)
    const old = await context.newPage()
    await old.goto(url)
    s.deploy()
    await page.reload()
    await page.getByRole('button', { name: '更新' }).click()
    await expect(page.locator('script[type=module]')).toHaveAttribute('src', /-v2\.js$/)

    await old.getByRole('region', { name: '範例' }).getByRole('button', { name: '千鳥格' }).first().click()
    await expect(old.getByTestId('check-status')).toHaveText('不會散開　浮線正常')
  } finally {
    s.stop()
  }
})
