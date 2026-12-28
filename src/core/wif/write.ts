import { tieupToLists } from '../draft/draft'
import { cleanName, type ProjectContent } from '../project/project'
import { PRIVATE_SECTION } from './shared'

export interface WifMeta {
  /** 例如「December 28, 2026」。由呼叫端提供，核心不讀取時鐘。 */
  readonly date: string
  /** 規格要求的聯絡方式；使用專案網址，不寫個人信箱。 */
  readonly developers: string
  readonly version: string
}

/**
 * 匯出 WIF 1.1。編輯器的打勾就是「經紗浮在正面」，等同升綜的寫法，
 * 所以一律寫 Rising Shed=true，其他軟體開啟時布面才會相同。
 */
export function writeWif(p: ProjectContent, meta: WifMeta): string {
  const d = p.draft
  const y = p.yarn
  const oneBased = (values: ArrayLike<number>) => Array.from(values, (v, i) => `${i + 1}=${v + 1}`)
  const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ')
  const data: [string, string[]][] = [
    ['COLOR PALETTE', [`Entries=${d.palette.length}`, 'Range=0,255']],
    ['TEXT', [`Title=${cleanName(p.name)}`]],
    ['WEAVING', [`Shafts=${d.shaftCount}`, `Treadles=${d.tieup.length}`, 'Rising Shed=true']],
    ['WARP', thread(d.threading.length, d.warpColors[0], y.endsPerCm)],
    ['WEFT', thread(d.treadling.length, d.weftColors[0], y.picksPerCm)],
    [
      'COLOR TABLE',
      d.palette.map((c, i) => `${i + 1}=${(c.rgb >> 16) & 255},${(c.rgb >> 8) & 255},${c.rgb & 255}`),
    ],
    ['THREADING', oneBased(d.threading)],
    [
      'TIEUP',
      tieupToLists(d).flatMap((s, t) => (s.length ? [`${t + 1}=${s.map((v) => v + 1).join(',')}`] : [])),
    ],
    ['TREADLING', oneBased(d.treadling)],
    ['WARP COLORS', oneBased(d.warpColors)],
    ['WEFT COLORS', oneBased(d.weftColors)],
    [
      PRIVATE_SECTION,
      [
        `Ends Per Cm=${y.endsPerCm}`,
        `Picks Per Cm=${y.picksPerCm}`,
        `Warp Take Up=${y.warpTakeUp}`,
        `Weft Take Up=${y.weftTakeUp}`,
        `Loom Waste=${y.loomWaste}`,
        `Warp Nm=${y.warpNm}`,
        `Weft Nm=${y.weftNm}`,
        `Float Limit=${p.floatLimit}`,
        ...d.palette.map((c, i) => `Color Name ${i + 1}=${oneLine(c.name)}`),
      ],
    ],
  ]
  const sections: [string, string[]][] = [
    [
      'WIF',
      [
        'Version=1.1',
        `Date=${meta.date}`,
        `Developers=${meta.developers}`,
        'Source Program=LoomDraft',
        `Source Version=${meta.version}`,
      ],
    ],
    ['CONTENTS', data.map(([name]) => `${name}=true`)],
    ...data,
  ]
  return sections.map(([name, lines]) => [`[${name}]`, ...lines, ''].join('\r\n')).join('\r\n')
}

function thread(count: number, color: number, perCm: number): string[] {
  return [
    `Threads=${count}`,
    `Color=${color + 1}`,
    'Units=Centimeters',
    `Spacing=${Number((1 / perCm).toPrecision(8))}`,
  ]
}
