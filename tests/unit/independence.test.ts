import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const importsIn = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .flatMap((f) =>
      [...readFileSync(`${dir}/${f}`, 'utf8').matchAll(/from '([^']+)'/g)].map((m) => ({
        file: f,
        from: m[1],
      })),
    )

it('參考實作不引用任何產品程式碼', () => {
  expect(importsIn('tests/reference')).toEqual([])
})

it('運算核心只引用自己目錄內的檔案', () => {
  const outside = importsIn('src/core').filter(({ file, from }) => {
    const up = from.split('/').filter((s) => s === '..').length
    return !from.startsWith('.') || up >= file.split('/').length
  })
  expect(outside).toEqual([])
})
