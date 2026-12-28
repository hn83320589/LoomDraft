import { expect, it } from 'vitest'
import { forAll } from '../support/forAll'
import type { Rng } from '../support/random'

const generate = (r: Rng) => r.int(0, 999)

it('性質測試失敗時印出種子與案例，照著重跑會得到同一個輸入', () => {
  let failing = -1
  let message = ''
  try {
    forAll(
      1000,
      generate,
      (v) => {
        if (v % 97 === 5) {
          failing = v
          throw new Error('故意失敗')
        }
      },
      {},
    )
  } catch (e) {
    message = (e as Error).message
  }
  const [, seed, index] = /LOOM_SEED=(\d+) LOOM_CASE=(\d+)/.exec(message)!
  const seen: number[] = []
  forAll(1000, generate, (v) => seen.push(v), { LOOM_SEED: seed, LOOM_CASE: index })
  expect(seen).toEqual([failing])
})
