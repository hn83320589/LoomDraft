import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react'
import { type FloatKind, type FloatReport, floatAt } from '../../core/analyze/floats'
import { simplify } from '../../core/derive/derive'
import { padToLoom } from '../../core/draft/draft'
import {
  applyColorSequence,
  guessedFields,
  parseColorSequence,
  resizeDraft,
  type ThreadArray,
} from '../../core/draft/edit'
import { MAX_PICKS, MAX_WARPS, STUDIO_LOOM } from '../../core/draft/types'
import type { LoomFit } from '../../core/loom/fit'
import { toHex } from '../../core/project/project'
import { calcYarn, round2, validateYarn, type YarnParams } from '../../core/yarn/yarn'
import { draftOf, type EditorSession, isFresh } from '../../state/session'
import { useStore } from '../../state/store'
import { formatRanges } from '../format'
import { NumberField } from '../NumberField'
import type { Viewport } from './viewport'

const KIND_NAMES: Record<FloatKind, string> = {
  'warp-front': '正面經浮',
  'warp-back': '背面經浮',
  'weft-front': '正面緯浮',
  'weft-back': '背面緯浮',
}

export function FitReport({ fit, viewport }: { fit: LoomFit; viewport: Viewport }) {
  if (fit.ok)
    return (
      <p className="ok">
        需要 {fit.usedShafts} 片綜、{fit.usedTreadles} 個踏板，織機放得下。
      </p>
    )
  return (
    <div className="bad" data-testid="over-limit">
      {fit.excessWarps.length > 0 && (
        <>
          <p>
            <strong>需要 {fit.usedShafts} 片綜</strong>，織機只有 {STUDIO_LOOM.shafts}{' '}
            片。修改下列經紗就能放進織機（紫色標示）：
          </p>
          <p className="threads">第 {formatRanges(fit.excessWarps)} 根經紗</p>
          <button type="button" onClick={() => viewport.reveal(fit.excessWarps[0], null, true)}>
            看第 {fit.excessWarps[0] + 1} 根經紗
          </button>
        </>
      )}
      {fit.excessPicks.length > 0 && (
        <>
          <p>
            <strong>需要 {fit.usedTreadles} 個踏板</strong>，織機只有 {STUDIO_LOOM.treadles}{' '}
            個。修改下列緯紗就能放進織機（紫色標示）：
          </p>
          <p className="threads">第 {formatRanges(fit.excessPicks)} 緯</p>
          <button type="button" onClick={() => viewport.reveal(null, fit.excessPicks[0], true)}>
            看第 {fit.excessPicks[0] + 1} 緯
          </button>
        </>
      )}
      <p className="hint">圖案完整保留，可以儲存與匯出，但要改到織機放得下才能織布。</p>
    </div>
  )
}

const ROW = 34

export function CheckPanel({
  session,
  viewport,
  fit,
}: {
  session: EditorSession
  viewport: Viewport
  fit: LoomFit
}) {
  const { store } = session
  const analysis = useStore(store, (s) => s.analysis)
  const fresh = useStore(store, isFresh)
  const error = useStore(store, (s) => s.analysisError)
  const limit = useStore(store, (s) => s.floatLimit)
  const showFloats = useStore(store, (s) => s.showFloats)
  const showLayers = useStore(store, (s) => s.showLayers)
  const [index, setIndex] = useState(-1)

  if (error) return <p className="bad">檢查失敗：{error}</p>
  if (!analysis) return <p role="status">檢查中…</p>
  const { floats, liftable, minimum } = analysis
  const longest = Math.max(...floats.longest)
  const smaller = fresh && (minimum.shafts < fit.usedShafts || minimum.treadles < fit.usedTreadles)
  const current = Math.min(index, floats.listed - 1)
  const jump = (i: number) => {
    setIndex(i)
    viewport.showFloat(floatAt(floats, i))
  }

  return (
    <div className={fresh ? '' : 'stale'} aria-busy={!fresh}>
      <section>
        <h3>織機</h3>
        <FitReport fit={fit} viewport={viewport} />
        <p className="hint">
          綁綜打勾代表經紗<strong>浮在正面</strong>。織布單會自動換成這台織機踩下時要<strong>往下沉</strong>
          的綜框。
        </p>
        {(smaller || fit.renumber) && (
          <p>
            {smaller
              ? `這塊布其實只要 ${minimum.shafts} 片綜、${minimum.treadles} 個踏板。`
              : '綜框或踏板的編號超過織機的範圍，重新編號後才能織。'}
            <button
              type="button"
              onClick={() =>
                session.commit(padToLoom(simplify(session.state.history.present)), '已化簡，布面不變。')
              }
            >
              化簡
            </button>
          </p>
        )}
      </section>

      <section data-testid="layers">
        <h3>分層</h3>
        {liftable ? (
          <div className="bad">
            <p>
              <strong>這塊布會散開。</strong>下列的紗可以整組掀起來（綠色標示）：
            </p>
            {liftable.warps.length > 0 && <p className="threads">經紗：{formatRanges(liftable.warps)}</p>}
            {liftable.picks.length > 0 && <p className="threads">緯紗：{formatRanges(liftable.picks)}</p>}
            <label className="check">
              <input
                type="checkbox"
                checked={showLayers}
                onChange={(e) => store.set({ showLayers: e.target.checked })}
              />
              在布面標色
            </label>
          </div>
        ) : (
          <p className="ok">不會散開。</p>
        )}
      </section>

      <section data-testid="floats">
        <h3>浮線</h3>
        <NumberField
          label="上限（格）"
          value={limit}
          min={1}
          max={MAX_PICKS}
          integer
          onCommit={(floatLimit) => {
            setIndex(-1)
            session.setMeta({ floatLimit })
          }}
        />
        {floats.total === 0 ? (
          <p className="ok">
            沒有超過 {floats.limit} 格的浮線，最長 {longest} 格。
          </p>
        ) : (
          <>
            <p className="bad">
              <strong>{floats.total.toLocaleString()} 條超過上限</strong>，最長 {longest} 格。
            </p>
            {floats.listed < floats.total && (
              <p className="hint">清單只列前 {floats.listed.toLocaleString()} 條；布面上的標示是完整的。</p>
            )}
            <div className="row">
              <button type="button" disabled={current <= 0} onClick={() => jump(current - 1)}>
                上一條
              </button>
              <span className="count">
                {current + 1} / {floats.listed.toLocaleString()}
              </span>
              <button type="button" disabled={current >= floats.listed - 1} onClick={() => jump(current + 1)}>
                下一條
              </button>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={showFloats}
                onChange={(e) => store.set({ showFloats: e.target.checked })}
              />
              在布面標示（
              <i className="swatch front" />
              正面 <i className="swatch back" />
              背面）
            </label>
            <FloatList floats={floats} current={current} onJump={jump} />
          </>
        )}
      </section>
    </div>
  )
}

/** 只渲染看得到的列。捲動位置放在這裡，清單消失再出現時會一起重設。 */
function FloatList({
  floats,
  current,
  onJump,
}: {
  floats: FloatReport
  current: number
  onJump: (index: number) => void
}) {
  const [scroll, setScroll] = useState(0)
  const first = Math.max(0, Math.floor(scroll / ROW) - 4)
  const rows = Array.from({ length: Math.min(16, floats.listed - first) }, (_, i) => first + i)
  return (
    <div className="float-list" onScroll={(e) => setScroll(e.currentTarget.scrollTop)}>
      <ul style={{ height: floats.listed * ROW }}>
        {rows.map((i) => {
          const f = floatAt(floats, i)
          const unit = f.kind.startsWith('warp') ? ['經', '緯'] : ['緯', '經']
          return (
            <li key={i} style={{ top: i * ROW, height: ROW }}>
              <button type="button" aria-current={i === current} onClick={() => onJump(i)}>
                {KIND_NAMES[f.kind]}　第 {f.thread + 1} {unit[0]}，{unit[1]} {f.start + 1}–
                {f.start + f.length}（{f.length} 格）
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** 只在選色完成時套用一次；React 的 onChange 會在拖曳色盤時連續觸發，產生大量復原步驟。 */
function ColorInput({
  label,
  rgb,
  onCommit,
}: {
  label: string
  rgb: number
  onCommit: (rgb: number) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const commit = useEffectEvent((value: string) => {
    const next = Number.parseInt(value.slice(1), 16)
    if (next !== rgb) onCommit(next)
  })
  useEffect(() => {
    const input = ref.current!
    const onChange = () => commit(input.value)
    input.addEventListener('change', onChange)
    return () => input.removeEventListener('change', onChange)
  }, [])
  useEffect(() => {
    ref.current!.value = toHex(rgb)
  }, [rgb])
  return <input ref={ref} type="color" aria-label={label} />
}

export function ColorPanel({ session }: { session: EditorSession }) {
  const draft = useStore(session.store, draftOf)
  const color = useStore(session.store, (s) => s.color)
  const [sequence, setSequence] = useState('1x4 2x4')
  const [error, setError] = useState('')
  const errorId = useId()
  const setColor = (i: number, patch: { name?: string; rgb?: number }) =>
    session.commit({ ...draft, palette: draft.palette.map((c, k) => (k === i ? { ...c, ...patch } : c)) })
  const apply = (axis: 'warp' | 'weft' | 'both') => {
    try {
      const seq = parseColorSequence(sequence, draft.palette.length)
      let next = session.state.history.present
      if (axis !== 'weft') next = applyColorSequence(next, 'warp', seq)
      if (axis !== 'warp') next = applyColorSequence(next, 'weft', seq)
      session.commit(next)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <>
      <section>
        <h3>紗色</h3>
        <p className="hint">選好顏色後，用「畫」工具在布面旁的色帶上拖曳。</p>
        <ul className="palette">
          {draft.palette.map((c, i) => (
            <li key={i} className={i === color ? 'active' : ''}>
              <button
                type="button"
                className="pick-color"
                aria-pressed={i === color}
                aria-label={`使用 ${i + 1} 號色 ${c.name}`}
                style={{ background: toHex(c.rgb) }}
                onClick={() => session.store.set({ color: i, tool: 'draw' })}
              />
              <span className="count">{i + 1}</span>
              <input
                key={c.name}
                aria-label={`${i + 1} 號色名稱`}
                defaultValue={c.name}
                maxLength={20}
                onBlur={(e) => {
                  const name = e.target.value.trim()
                  if (name && name !== c.name) setColor(i, { name })
                }}
              />
              <ColorInput label={`${i + 1} 號色色值`} rgb={c.rgb} onCommit={(rgb) => setColor(i, { rgb })} />
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            const n = draft.palette.length
            session.commit({ ...draft, palette: [...draft.palette, { name: `色 ${n + 1}`, rgb: 0x7b8794 }] })
            session.store.set({ color: n })
          }}
        >
          新增顏色
        </button>
      </section>
      <section>
        <h3>配色序列</h3>
        <label className="field">
          <span>色號 x 根數，以空格分開</span>
          <input
            value={sequence}
            onChange={(e) => setSequence(e.target.value)}
            aria-invalid={error !== ''}
            aria-describedby={errorId}
          />
        </label>
        <p id={errorId} className="bad" role="alert" hidden={!error}>
          {error}
        </p>
        <div className="row">
          <button type="button" onClick={() => apply('warp')}>
            套用到經紗
          </button>
          <button type="button" onClick={() => apply('weft')}>
            套用到緯紗
          </button>
          <button type="button" onClick={() => apply('both')}>
            兩者
          </button>
        </div>
      </section>
    </>
  )
}

const FIELD_NAMES: Record<ThreadArray, string> = {
  threading: '穿綜',
  treadling: '踏序',
  warpColors: '經紗配色',
  weftColors: '緯紗配色',
}

export function SizePanel({ session }: { session: EditorSession }) {
  const draft = useStore(session.store, (s) => s.history.present)
  const warps = draft.threading.length
  const picks = draft.treadling.length
  const resize = (toWarps: number, toPicks: number) => {
    const guessed = guessedFields(draft, toWarps, toPicks).map((f) => FIELD_NAMES[f])
    const seam = toWarps > warps ? `第 ${warps + 1} 根經紗` : `第 ${picks + 1} 緯`
    session.commit(
      resizeDraft(draft, toWarps, toPicks),
      guessed.length > 0
        ? `${guessed.join('、')}的循環沒有完整出現兩次，${seam}起是推測的，請檢查接縫。`
        : null,
    )
  }
  return (
    <section>
      <h3>布面大小</h3>
      <NumberField
        label={`經紗根數（1–${MAX_WARPS}）`}
        value={warps}
        min={1}
        max={MAX_WARPS}
        integer
        onCommit={(n) => resize(n, picks)}
      />
      <NumberField
        label={`緯紗根數（1–${MAX_PICKS}）`}
        value={picks}
        min={1}
        max={MAX_PICKS}
        integer
        onCommit={(n) => resize(warps, n)}
      />
      <p className="hint">加大時會接續現有的循環，循環不明確時會提示接縫位置；縮小時從右側與上方移除。</p>
    </section>
  )
}

const YARN_FIELDS: { key: keyof YarnParams; label: string }[] = [
  { key: 'endsPerCm', label: '經密（根／公分）' },
  { key: 'picksPerCm', label: '緯密（根／公分）' },
  { key: 'warpTakeUp', label: '經向縮率（%）' },
  { key: 'weftTakeUp', label: '緯向縮率（%）' },
  { key: 'loomWaste', label: '機頭損耗（公尺）' },
  { key: 'warpNm', label: '經紗支數（Nm）' },
  { key: 'weftNm', label: '緯紗支數（Nm）' },
]

const two = (v: number) =>
  round2(v).toLocaleString('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function YarnPanel({ session }: { session: EditorSession }) {
  const draft = useStore(session.store, draftOf)
  const yarn = useStore(session.store, (s) => s.yarn)
  const report = useMemo(() => calcYarn(draft, yarn), [draft, yarn])
  return (
    <>
      <section>
        <h3>用紗設定</h3>
        <div className="fields">
          {YARN_FIELDS.map(({ key, label }) => (
            <NumberField
              key={key}
              label={label}
              value={yarn[key]}
              validate={(v) => validateYarn({ ...yarn, [key]: v })[key]}
              onCommit={(v) => session.setMeta({ yarn: { ...yarn, [key]: v } })}
            />
          ))}
        </div>
      </section>
      <section>
        <h3>用紗量</h3>
        <p>
          筘幅 {two(report.width)} 公尺，織長 {two(report.length)} 公尺
        </p>
        <table className="yarn" data-testid="yarn">
          <thead>
            <tr>
              <th scope="col">紗</th>
              <th scope="col">根數</th>
              <th scope="col">公尺</th>
              <th scope="col">公克</th>
            </tr>
          </thead>
          <tbody>
            {(['warp', 'weft'] as const).flatMap((axis) =>
              report[axis].map((l) => (
                <tr key={`${axis}${l.color}`}>
                  <th scope="row">
                    <i className="swatch" style={{ background: toHex(draft.palette[l.color].rgb) }} />
                    {axis === 'warp' ? '經' : '緯'}・{draft.palette[l.color].name}
                  </th>
                  <td>{l.threads}</td>
                  <td>{two(l.meters)}</td>
                  <td>{two(l.grams)}</td>
                </tr>
              )),
            )}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">合計</th>
              <td />
              <td>{two(report.total.meters)}</td>
              <td>{two(report.total.grams)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="hint">合計由未進位的數值加總，可能與各列相加差 0.01。</p>
      </section>
    </>
  )
}
