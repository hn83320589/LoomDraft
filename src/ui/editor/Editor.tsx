import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { canMirror, copy, mirror, repeat } from '../../core/draft/select'
import type { Draft } from '../../core/draft/types'
import { type LoomFit, loomFit } from '../../core/loom/fit'
import { cleanName, type Project } from '../../core/project/project'
import { draftOf, EditorSession, isFresh, type Tool } from '../../state/session'
import { type Store, useStore } from '../../state/store'
import { exportJson, exportWif } from '../files'
import { NumberField } from '../NumberField'
import { hrefFor } from '../route'
import { describeCell, EditorCanvas } from './EditorCanvas'
import { CheckPanel, ColorPanel, SizePanel, YarnPanel } from './panels'
import { Viewport } from './viewport'

const TABS = ['檢查', '紗色', '尺寸', '用紗'] as const

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
}) {
  return (
    <fieldset className="choice">
      <legend className="sr-only">{label}</legend>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </fieldset>
  )
}

/** 織機檢查只與結構有關，換色或移動游標時沿用上次結果。 */
function useFit(session: EditorSession): () => LoomFit {
  const cache = useRef<{ draft: Draft; fit: LoomFit } | null>(null)
  return useCallback(() => {
    const draft = draftOf(session.state)
    const last = cache.current
    if (!last || last.draft.threading !== draft.threading || last.draft.treadling !== draft.treadling)
      cache.current = { draft, fit: loomFit(draft) }
    return cache.current!.fit
  }, [session])
}

export function Editor({ project, readOnly }: { project: Project; readOnly: boolean }) {
  const [session, setSession] = useState<EditorSession | null>(null)
  useEffect(() => {
    const s = new EditorSession(project)
    setSession(s)
    return () => s.dispose()
  }, [project])
  useEffect(() => {
    session?.store.set({ readOnly })
  }, [session, readOnly])
  return session && <EditorView session={session} />
}

function EditorView({ session }: { session: EditorSession }) {
  const { store } = session
  const viewport = useMemo(() => new Viewport(session), [session])
  const getFit = useFit(session)
  useStore(store, draftOf)
  const fit = getFit()
  const [tab, setTab] = useState<(typeof TABS)[number]>('檢查')
  const name = useStore(store, (s) => s.name)
  const tool = useStore(store, (s) => s.tool)
  const face = useStore(store, (s) => s.face)
  const mode = useStore(store, (s) => s.mode)
  const canUndo = useStore(store, (s) => s.history.past.length > 0)
  const canRedo = useStore(store, (s) => s.history.future.length > 0)
  const notice = useStore(store, (s) => s.notice)
  const saveError = useStore(store, (s) => s.saveError)
  const readOnly = useStore(store, (s) => s.readOnly)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || (e.target as HTMLElement).closest('input, textarea')) return
      const key = e.key.toLowerCase()
      const s = session.state
      if (key === 'z' && e.shiftKey) session.redo()
      else if (key === 'z') session.undo()
      else if (key === 'y') session.redo()
      else if (key === 'c' && s.selection && !window.getSelection()?.toString()) copySelection(session)
      else if (key === 'v' && s.clip) pasteHere(session)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session])

  return (
    <div className="editor">
      <header className="toolbar">
        <a className="back" href={hrefFor({ page: 'home' })}>
          專案
        </a>
        <input
          key={name}
          className="title"
          aria-label="專案名稱"
          defaultValue={name}
          readOnly={readOnly}
          onBlur={(e) => {
            const next = cleanName(e.target.value)
            e.target.value = next
            if (next !== name) session.setMeta({ name: next })
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <button type="button" disabled={!canUndo || readOnly} onClick={() => session.undo()}>
          復原
        </button>
        <button type="button" disabled={!canRedo || readOnly} onClick={() => session.redo()}>
          重做
        </button>
        <Choice<Tool>
          label="工具"
          value={tool}
          options={[
            ['draw', '畫'],
            ['select', '選取'],
            ['pan', '移動'],
          ]}
          onChange={(v) => store.set({ tool: v, ...(v === 'draw' && { selection: null }) })}
        />
        <Choice
          label="正反面"
          value={face}
          options={[
            ['front', '正面'],
            ['back', '背面'],
          ]}
          onChange={(v) => store.set({ face: v })}
        />
        <Choice
          label="畫法"
          value={mode}
          options={[
            ['structure', '組織'],
            ['color', '配色'],
          ]}
          onChange={(v) => store.set({ mode: v })}
        />
        <fieldset className="choice">
          <legend className="sr-only">縮放</legend>
          <button type="button" aria-label="縮小" onClick={() => viewport.step(-1)}>
            －
          </button>
          <button type="button" onClick={() => viewport.fitAll()}>
            全覽
          </button>
          <button type="button" aria-label="放大" onClick={() => viewport.step(1)}>
            ＋
          </button>
        </fieldset>
        <span className="spacer" />
        <button
          type="button"
          onClick={() => void exportJson(session.project()).then((notice) => notice && store.set({ notice }))}
        >
          匯出 JSON
        </button>
        <button type="button" onClick={() => exportWif(session.project())}>
          匯出 WIF
        </button>
        <a className="button primary" href={hrefFor({ page: 'weave', id: session.state.id })}>
          織布
        </a>
      </header>
      {readOnly && (
        <p className="banner warn">
          這個專案正在另一個分頁編輯，這裡只能檢視。關閉那個分頁後就能在這裡修改。
        </p>
      )}
      {saveError && (
        <p className="banner bad" role="alert">
          {saveError}
          <button type="button" onClick={() => session.save()}>
            再試一次
          </button>
        </p>
      )}
      <SelectionBar session={session} />
      <main className="workspace">
        <EditorCanvas session={session} viewport={viewport} fit={getFit} />
        {notice && (
          <p className="notice" role="status">
            {notice}
            <button type="button" aria-label="關閉提示" onClick={() => store.set({ notice: null })}>
              ×
            </button>
          </p>
        )}
      </main>
      <aside className="panel">
        <div role="tablist" aria-label="面板" className="tabs">
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        <div role="tabpanel" aria-label={tab} className="panel-body">
          {tab === '檢查' && <CheckPanel session={session} viewport={viewport} fit={fit} />}
          {tab === '紗色' && <ColorPanel session={session} />}
          {tab === '尺寸' && <SizePanel session={session} />}
          {tab === '用紗' && <YarnPanel session={session} />}
        </div>
      </aside>
      <StatusBar session={session} viewport={viewport} fit={fit} />
    </div>
  )
}

function copySelection(session: EditorSession): void {
  const { selection, history } = session.state
  if (selection)
    session.store.set({
      clip: copy(history.present, selection),
      notice: '已複製。點選要貼上的位置，再按「貼上」。',
    })
}

function pasteHere(session: EditorSession): void {
  const { selection, cursor } = session.state
  if (selection) session.pasteAt({ region: selection.region, x: selection.x0, y: selection.y0 })
  else if (cursor) session.pasteAt(cursor)
}

function SelectionBar({ session }: { session: EditorSession }) {
  const selection = useStore(session.store, (s) => s.selection)
  const tool = useStore(session.store, (s) => s.tool)
  const hasClip = useStore(session.store, (s) => s.clip !== null)
  const readOnly = useStore(session.store, (s) => s.readOnly)
  const [timesX, setTimesX] = useState(2)
  const [timesY, setTimesY] = useState(1)
  if (tool !== 'select') return null
  if (!selection) return <p className="selection-bar hint">在任何一區拖曳，選取要複製、重複或鏡射的範圍。</p>
  const flip = (direction: 'horizontal' | 'vertical', text: string): ReactNode => (
    <button
      type="button"
      disabled={readOnly || !canMirror(selection, direction)}
      onClick={() => session.commit(mirror(session.state.history.present, selection, direction))}
    >
      {text}
    </button>
  )
  return (
    <div className="selection-bar">
      <button type="button" onClick={() => copySelection(session)}>
        複製
      </button>
      <button type="button" disabled={!hasClip || readOnly} onClick={() => pasteHere(session)}>
        貼上
      </button>
      {flip('horizontal', '水平鏡射')}
      {flip('vertical', '垂直鏡射')}
      <span className="divider" />
      <NumberField label="往右" value={timesX} min={1} max={500} integer onCommit={setTimesX} />
      <NumberField label="往上" value={timesY} min={1} max={500} integer onCommit={setTimesY} />
      <button
        type="button"
        disabled={readOnly || timesX * timesY === 1}
        onClick={() => {
          const { draft, clipped } = repeat(session.state.history.present, selection, timesX, timesY)
          session.commit(draft, clipped > 0 ? `超過布面上限，有 ${clipped} 格沒有重複。` : null)
        }}
      >
        重複
      </button>
    </div>
  )
}

function StatusBar({ session, viewport, fit }: { session: EditorSession; viewport: Viewport; fit: LoomFit }) {
  const { store } = session
  const cursor = useStore(store, (s) => s.cursor)
  const saving = useStore(store, (s) => s.saving > 0)
  const failed = useStore(store, (s) => s.saveError !== null)
  const fresh = useStore(store, isFresh)
  const analysis = useStore(store, (s) => s.analysis)
  const draft = useStore(store, draftOf)
  const zoom = useZoom(viewport.store)
  return (
    <footer className="status">
      <span className={fit.ok ? '' : 'bad'} data-testid="loom-usage">
        綜框 {fit.usedShafts}/8　踏板 {fit.usedTreadles}/10
      </span>
      <span data-testid="check-status">
        {!fresh || !analysis
          ? '檢查中…'
          : `${analysis.liftable ? '會散開' : '不會散開'}　浮線${analysis.floats.total ? `超過 ${analysis.floats.total} 條` : '正常'}`}
      </span>
      <span>
        {cursor ? describeCell(cursor) : `${draft.threading.length} 經 × ${draft.treadling.length} 緯`}
      </span>
      <span className="spacer" />
      <span>{zoom}</span>
      <span data-testid="save-status" role="status">
        {failed ? '未儲存' : saving ? '儲存中…' : '已儲存'}
      </span>
    </footer>
  )
}

function useZoom(store: Store<{ view: { scale: number } } & object>): string {
  return useStore(store, (s) =>
    s.view.scale >= 1 ? `每格 ${s.view.scale} 像素` : `每像素 ${(1 / s.view.scale).toFixed(1)} 格`,
  )
}
