import { padToLoom, tieupFromLists, tieupToLists } from '../draft/draft'
import { MAX_PICKS, MAX_WARPS } from '../draft/types'
import { validateYarn, type YarnParams } from '../yarn/yarn'
import { cleanName, type ProgressMark, type ProjectContent, toHex } from './project'

const FORMAT = 'loomdraft'
const VERSION = 1
const MAX_COLORS = 65535

/** 專案檔。織布進度一併帶走，換到平板可以接著織。編號從 1 開始，方便人工檢視。 */
export function toJson(p: ProjectContent, progress?: ProgressMark): string {
  const d = p.draft
  const plus = (a: ArrayLike<number>) => Array.from(a, (v) => v + 1)
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    name: p.name,
    floatLimit: p.floatLimit,
    yarn: p.yarn,
    palette: d.palette.map((c) => ({ name: c.name, color: toHex(c.rgb) })),
    shafts: d.shaftCount,
    threading: plus(d.threading),
    tieup: tieupToLists(d).map(plus),
    treadling: plus(d.treadling),
    warpColors: plus(d.warpColors),
    weftColors: plus(d.weftColors),
    ...(progress && {
      pick: progress.pick + 1,
      planPrint: progress.planPrint,
      wovenPrint: progress.wovenPrint,
    }),
  })
}

export type JsonResult =
  { ok: true; content: ProjectContent; progress: ProgressMark | undefined } | { ok: false; error: string }

class Invalid extends Error {}

const fail = (path: string, message: string): never => {
  throw new Invalid(`「${path}」${message}`)
}

function integer(v: unknown, path: string, min: number, max: number): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
    ? v
    : fail(path, `必須是 ${min} 到 ${max} 的整數`)
}

function list(v: unknown, path: string, min: number, max: number): unknown[] {
  if (!Array.isArray(v)) return fail(path, '必須是清單')
  return v.length >= min && v.length <= max ? v : fail(path, `必須有 ${min} 到 ${max} 個項目`)
}

const record = (v: unknown, path: string): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : fail(path, '必須是物件')

const text = (v: unknown, path: string): string => (typeof v === 'string' ? v : fail(path, '必須是文字'))

function indices(v: unknown, path: string, length: [number, number], max: number): number[] {
  return list(v, path, ...length).map((n, i) => integer(n, `${path}[${i + 1}]`, 1, max) - 1)
}

export function fromJson(source: string): JsonResult {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    return { ok: false, error: '檔案不是完整的 JSON，可能被截斷或損壞。' }
  }
  try {
    const o = record(raw, '檔案內容')
    if (o.format !== FORMAT) return { ok: false, error: '這不是 LoomDraft 專案檔。' }
    if (typeof o.version === 'number' && o.version > VERSION)
      return { ok: false, error: `專案檔版本 ${o.version} 比目前程式新，請先更新 LoomDraft。` }
    integer(o.version, 'version', 1, VERSION)

    const palette = list(o.palette, 'palette', 1, MAX_COLORS).map((c, i) => {
      const entry = record(c, `palette[${i + 1}]`)
      const hex = text(entry.color, `palette[${i + 1}].color`)
      if (!/^#[0-9a-f]{6}$/i.test(hex)) fail(`palette[${i + 1}].color`, '必須是 #RRGGBB')
      return { name: text(entry.name, `palette[${i + 1}].name`), rgb: Number.parseInt(hex.slice(1), 16) }
    })
    const shaftCount = integer(o.shafts, 'shafts', 1, MAX_WARPS)
    const threading = indices(o.threading, 'threading', [1, MAX_WARPS], shaftCount)
    const ties = list(o.tieup, 'tieup', 1, MAX_PICKS).map((t, i) =>
      indices(t, `tieup[${i + 1}]`, [0, shaftCount], shaftCount),
    )
    const treadling = indices(o.treadling, 'treadling', [1, MAX_PICKS], ties.length)
    const warps = threading.length
    const picks = treadling.length
    const yarnRaw = record(o.yarn, 'yarn')
    const yarn = Object.fromEntries(
      (['endsPerCm', 'picksPerCm', 'warpTakeUp', 'weftTakeUp', 'loomWaste', 'warpNm', 'weftNm'] as const).map(
        (k) => [k, typeof yarnRaw[k] === 'number' ? yarnRaw[k] : fail(`yarn.${k}`, '必須是數字')],
      ),
    ) as unknown as YarnParams
    for (const [key, message] of Object.entries(validateYarn(yarn))) fail(`yarn.${key}`, message)

    const draft = padToLoom({
      threading: Uint16Array.from(threading),
      treadling: Uint16Array.from(treadling),
      tieup: tieupFromLists(ties, shaftCount),
      shaftCount,
      warpColors: Uint16Array.from(indices(o.warpColors, 'warpColors', [warps, warps], palette.length)),
      weftColors: Uint16Array.from(indices(o.weftColors, 'weftColors', [picks, picks], palette.length)),
      palette,
    })
    return {
      ok: true,
      content: {
        name: cleanName(text(o.name, 'name')),
        draft,
        floatLimit: integer(o.floatLimit, 'floatLimit', 1, MAX_PICKS),
        yarn,
      },
      // 設計可能在織到一半後改短，所以只要求是有效的緯數，由織布模式提示。織完時會比最後一緯多 1。
      progress:
        o.pick === undefined
          ? undefined
          : {
              pick: integer(o.pick, 'pick', 1, MAX_PICKS + 1) - 1,
              planPrint: text(o.planPrint ?? '', 'planPrint'),
              wovenPrint: text(o.wovenPrint ?? '', 'wovenPrint'),
            },
    }
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: `專案檔內容有誤：${e.message}。` }
    throw e
  }
}
