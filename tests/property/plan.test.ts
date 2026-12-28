import { describe, expect, it } from 'vitest'
import { computeCloth } from '../../src/core/draft/cloth'
import { withTie } from '../../src/core/draft/draft'
import type { Draft } from '../../src/core/draft/types'
import { loomFit } from '../../src/core/loom/fit'
import { buildWeavingPlan, planFingerprint, type WeavingPlan } from '../../src/core/loom/plan'
import { weaveOnSinkingLoom } from '../reference/reference'
import { draftOf, randomDraft, toGrid } from '../support/convert'
import { forAll } from '../support/forAll'

const planOf = (d: Draft): WeavingPlan => {
  const r = buildWeavingPlan(d)
  if (!r.ok) throw new Error(r.problems.join())
  return r.plan
}
const sheetOf = (plan: WeavingPlan) => ({
  threading: plan.threading.map((t) => t.shaft),
  tie: new Map(plan.treadles.map((t) => [t.treadle, [...t.tie]])),
  steps: plan.picks.map((p) => p.treadle),
})
const TWILL = draftOf(
  [0, 1, 2, 3],
  [
    [0, 1],
    [1, 2],
    [2, 3],
    [0, 3],
  ],
  [0, 1, 2, 3],
  4,
)

describe('織布單', () => {
  it('照織布單在沉綜織機上織，布面與畫面正面逐格相同（1,500 組）', () => {
    forAll(
      1500,
      (r) => randomDraft(r),
      (d) => expect(weaveOnSinkingLoom(sheetOf(planOf(d)))).toEqual(toGrid(computeCloth(d))),
    )
  })

  it('2/2 斜紋：編輯器打勾 1、2 的踏板，織布單寫的是綁 3、4', () => {
    expect(planOf(TWILL).treadles).toEqual([
      { treadle: 1, tie: [3, 4] },
      { treadle: 2, tie: [1, 4] },
      { treadle: 3, tie: [1, 2] },
      { treadle: 4, tie: [2, 3] },
    ])
  })

  it('全部經紗都浮起的踏板不綁任何綜框，仍要列出', () => {
    const plan = planOf(draftOf([0, 1], [[0, 1], []], [0, 1], 2))
    expect(plan.treadles).toEqual([
      { treadle: 1, tie: [] },
      { treadle: 2, tie: [1, 2] },
    ])
  })

  it('沒有穿經紗的綜框另外列出，不要求老師綁', () => {
    const plan = planOf(draftOf([0, 2], [[0]], [0], 8))
    expect(plan.usedShafts).toEqual([1, 3])
    expect(plan.unusedShafts).toEqual([2, 4, 5, 6, 7, 8])
    expect(plan.treadles[0].tie).toEqual([3])
  })

  it('超過 8 片或 10 踏板時不產生織布單，並說明需要多少', () => {
    const nine = Array.from({ length: 9 }, (_, i) => i)
    const r = buildWeavingPlan(
      draftOf(
        nine,
        nine.map((i) => [i]),
        nine,
        9,
      ),
    )
    expect(r).toEqual({ ok: false, problems: ['需要 9 片綜，織機只有 8 片。'] })
  })

  it('片數夠但編號超過織機時，提示重新編號', () => {
    const r = buildWeavingPlan(draftOf([0, 11], [[0]], [0], 12))
    expect(r.ok).toBe(false)
    expect(!r.ok && r.problems[0]).toContain('化簡')
    // 織布單要求化簡時，編輯器必須提供化簡，否則使用者無路可走。
    expect(loomFit(draftOf([0, 11], [[0]], [0], 12)).renumber).toBe(true)
    expect(loomFit(TWILL).renumber).toBe(false)
  })

  it('指紋只反映指定緯數以內的內容', () => {
    const a = planOf(TWILL)
    const b = planOf(withTie(TWILL, 3, 1, true))
    expect(planFingerprint(a)).not.toBe(planFingerprint(b))
    expect(planFingerprint(a, 3)).toBe(planFingerprint(b, 3))
    expect(planFingerprint(a, 2)).not.toBe(planFingerprint(a, 3))
  })
})
