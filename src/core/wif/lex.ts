export interface Diagnostic {
  readonly level: 'error' | 'warning'
  readonly section: string
  readonly key?: string
  readonly line?: number
  readonly message: string
}

export interface Entry {
  readonly key: string
  readonly value: string
  readonly line: number
}

export interface Section {
  /** 正規化後的名稱：大寫、單一空白。 */
  readonly name: string
  readonly line: number
  /** 以正規化後的鍵名查詢。 */
  readonly entries: Map<string, Entry>
}

export const normalize = (name: string): string => name.trim().replace(/\s+/g, ' ').toUpperCase()

/** 只負責切成區段與鍵值，不解讀內容。 */
export function lexWif(text: string, report: (d: Diagnostic) => void): Map<string, Section> {
  const sections = new Map<string, Section>()
  let current: Section | null = null
  text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .forEach((raw, i) => {
      const line = i + 1
      const s = raw.trim()
      if (s === '' || s.startsWith(';')) return
      if (s.startsWith('[')) {
        const end = s.indexOf(']')
        if (end < 0)
          report({
            level: 'warning',
            section: s.slice(1),
            line,
            message: '區段名稱缺少右括號「]」，已自動補上',
          })
        const name = normalize(end < 0 ? s.slice(1) : s.slice(1, end))
        const existing = sections.get(name)
        if (existing) {
          report({ level: 'warning', section: name, line, message: '區段重複出現，內容已合併' })
          current = existing
        } else {
          current = { name, line, entries: new Map() }
          sections.set(name, current)
        }
        return
      }
      const eq = s.indexOf('=')
      if (!current || eq < 0) {
        // 其他軟體的私有區段可以放任何內容。
        if (!current?.name.startsWith('PRIVATE '))
          report({
            level: 'warning',
            section: current?.name ?? '（區段之前）',
            line,
            message: `看不懂這一行，已略過：「${s.slice(0, 40)}」`,
          })
        return
      }
      const key = s.slice(0, eq).trim()
      const id = normalize(key)
      if (current.entries.has(id))
        report({ level: 'warning', section: current.name, key, line, message: '鍵重複出現，採用最後一個' })
      current.entries.set(id, { key, value: s.slice(eq + 1).trim(), line })
    })
  return sections
}
