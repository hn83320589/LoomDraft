import { useMemo, useState } from 'react'
import type { ProjectContent } from '../../core/project/project'
import { type Diagnostic, readWif } from '../../core/wif/read'
import { ClothPreview } from '../ClothPreview'

const MAX_SHOWN = 100

/** 匯入前先預覽布面，並列出所有問題。開口方向可以改選，因為很多檔案沒有照規格宣告。 */
export function WifImport({
  source,
  onCancel,
  onAccept,
}: {
  source: { text: string; warning?: string | undefined }
  onCancel: () => void
  onAccept: (content: ProjectContent) => void
}) {
  const [rising, setRising] = useState<boolean | undefined>(undefined)
  const result = useMemo(
    () => readWif(source.text, rising === undefined ? {} : { risingShed: rising }),
    [source, rising],
  )
  const { content, shed } = result
  const errors = result.diagnostics.filter((d) => d.level === 'error')
  const warnings = result.diagnostics.filter((d) => d.level === 'warning')
  return (
    <section className="import" aria-labelledby="import-title" data-testid="wif-import">
      <h2 id="import-title">{content ? `匯入「${content.name}」` : '無法匯入這個 WIF 檔案'}</h2>
      {source.warning && <p className="warn">{source.warning}</p>}
      {content && (
        <div className="import-body">
          <figure>
            <ClothPreview
              draft={content.draft}
              mode="structure"
              width={300}
              height={200}
              label="匯入後的布面"
            />
            <figcaption>
              {content.draft.threading.length} 經 × {content.draft.treadling.length} 緯
            </figcaption>
          </figure>
          <fieldset>
            <legend>
              開口方向（檔案{shed.declared === null ? '沒有寫' : `寫的是${shed.declared ? '升綜' : '沉綜'}`}）
            </legend>
            <label className="check">
              <input type="radio" name="shed" checked={shed.rising} onChange={() => setRising(true)} />
              升綜：綁住的綜框往上，經紗浮在正面
            </label>
            <label className="check">
              <input type="radio" name="shed" checked={!shed.rising} onChange={() => setRising(false)} />
              沉綜：綁住的綜框往下，經紗沉到背面
            </label>
            <p className="hint">布面黑白相反時，請換另一個選項。</p>
          </fieldset>
        </div>
      )}
      <Messages title="錯誤" items={errors} />
      <Messages title="警告（不影響匯入）" items={warnings} />
      <div className="row">
        {content && (
          <button type="button" className="primary" onClick={() => onAccept(content)}>
            匯入
          </button>
        )}
        <button type="button" onClick={onCancel}>
          {content ? '取消' : '關閉'}
        </button>
      </div>
    </section>
  )
}

function Messages({ title, items }: { title: string; items: readonly Diagnostic[] }) {
  if (items.length === 0) return null
  return (
    <>
      <h3>
        {title}：{items.length} 項
      </h3>
      <ul className="diagnostics">
        {items.slice(0, MAX_SHOWN).map((d) => (
          <li
            key={`${d.section}/${d.key}/${d.line}/${d.message}`}
            className={d.level === 'error' ? 'bad' : ''}
          >
            <code>
              [{d.section}]{d.key !== undefined && ` ${d.key}`}
            </code>
            {d.line !== undefined && `（第 ${d.line} 行）`}：{d.message}
          </li>
        ))}
        {items.length > MAX_SHOWN && <li>另有 {items.length - MAX_SHOWN} 項未列出。</li>}
      </ul>
    </>
  )
}
