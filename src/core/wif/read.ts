import { computeCloth } from '../draft/cloth'
import { padToLoom, setBit, wordsFor } from '../draft/draft'
import { type Draft, MAX_PICKS, MAX_WARPS, type PaletteColor, type Structure } from '../draft/types'
import { cleanName, DEFAULT_FLOAT_LIMIT, type ProjectContent } from '../project/project'
import { DEFAULT_YARN, validateYarn, type YarnParams } from '../yarn/yarn'
import { type Diagnostic, type Entry, lexWif, normalize, type Section } from './lex'
import { PRIVATE_SECTION, UNITS_IN_CM } from './shared'

export type { Diagnostic } from './lex'

export interface WifResult {
  /** 有任何錯誤時為 null。 */
  readonly content: ProjectContent | null
  readonly diagnostics: readonly Diagnostic[]
  readonly shed: {
    /** 檔案的宣告；沒有寫時為 null，依規格視為 false。 */
    readonly declared: boolean | null
    readonly rising: boolean
  }
}

export interface WifOptions {
  /** 使用者在預覽時指定，優先於檔案的宣告。 */
  readonly risingShed?: boolean
}

class Fatal extends Error {}

const TRUE = new Set(['TRUE', 'ON', 'YES', '1'])
const FALSE = new Set(['FALSE', 'OFF', 'NO', '0'])
const UNSUPPORTED = [
  'NOTES',
  'WARP SYMBOL PALETTE',
  'WEFT SYMBOL PALETTE',
  'WARP SYMBOL TABLE',
  'WEFT SYMBOL TABLE',
  ...['WARP', 'WEFT'].flatMap((a) =>
    ['THICKNESS', 'THICKNESS ZOOM', 'SPACING', 'SPACING ZOOM', 'SYMBOLS'].map((b) => `${a} ${b}`),
  ),
]

/** 數值與布林值後面可以接註解。 */
const bare = (value: string): string => value.split(';', 1)[0].trim()

class Reader {
  readonly diagnostics: Diagnostic[] = []
  private readonly sections: Map<string, Section>
  private readonly declared = new Set<string>()

  constructor(text: string) {
    this.sections = lexWif(text, (d) => this.diagnostics.push(d))
  }

  warn(section: string, message: string, entry?: Entry): void {
    this.diagnostics.push({
      level: 'warning',
      section,
      message,
      ...(entry && { key: entry.key, line: entry.line }),
    })
  }

  /** 記錄錯誤後繼續讀，讓使用者一次看到所有問題。 */
  error(section: string, message: string, entry?: Entry | { key: string }): void {
    this.diagnostics.push({
      level: 'error',
      section,
      message,
      ...(entry && { key: entry.key }),
      ...(entry && 'line' in entry && { line: entry.line }),
    })
  }

  fatal(section: string, message: string, entry?: Entry | { key: string }): never {
    this.error(section, message, entry)
    throw new Fatal()
  }

  readContents(): void {
    if (!this.sections.has('WIF')) this.fatal('WIF', '找不到 [WIF] 區段，這可能不是 WIF 檔案')
    const version = this.sections.get('WIF')!.entries.get('VERSION')
    if (!version) this.warn('WIF', '沒有寫 Version，以 1.1 版解讀')
    else if (bare(version.value) !== '1.1')
      this.warn('WIF', `版本是 ${bare(version.value)}，以 1.1 版解讀`, version)
    const contents = this.sections.get('CONTENTS')
    if (!contents) this.fatal('CONTENTS', '找不到 [CONTENTS] 區段，無法得知檔案包含哪些資料')
    for (const [id, entry] of contents.entries) {
      if (this.boolean('CONTENTS', entry)) this.declared.add(id)
    }
    for (const name of this.sections.keys()) {
      if (['WIF', 'CONTENTS', 'TRANSLATIONS'].includes(name) || this.declared.has(name)) continue
      this.warn(name, '區段沒有在 [CONTENTS] 宣告為 true，依規格視為不存在，已略過')
    }
    for (const name of UNSUPPORTED) {
      if (this.declared.has(name) && this.sections.has(name))
        this.warn(name, 'LoomDraft 不使用這個區段，已略過')
    }
  }

  isDeclared(name: string): boolean {
    return this.declared.has(name)
  }

  /** 取得已宣告的區段。宣告了卻找不到時：必要區段為錯誤，其餘為警告。 */
  section(name: string, required = false): Section | null {
    const s = this.sections.get(name)
    if (this.declared.has(name) && s) return s
    if (required) {
      if (!this.declared.has(name)) this.error(name, `必要的區段沒有在 [CONTENTS] 宣告`)
      else this.error(name, '[CONTENTS] 宣告有這個必要區段，但檔案中找不到')
    } else if (this.declared.has(name)) this.warn(name, '[CONTENTS] 宣告有這個區段，但檔案中找不到')
    return null
  }

  boolean(section: string, entry: Entry): boolean {
    const v = bare(entry.value).toUpperCase()
    if (TRUE.has(v)) return true
    if (!FALSE.has(v)) this.warn(section, `「${entry.value}」不是有效的布林值，視為 false`, entry)
    return false
  }

  count(section: Section, key: string, max: number): number | null {
    const entry = section.entries.get(normalize(key))
    if (!entry) {
      this.error(section.name, '缺少必要的鍵', { key })
      return null
    }
    const v = bare(entry.value)
    const n = Number(v)
    if (!/^\d+$/.test(v) || n < 1) this.error(section.name, `「${entry.value}」必須是大於 0 的整數`, entry)
    else if (n > max) this.error(section.name, `${v} 超過上限 ${max}`, entry)
    else return n
    return null
  }

  /** 逗號分隔的整數；無法解讀時傳回 null。 */
  integers(entry: Entry): number[] | null {
    const parts = bare(entry.value)
      .split(',')
      .map((s) => s.trim())
    return parts.every((p) => /^\d+$/.test(p)) ? parts.map(Number) : null
  }

  /** 以紗或踏板編號為鍵的資料。編號超過 count 的列會略過並警告。 */
  *numbered(section: Section, count: number): Generator<[number, Entry]> {
    for (const entry of section.entries.values()) {
      const n = Number(entry.key)
      if (!/^\d+$/.test(entry.key) || n < 1) this.warn(section.name, '鍵必須是大於 0 的編號，已略過', entry)
      else if (n > count) this.warn(section.name, `編號超過宣告的數量 ${count}，已略過`, entry)
      else yield [n - 1, entry]
    }
  }

  /** 讀取「編號 = 清單」的結構資料。0 代表沒有使用。數值錯誤會改變布面，所以是錯誤而不是警告。 */
  lists(section: Section | null, count: number, max: number, what: string): number[][] {
    const out: number[][] = Array.from({ length: count }, () => [])
    if (!section) return out
    for (const [i, entry] of this.numbered(section, count)) {
      const values = this.integers(entry)
      if (!values) this.error(section.name, `「${entry.value}」不是以逗號分隔的編號`, entry)
      else if (values.some((v) => v > max)) this.error(section.name, `${what}超過宣告的數量 ${max}`, entry)
      else out[i] = [...new Set(values.filter((v) => v > 0).map((v) => v - 1))].sort((a, b) => a - b)
    }
    return out
  }
}

/** 相同的組合共用一個編號。單一項目沿用原編號，其他組合往後新增。 */
function numberSets(sets: readonly number[][], count: number): { index: Uint16Array; members: number[][] } {
  const members = Array.from({ length: count }, (_, i) => [i])
  const known = new Map<string, number>()
  const index = Uint16Array.from(sets, (set) => {
    if (set.length === 1) return set[0]
    const key = set.join()
    let n = known.get(key)
    if (n === undefined) {
      n = members.length
      members.push(set)
      known.set(key, n)
    }
    return n
  })
  return { index, members }
}

interface Threads {
  warps: number
  picks: number
}

/**
 * 組成穿綜、綁綜、踏序。先決定哪些綜框被踏板帶動，全部合併完之後才依開口方向換算；
 * 順序顛倒的話，沉綜檔案一緯踩多個踏板時會算錯。
 */
function buildStructure(
  threading: readonly number[][],
  moved: readonly number[][],
  picks: { index: Uint16Array; members: number[][] },
  shafts: number,
  rising: boolean,
): Structure {
  const warps = numberSets(threading, shafts)
  const shaftCount = warps.members.length
  const used = new Uint8Array(picks.members.length)
  for (const t of picks.index) used[t] = 1
  const tieup = picks.members.map((treadles, t) => {
    const row = new Uint32Array(wordsFor(shaftCount))
    const pulled = new Uint8Array(shafts)
    for (const treadle of treadles) for (const s of moved[treadle]) pulled[s] = 1
    // 沒用到又沒綁的踏板保持空白，避免沉綜檔案出現整排打勾的空踏板。
    if (!used[t] && treadles.every((x) => moved[x].length === 0)) return row
    warps.members.forEach((set, s) => {
      setBit(row, s, set.some((x) => pulled[x] === 1) === rising)
    })
    return row
  })
  return { threading: warps.index, treadling: picks.index, tieup, shaftCount }
}

function readStructure(r: Reader, size: Threads, options: WifOptions) {
  const weaving = r.section('WEAVING')
  if (!weaving) r.warn('WEAVING', '沒有 [WEAVING]，綜框與踏板數由資料推算，並依規格視為沉綜')
  let shafts = weaving ? r.count(weaving, 'Shafts', MAX_WARPS) : MAX_WARPS
  // 只有 LIFTPLAN 的檔案來自沒有踏板的桌上織機，常寫成 Treadles=0。
  const treadles = weaving && r.isDeclared('TREADLING') ? r.count(weaving, 'Treadles', MAX_PICKS) : MAX_PICKS
  const shedEntry = weaving?.entries.get('RISING SHED')
  const declared = shedEntry ? r.boolean('WEAVING', shedEntry) : null
  const rising = options.risingShed ?? declared ?? false
  if (weaving && !shedEntry && options.risingShed === undefined)
    r.warn('WEAVING', '沒有寫 Rising Shed，依規格視為沉綜；若布面黑白相反，請改選「升綜」')
  if (shafts === null || treadles === null) throw new Fatal()

  const threading = r.lists(r.section('THREADING', true), size.warps, shafts, '綜框編號')
  const hasTreadling = r.isDeclared('TREADLING')
  const hasLiftplan = r.isDeclared('LIFTPLAN')
  if (!hasTreadling && !hasLiftplan) r.fatal('TREADLING', '檔案沒有踏序，也沒有 LIFTPLAN，無法得知怎麼織')

  const treadling = hasTreadling ? r.section('TREADLING', !hasLiftplan) : null
  const tieup = hasTreadling ? r.section('TIEUP', !hasLiftplan) : null
  const liftplan = hasLiftplan ? r.section('LIFTPLAN', !(treadling && tieup)) : null
  const ties = tieup ? r.lists(tieup, treadles, shafts, '綜框編號') : []
  const steps = treadling ? r.lists(treadling, size.picks, treadles, '踏板編號') : []
  const lifts = liftplan ? r.lists(liftplan, size.picks, shafts, '綜框編號') : []
  if (r.diagnostics.some((d) => d.level === 'error')) throw new Fatal()

  if (!weaving) {
    // 沒有宣告數量時，只保留資料實際用到的範圍。
    const all = [...threading, ...ties, ...lifts]
    shafts = Math.max(0, ...all.map((s) => s.at(-1) ?? 0)) + 1
    ties.length = Math.max(0, ...steps.map((s) => s.at(-1) ?? 0)) + 1
  }

  const describe = (lists: number[][], section: string, multi: string, none: string) => {
    const many = lists.filter((l) => l.length > 1).length
    const zero = lists.filter((l) => l.length === 0).length
    if (many) r.warn(section, `${many} ${multi}`)
    if (zero) r.warn(section, `${zero} ${none}`)
  }
  describe(
    threading,
    'THREADING',
    '根經紗穿過多片綜，已合併成等效的新綜框',
    '根經紗沒有穿綜，已改穿一片不會被帶動的新綜框',
  )

  const fromTreadles = () => {
    describe(
      steps,
      'TREADLING',
      '緯同時踩多個踏板，已合併成等效的新踏板',
      '緯沒有踩踏板，已改用不帶動綜框的新踏板',
    )
    return buildStructure(threading, ties, numberSets(steps, ties.length), shafts!, rising)
  }
  const fromLiftplan = () => {
    const keys = new Map<string, number>()
    const combos: number[][] = []
    const index = Uint16Array.from(lifts, (set) => {
      const key = set.join()
      if (!keys.has(key)) {
        keys.set(key, combos.length)
        combos.push(set)
      }
      return keys.get(key)!
    })
    return buildStructure(threading, combos, { index, members: combos.map((_, i) => [i]) }, shafts!, rising)
  }

  if (!treadling || !tieup) return { structure: fromLiftplan(), declared, rising }
  const structure = fromTreadles()
  if (liftplan) {
    const a = computeCloth(structure).bits
    const b = computeCloth(fromLiftplan()).bits
    r.warn(
      'LIFTPLAN',
      a.every((v, i) => v === b[i])
        ? '檔案同時有踏序與 LIFTPLAN，兩者布面相同，採用踏序'
        : '檔案同時有踏序與 LIFTPLAN，但兩者布面不同；採用綁綜與踏序，請核對布面',
    )
  }
  return { structure, declared, rising }
}

const FALLBACK: readonly PaletteColor[] = [
  { name: '深', rgb: 0x23272e },
  { name: '白', rgb: 0xffffff },
]

function readColors(r: Reader, size: Threads, sections: { warp: Section; weft: Section }) {
  const table = r.section('COLOR TABLE')
  const info = r.section('COLOR PALETTE')
  let low = 0
  let high = 255
  const range = info?.entries.get('RANGE')
  if (range) {
    const v = r.integers(range)
    if (v?.length === 2 && v[1] > v[0]) [low, high] = v
    else r.warn('COLOR PALETTE', `範圍「${range.value}」不正確，改用 0,255`, range)
  } else if (table) r.warn('COLOR PALETTE', '沒有色盤範圍，假設為 0,255')

  const toRgb = (values: readonly number[], section: string, entry: Entry): number => {
    if (values.some((v) => v < low || v > high))
      r.warn(section, `顏色超出宣告的範圍 ${low}–${high}，已限制在範圍內`, entry)
    const [red, green, blue] = values.map((v) =>
      Math.round(((Math.min(high, Math.max(low, v)) - low) / (high - low)) * 255),
    )
    return (red << 16) | (green << 8) | blue
  }

  const palette: PaletteColor[] = []
  const indexOf = new Map<number, number>()
  if (table) {
    const rows = [...r.numbered(table, 65535)].sort((a, b) => a[0] - b[0])
    for (const [n, entry] of rows) {
      const v = r.integers(entry)
      if (v?.length !== 3) {
        r.warn('COLOR TABLE', `「${entry.value}」不是三個數值，已略過這個顏色`, entry)
        continue
      }
      indexOf.set(n + 1, palette.length)
      palette.push({ name: `色 ${n + 1}`, rgb: toRgb(v, 'COLOR TABLE', entry) })
    }
  }
  if (palette.length === 0) {
    r.warn('COLOR TABLE', '沒有可用的色表，改用預設的深色經紗與白色緯紗')
    palette.push(...FALLBACK)
  }
  const hasTable = indexOf.size > 0

  const colorsOf = (axis: 'WARP' | 'WEFT', count: number): Uint16Array => {
    let base = hasTable || axis === 'WARP' ? 0 : 1
    const entry = sections[axis === 'WARP' ? 'warp' : 'weft'].entries.get('COLOR')
    const v = entry && r.integers(entry)
    if (entry && v && hasTable && indexOf.has(v[0])) base = indexOf.get(v[0])!
    else if (entry && v?.length === 4 && !hasTable) {
      base = palette.length
      palette.push({ name: axis === 'WARP' ? '經紗' : '緯紗', rgb: toRgb(v.slice(1), axis, entry) })
    } else if (entry && hasTable) r.warn(axis, `「${entry.value}」不是色表中的顏色，改用第一色`, entry)
    const out = new Uint16Array(count).fill(base)
    const section = r.section(`${axis} COLORS`)
    if (!section) return out
    if (!hasTable) {
      r.warn(section.name, '沒有色表可以對照，已略過')
      return out
    }
    for (const [i, line] of r.numbered(section, count)) {
      // 舊檔可能寫成「索引,R,G,B」，依規格只讀索引。
      const color = indexOf.get(r.integers(line)?.[0] ?? -1)
      if (color === undefined) r.warn(section.name, `「${line.value}」不是色表中的顏色，使用預設色`, line)
      else out[i] = color
    }
    return out
  }
  const warpColors = colorsOf('WARP', size.warps)
  const weftColors = colorsOf('WEFT', size.picks)
  return { palette, warpColors, weftColors }
}

/** 由間距換算每公分根數；沒有寫或無法解讀時傳回 null。 */
function readDensity(r: Reader, section: Section): number | null {
  const spacing = section.entries.get('SPACING')
  if (!spacing) return null
  const value = Number(bare(spacing.value))
  const units = section.entries.get('UNITS')
  const cm = units && UNITS_IN_CM.get(bare(units.value).toUpperCase())
  if (!units || !cm) {
    r.warn(section.name, '間距沒有有效的單位，密度改用預設值', units ?? spacing)
    return null
  }
  if (!Number.isFinite(value) || value <= 0) {
    if (value !== 0) r.warn(section.name, `間距「${spacing.value}」不正確，密度改用預設值`, spacing)
    return null
  }
  return Number((1 / (value * cm)).toPrecision(6))
}

export function readWif(text: string, options: WifOptions = {}): WifResult {
  const r = new Reader(text)
  let shed: WifResult['shed'] = { declared: null, rising: options.risingShed ?? false }
  try {
    r.readContents()
    const warp = r.section('WARP', true)
    const weft = r.section('WEFT', true)
    const warps = warp && r.count(warp, 'Threads', MAX_WARPS)
    const picks = weft && r.count(weft, 'Threads', MAX_PICKS)
    if (!warp || !weft || !warps || !picks) throw new Fatal()
    const size = { warps, picks }
    const { structure, declared, rising } = readStructure(r, size, options)
    shed = { declared, rising }
    const colors = readColors(r, size, { warp, weft })

    const own = r.isDeclared(PRIVATE_SECTION) ? r.section(PRIVATE_SECTION) : null
    const own1 = (key: string): number | null => {
      const v = own?.entries.get(normalize(key))
      return v ? Number(bare(v.value)) : null
    }
    // 其他軟體可能改過間距；只有與間距相符時，才採用私有區段的精確密度。
    const density = (exact: number | null, spacing: number | null, fallback: number): number =>
      exact !== null && (spacing === null || Math.abs(exact - spacing) <= exact * 1e-4)
        ? exact
        : (spacing ?? fallback)
    const wanted: YarnParams = {
      endsPerCm: density(own1('Ends Per Cm'), readDensity(r, warp), DEFAULT_YARN.endsPerCm),
      picksPerCm: density(own1('Picks Per Cm'), readDensity(r, weft), DEFAULT_YARN.picksPerCm),
      warpTakeUp: own1('Warp Take Up') ?? DEFAULT_YARN.warpTakeUp,
      weftTakeUp: own1('Weft Take Up') ?? DEFAULT_YARN.weftTakeUp,
      loomWaste: own1('Loom Waste') ?? DEFAULT_YARN.loomWaste,
      warpNm: own1('Warp Nm') ?? DEFAULT_YARN.warpNm,
      weftNm: own1('Weft Nm') ?? DEFAULT_YARN.weftNm,
    }
    const invalid = Object.keys(validateYarn(wanted)) as (keyof YarnParams)[]
    if (invalid.length > 0) r.warn(PRIVATE_SECTION, `用紗設定不正確，改用預設值：${invalid.join('、')}`)
    const yarn = { ...wanted, ...Object.fromEntries(invalid.map((k) => [k, DEFAULT_YARN[k]])) }
    const limit = own1('Float Limit') ?? DEFAULT_FLOAT_LIMIT
    const floatLimit =
      Number.isInteger(limit) && limit >= 1 && limit <= MAX_PICKS ? limit : DEFAULT_FLOAT_LIMIT

    const palette = colors.palette.map((c, i) => ({
      ...c,
      name: own?.entries.get(`COLOR NAME ${i + 1}`)?.value || c.name,
    }))
    const draft: Draft = { ...padToLoom(structure), ...colors, palette }
    const title = r.isDeclared('TEXT') ? r.section('TEXT')?.entries.get('TITLE')?.value : undefined
    return {
      content: { name: cleanName(title ?? '匯入的 WIF'), draft, floatLimit, yarn },
      diagnostics: r.diagnostics,
      shed,
    }
  } catch (e) {
    if (!(e instanceof Fatal)) throw e
    return { content: null, diagnostics: r.diagnostics, shed }
  }
}
