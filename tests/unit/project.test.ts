import { describe, expect, it } from 'vitest'
import { findFloats } from '../../src/core/analyze/floats'
import { findLiftable } from '../../src/core/analyze/layers'
import { minimumFor } from '../../src/core/derive/derive'
import { computeCloth } from '../../src/core/draft/cloth'
import { padToLoom } from '../../src/core/draft/draft'
import { MAX_PICKS } from '../../src/core/draft/types'
import { buildWeavingPlan } from '../../src/core/loom/plan'
import { fromJson, toJson } from '../../src/core/project/json'
import { cleanName, contentOf } from '../../src/core/project/project'
import { SAMPLES } from '../../src/core/project/samples'
import { randomDraft } from '../support/convert'
import { forAll } from '../support/forAll'

interface RawProject {
  [key: string]: unknown
  version: number
  threading: number[]
  treadling: number[]
  tieup: number[][]
  warpColors: number[]
  palette: { color: string }[]
  yarn?: { warpTakeUp: number }
}

const twill = SAMPLES.find((s) => s.id === 'twill')!.content

describe('JSON 專案檔', () => {
  it('300 個隨機專案往返後完全相同', () => {
    forAll(
      300,
      (r) => contentOf(`專案 ${r.int(0, 99)}`, padToLoom(randomDraft(r, 60, 60, 12, 14))),
      (p) => expect(fromJson(toJson(p))).toEqual({ ok: true, content: p, progress: undefined }),
    )
  })

  it('織布進度會一起帶走', () => {
    const progress = { pick: 17, planPrint: 'a', wovenPrint: 'b' }
    expect(fromJson(toJson(twill, progress))).toMatchObject({ ok: true, progress })
    expect(JSON.parse(toJson(twill, progress)).pick).toBe(18)
  })

  it('設計改短後，進度超過總緯數的檔案仍能匯入，由織布模式提示', () => {
    const progress = { pick: 60, planPrint: 'a', wovenPrint: 'b' }
    expect(fromJson(toJson(twill, progress))).toMatchObject({ ok: true, progress })
  })

  it('最大的布織完之後，匯出的檔案仍能匯入', () => {
    const progress = { pick: MAX_PICKS, planPrint: 'a', wovenPrint: 'a' }
    expect(fromJson(toJson(twill, progress))).toMatchObject({ ok: true, progress })
  })

  it('只有緯數、沒有指紋的檔案也能匯入', () => {
    const o = JSON.parse(toJson(twill))
    expect(fromJson(JSON.stringify({ ...o, pick: 3 }))).toMatchObject({
      progress: { pick: 2, planPrint: '', wovenPrint: '' },
    })
  })

  it('任意截斷的檔案都被拒絕並說明原因', () => {
    const text = toJson(twill)
    for (let n = 0; n < text.length; n += 7) {
      const r = fromJson(text.slice(0, n))
      expect(!r.ok && r.error.length > 0).toBe(true)
    }
  })

  const edit = (change: (o: RawProject) => void) => {
    const o = JSON.parse(toJson(twill))
    change(o)
    const r = fromJson(JSON.stringify(o))
    return r.ok ? '' : r.error
  }
  it.each<[string, (o: RawProject) => void, string]>([
    [
      '其他格式',
      (o) => {
        o.format = 'x'
      },
      '不是 LoomDraft',
    ],
    [
      '較新的版本',
      (o) => {
        o.version = 9
      },
      '版本 9',
    ],
    [
      '綜框越界',
      (o) => {
        o.threading[3] = 99
      },
      'threading[4]',
    ],
    [
      '踏板越界',
      (o) => {
        o.treadling[0] = 0
      },
      'treadling[1]',
    ],
    [
      '綁綜越界',
      (o) => {
        o.tieup[1] = [1.5]
      },
      'tieup[2]',
    ],
    [
      '紗色數量不符',
      (o) => {
        o.warpColors.pop()
      },
      'warpColors',
    ],
    [
      '顏色格式錯誤',
      (o) => {
        o.palette[0].color = 'red'
      },
      'palette[1].color',
    ],
    [
      '縮率超過 50',
      (o) => {
        o.yarn = { ...o.yarn, warpTakeUp: 51 }
      },
      'yarn.warpTakeUp',
    ],
    [
      '缺少用紗設定',
      (o) => {
        delete o.yarn
      },
      'yarn',
    ],
    [
      '進度不是有效的緯數',
      (o) => {
        o.pick = 0
      },
      'pick',
    ],
    [
      '沒有緯紗',
      (o) => {
        o.treadling = []
      },
      'treadling',
    ],
  ])('%s：拒絕並指出位置', (_name, change, expected) => {
    expect(edit(change)).toContain(expected)
  })

  it('名稱會整理空白並限制長度', () => {
    expect(cleanName('  千鳥格 \n 圍巾 ')).toBe('千鳥格 圍巾')
    expect(cleanName('   ')).toBe('未命名')
    expect(cleanName('長'.repeat(200))).toHaveLength(80)
  })
})

describe('內建範例', () => {
  it('至少 6 個，全部都能在工作室的織機上織', () => {
    expect(SAMPLES.length).toBeGreaterThanOrEqual(6)
    for (const s of SAMPLES) expect(buildWeavingPlan(s.content.draft).ok).toBe(true)
  })

  it.each(SAMPLES.map((s) => [s.content.name, s] as const))('%s：分層與浮線符合名稱', (_name, s) => {
    const cloth = computeCloth(s.content.draft)
    expect(findLiftable(cloth) !== null).toBe(s.id === 'double')
    expect(findFloats(cloth, s.content.floatLimit).total > 0).toBe(s.id === 'long-floats')
  })

  it.each([
    ['plain', 2, 2],
    ['twill', 4, 4],
    ['satin', 5, 5],
    ['houndstooth', 4, 4],
  ])('%s 需要 %i 片綜、%i 個踏板', (id, shafts, treadles) => {
    const cloth = computeCloth(SAMPLES.find((s) => s.id === id)!.content.draft)
    expect(minimumFor(cloth)).toEqual({ shafts, treadles })
  })

  it('雙層布掀起的是其中一整層', () => {
    const set = findLiftable(computeCloth(SAMPLES.find((s) => s.id === 'double')!.content.draft))!
    expect(set.warps).toEqual(Array.from({ length: 24 }, (_, i) => i * 2))
    expect(set.picks).toEqual(Array.from({ length: 24 }, (_, i) => i * 2))
  })
})

it('山形斜紋確實用滿 8 片綜，化簡不會更少', () => {
  const cloth = computeCloth(SAMPLES.find((s) => s.id === 'point-twill')!.content.draft)
  expect(minimumFor(cloth)).toEqual({ shafts: 8, treadles: 8 })
})
