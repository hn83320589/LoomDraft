import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeCloth } from '../../src/core/draft/cloth'
import { padToLoom } from '../../src/core/draft/draft'
import type { ProjectContent } from '../../src/core/project/project'
import { SAMPLES } from '../../src/core/project/samples'
import { readWif, type WifResult } from '../../src/core/wif/read'
import { writeWif } from '../../src/core/wif/write'
import { decodeText } from '../../src/io/decode'
import { picture, randomDraft, toGrid } from '../support/convert'
import { forAll } from '../support/forAll'

const fixture = (name: string) => readFileSync(`tests/fixtures/wif/${name}.wif`, 'utf8')
const META = {
  date: 'December 28, 2026',
  developers: 'https://github.com/hn83320589/LoomDraft',
  version: '1.0.0',
}
const content = (r: WifResult): ProjectContent => {
  if (!r.content) throw new Error(JSON.stringify(r.diagnostics))
  return r.content
}
const cloth = (r: WifResult) => toGrid(computeCloth(content(r).draft))
const colors = (c: ProjectContent) => ({
  warp: [...c.draft.warpColors].map((i) => c.draft.palette[i].rgb),
  weft: [...c.draft.weftColors].map((i) => c.draft.palette[i].rgb),
})

// 由穿綜 1,2,3,4,3,2 與綁綜手算；最下面一行是第 1 緯。
const EXPECTED = toGrid(picture('XX...X', 'X.....', '..XXX.', '.XX.XX', 'XX...X'))
const R = 0xff0000
const G = 0x00ff00
const B = 0x0000ff

describe('WIF 匯入', () => {
  it('標準寫法：布面、紗色、標題、密度都正確，沒有任何警告', () => {
    const r = readWif(fixture('standard'))
    expect(r.diagnostics).toEqual([])
    expect(cloth(r)).toEqual(EXPECTED)
    expect(colors(content(r))).toEqual({ warp: [R, R, B, B, R, R], weft: [G, G, B, G, G] })
    expect(content(r).name).toBe('標準寫法')
    expect(content(r).yarn.endsPerCm).toBe(8)
    expect(content(r).yarn.picksPerCm).toBeCloseTo(20 / 2.54, 4)
  })

  it('LIFTPLAN 寫法得到相同布面', () => {
    const r = readWif(fixture('liftplan'))
    expect(cloth(r)).toEqual(EXPECTED)
    expect(new Set(content(r).draft.treadling).size).toBe(4)
  })

  it('色盤範圍 0–999 會換算成 0–255', () => {
    const c = content(readWif(fixture('range-999')))
    expect(c.draft.palette.map((p) => p.rgb)).toEqual([R, G, (128 << 8) | 255])
  })

  it('色盤下限不是 0 時也正確換算', () => {
    const text = fixture('standard')
      .replace('Range=0,255', 'Range=100,200')
      .replace('1=255,0,0', '1=200,100,150')
      .replace('2=0,255,0', '2=100,200,100')
      .replace('3=0,0,255', '3=100,100,200')
    expect(content(readWif(text)).draft.palette[0].rgb).toBe((255 << 16) | 128)
  })

  it.each(['section-order', 'key-case'])('%s：與標準寫法的內容完全相同', (name) => {
    const a = content(readWif(fixture('standard')))
    const r = readWif(fixture(name))
    expect(r.diagnostics).toEqual([])
    expect({ ...content(r), name: '' }).toEqual({ ...a, name: '' })
  })

  it('缺少選用區段：使用預設值；沒有穿綜的經紗永遠不浮起', () => {
    const r = readWif(fixture('sparse-defaults'))
    expect(cloth(r)).toEqual(EXPECTED.map((row) => [...row.slice(0, 5), false]))
    expect(r.diagnostics.every((d) => d.level === 'warning')).toBe(true)
    expect(r.diagnostics.map((d) => d.section)).toContain('THREADING')
  })

  it('損壞的檔案：不匯入，並一次指出所有區段、鍵與行號', () => {
    const r = readWif(fixture('broken'))
    expect(r.content).toBeNull()
    const errors = r.diagnostics.filter((d) => d.level === 'error').map((d) => [d.section, d.key])
    expect(errors).toEqual([
      ['THREADING', '2'],
      ['THREADING', '4'],
      ['TIEUP', '2'],
      ['TREADLING', '3'],
    ])
    const lines = fixture('broken').split('\n')
    for (const d of r.diagnostics) if (d.line) expect(lines[d.line - 1]).toContain(`${d.key}=`)
  })

  it('沉綜檔案一緯踩兩個踏板：先合併再換算，並提示使用者', () => {
    const r = readWif(fixture('sinking-multi-treadle'))
    expect(cloth(r)).toEqual(toGrid(picture('..XX', '.XX.', 'XX.X', '..XX')))
    expect(r.diagnostics.find((d) => d.section === 'TREADLING')?.message).toContain('2 緯同時踩多個踏板')
    expect(new Set(content(r).draft.treadling).size).toBe(3)
  })

  it('沉綜的 LIFTPLAN 也要反相', () => {
    const r = readWif(fixture('liftplan').replace('Rising Shed=yes', 'Rising Shed=no'))
    expect(cloth(r)).toEqual(EXPECTED.map((row) => row.map((v) => !v)))
  })

  it('沒有寫 Rising Shed：依規格視為沉綜並警告；使用者可以改選升綜', () => {
    const text = fixture('standard').replace('Rising Shed=true\n', '')
    const r = readWif(text)
    expect(r.shed).toEqual({ declared: null, rising: false })
    expect(cloth(r)).toEqual(EXPECTED.map((row) => row.map((v) => !v)))
    expect(r.diagnostics[0].message).toContain('Rising Shed')
    expect(cloth(readWif(text, { risingShed: true }))).toEqual(EXPECTED)
  })

  it('沒有在 [CONTENTS] 宣告的區段視為不存在', () => {
    const r = readWif(fixture('standard').replace('WARP COLORS=true', 'WARP COLORS=false'))
    expect(colors(content(r)).warp).toEqual([R, R, R, R, R, R])
    expect(r.diagnostics.map((d) => d.section)).toEqual(['WARP COLORS'])
  })

  it('宣告了卻找不到：選用區段是警告，必要區段是錯誤', () => {
    const a = readWif(fixture('standard').replace('[TEXT]\nTitle=標準寫法\n', ''))
    expect(a.content).not.toBeNull()
    expect(a.diagnostics).toMatchObject([{ level: 'warning', section: 'TEXT' }])
    const b = readWif(fixture('standard').replace('[THREADING]', '[PRIVATE X Y]'))
    expect(b.content).toBeNull()
    expect(b.diagnostics.some((d) => d.level === 'error' && d.section === 'THREADING')).toBe(true)
  })

  it('同時有踏序與 LIFTPLAN 而且互相矛盾時，採用踏序並警告', () => {
    const text = `${fixture('standard').replace('TREADLING=true', 'TREADLING=true\nLIFTPLAN=true')}\n[LIFTPLAN]\n1=4\n`
    const r = readWif(text)
    expect(cloth(r)).toEqual(EXPECTED)
    expect(r.diagnostics.find((d) => d.section === 'LIFTPLAN')?.message).toContain('不同')
  })

  it('一根經紗穿兩片綜：任一片被帶動就浮起', () => {
    const r = readWif(fixture('standard').replace('[THREADING]\n1=1', '[THREADING]\n1=1,4'))
    expect(cloth(r).map((row) => row[0])).toEqual([true, false, true, true, true])
  })

  it('重複的鍵採用最後一個，顏色錯誤只是警告', () => {
    const r = readWif(
      fixture('standard').replace('2=0,255,0', '2=0,255,0\n2=9,9').replace('3=0,0,255', '3=0,0,300'),
    )
    expect(r.content).not.toBeNull()
    expect(r.diagnostics.map((d) => d.message).join()).toMatch(/最後一個.*不是三個數值.*超出宣告的範圍/)
  })

  it('紗數過大時在配置記憶體之前就拒絕', () => {
    const r = readWif(fixture('standard').replace('Threads=6', 'Threads=999999999999'))
    expect(r.content).toBeNull()
    expect(r.diagnostics).toMatchObject([{ level: 'error', section: 'WARP', key: 'Threads' }])
  })

  it.each(['', 'hello', '[WIF]', '[WIF]\nVersion=1.1\n[CONTENTS]\n', '\0\0\0[['])(
    '不是 WIF 的內容 %j：回報錯誤而不是當掉',
    (text) => {
      const r = readWif(text)
      expect(r.content).toBeNull()
      expect(r.diagnostics.some((d) => d.level === 'error')).toBe(true)
    },
  )

  it('任意截斷標準檔都不會當掉，而且沒有匯入就一定有錯誤訊息', () => {
    const text = fixture('standard')
    for (let n = 0; n < text.length; n += 3) {
      const r = readWif(text.slice(0, n))
      expect(r.content !== null || r.diagnostics.some((d) => d.level === 'error')).toBe(true)
    }
  })
})

describe('WIF 匯出', () => {
  it('500 組隨機專案：匯出再匯入後布面、紗色與設定完全相同', () => {
    forAll(
      500,
      (rng): ProjectContent => {
        const draft = padToLoom(randomDraft(rng, 60, 60, 12, 14))
        const n = (max: number) => Number((rng.next() * max + 0.01).toFixed(rng.int(0, 5))) || 1
        return {
          name: `測試 ${rng.int(0, 99)}`,
          draft: { ...draft, palette: draft.palette.map((c) => ({ ...c, rgb: rng.int(0, 0xffffff) })) },
          floatLimit: rng.int(1, 30),
          yarn: {
            endsPerCm: n(40),
            picksPerCm: n(40),
            warpTakeUp: rng.int(0, 50),
            weftTakeUp: rng.int(0, 50),
            loomWaste: n(3),
            warpNm: n(60),
            weftNm: n(60),
          },
        }
      },
      (p) => {
        const r = readWif(writeWif(p, META))
        expect(r.diagnostics).toEqual([])
        expect(r.content).toEqual(p)
      },
    )
  })

  it('所有範例都能往返', () => {
    for (const s of SAMPLES) expect(readWif(writeWif(s.content, META)).content).toEqual(s.content)
  })

  it('符合規格的必要內容，不含個人信箱', () => {
    const text = writeWif(SAMPLES[1].content, META)
    expect(text).toMatch(/^\[WIF\]\r\nVersion=1\.1\r\nDate=.+\r\nDevelopers=https/)
    expect(text).toContain('Rising Shed=true')
    expect(text).not.toContain('@')
    const declared = [
      ...text
        .split('[CONTENTS]')[1]
        .split('[')[0]
        .matchAll(/^(.+)=true/gm),
    ].map((m) => m[1])
    const present = [...text.matchAll(/^\[(.+)\]/gm)]
      .map((m) => m[1])
      .filter((s) => !['WIF', 'CONTENTS'].includes(s))
    expect(declared.sort()).toEqual(present.sort())
  })

  it('其他軟體改過間距後，密度採用新的間距', () => {
    const text = writeWif(SAMPLES[0].content, META).replace('Spacing=0.125', 'Spacing=0.1')
    expect(content(readWif(text)).yarn.endsPerCm).toBe(10)
  })
})

describe('文字編碼', () => {
  it('非 UTF-8 的檔案仍可匯入，並提出警告', () => {
    const bytes = new Uint8Array([...Buffer.from(fixture('standard').replace('標準寫法', '@@'), 'latin1')])
    const at = Buffer.from(bytes).indexOf('@@')
    bytes.set([0xa5, 0xad], at) // Big5 的「平」
    const { text, warning } = decodeText(bytes)
    expect(warning).toContain('Big5')
    expect(content(readWif(text)).name).toBe('平')
    expect(cloth(readWif(text))).toEqual(EXPECTED)
  })

  it('UTF-8、含 BOM 與 UTF-16 都不需要警告', () => {
    const text = fixture('standard')
    for (const bytes of [
      Buffer.from(text),
      Buffer.from(`\uFEFF${text}`),
      Buffer.from(`\uFEFF${text}`, 'utf16le'),
    ]) {
      const r = decodeText(new Uint8Array(bytes))
      expect(r.warning).toBeUndefined()
      expect(content(readWif(r.text)).name).toBe('標準寫法')
    }
  })
})
