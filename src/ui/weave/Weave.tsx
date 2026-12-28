import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildWeavingPlan, planFingerprint, type WeavingPlan } from '../../core/loom/plan'
import type { Project } from '../../core/project/project'
import { getProgress, type Progress, putProgress, storageMessage } from '../../storage/db'
import { NumberField } from '../NumberField'
import { hrefFor } from '../route'
import { PickTable, ThreadingTable, TieupTable, Yarn } from './PlanTables'
import { useWakeLock } from './useWakeLock'

export function usePlan(project: Project) {
  return useMemo(() => buildWeavingPlan(project.draft), [project])
}

export function PlanProblems({ id, problems }: { id: string; problems: string[] }) {
  return (
    <main className="weave message">
      <h1>這個設計還不能織</h1>
      <ul className="bad" data-testid="plan-problems">
        {problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <a className="button primary" href={hrefFor({ page: 'editor', id })}>
        回到設計
      </a>
    </main>
  )
}

export function Weave({ project, readOnly }: { project: Project; readOnly: boolean }) {
  const result = usePlan(project)
  const [progress, setProgress] = useState<Progress | null | undefined>(undefined)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    getProgress(project.id).then(
      (p) => {
        setError('')
        setProgress(p ?? null)
      },
      (e) => setError(e instanceof Error ? e.message : String(e)),
    )
  }, [project.id])
  useEffect(load, [load])
  if (!result.ok) return <PlanProblems id={project.id} problems={result.problems} />
  if (error)
    return (
      <main className="weave message">
        <h1>還不能開始織</h1>
        <p className="big" role="alert">
          讀不到織布進度。為了不蓋掉原本的進度，請先重試，或重新整理頁面。（{error}）
        </p>
        <div className="row">
          <button type="button" className="primary" onClick={load}>
            重試
          </button>
          <a className="button" href={hrefFor({ page: 'editor', id: project.id })}>
            回到設計
          </a>
        </div>
      </main>
    )
  if (progress === undefined) return null
  return <WeaveSession project={project} plan={result.plan} saved={progress} readOnly={readOnly} />
}

/** 進入織布模式時，比對上次的進度與目前的設計，決定要不要提醒。 */
function compare(plan: WeavingPlan, saved: Progress | null): { pick: number; notice: string } {
  if (!saved) return { pick: 0, notice: '' }
  const count = plan.picks.length
  if (saved.pick > count)
    return {
      pick: count - 1,
      notice: `設計改短了，目前只有 ${count} 緯，但上次已經織好 ${saved.pick} 緯。進度停在最後一緯。`,
    }
  if (saved.planPrint === '' || saved.planPrint === planFingerprint(plan))
    return { pick: saved.pick, notice: '' }
  const finished = saved.pick === count
  const from = finished ? '已織完' : `第 ${saved.pick + 1} 緯`
  if (saved.pick === 0) return { pick: 0, notice: '設計在上次之後修改過。開始前請重新核對穿綜與綁綜。' }
  return saved.wovenPrint === planFingerprint(plan, saved.pick)
    ? {
        pick: saved.pick,
        notice: `設計在上次織布之後修改過，已經織好的 ${saved.pick} 緯不受影響，進度保留在${from}。${finished ? '' : '後面的綁綜可能不同，繼續前請先核對。'}`,
      }
    : {
        pick: saved.pick,
        notice: `設計在上次織布之後修改過，已經織好的 ${saved.pick} 緯與目前的設計不同，進度保留在${from}。請先核對穿綜與綁綜，再決定要繼續還是從頭開始。`,
      }
}

function WeaveSession({
  project,
  plan,
  saved,
  readOnly,
}: {
  project: Project
  plan: WeavingPlan
  saved: Progress | null
  readOnly: boolean
}) {
  const initial = useMemo(() => compare(plan, saved), [plan, saved])
  const [pick, setPick] = useState(initial.pick)
  const [notice, setNotice] = useState(initial.notice)
  const [preparing, setPreparing] = useState(saved === null)
  const [error, setError] = useState('')
  // 目標緯數立即更新、寫入依序排隊，連續快點時每一下都算數。
  const target = useRef(initial.pick)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const planPrint = useMemo(() => planFingerprint(plan), [plan])
  const count = plan.picks.length
  const last = count - 1
  const wakeLock = useWakeLock()

  const goTo = useCallback(
    (next: number): Promise<void> => {
      if (readOnly) return Promise.resolve()
      const to = Math.min(count, Math.max(0, next))
      target.current = to
      queue.current = queue.current.then(async () => {
        try {
          // 先存好才更新畫面：看得到的緯數，重新整理後一定還在。
          await putProgress({
            projectId: project.id,
            pick: to,
            planPrint,
            wovenPrint: planFingerprint(plan, to),
          })
          setError('')
        } catch (e) {
          setError(`進度沒有存好，重新整理後會回到先前的緯數。${storageMessage(e)}`)
        }
        setPick(to)
      })
      return queue.current
    },
    [plan, planPrint, project.id, count, readOnly],
  )

  const active = !preparing && !notice
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement
      if (at.closest('input') || e.metaKey || e.ctrlKey || e.altKey) return
      // 焦點在按鈕或連結上時，空白鍵與 Enter 屬於那個按鈕。
      const onControl = at.closest('button, a') !== null
      // 藍牙踏板通常送出 PageDown 與 PageUp。
      const forward = ['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !onControl)
      const back = ['ArrowLeft', 'PageUp'].includes(e.key)
      if (!forward && !back && !(e.repeat && e.key === 'Enter' && onControl)) return
      e.preventDefault()
      // 踩住不放會一直送出重複訊號，只算第一下，否則一次就跳過很多緯。
      if (!e.repeat) goTo(target.current + (forward ? 1 : -1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, goTo])

  const banners = (
    <>
      {error && (
        <p className="banner bad" role="alert">
          {error}
        </p>
      )}
      {readOnly && <p className="banner warn">這個專案正在另一個分頁開啟，進度只能在那個分頁更新。</p>}
      {wakeLock === 'off' && (
        <p className="banner warn" data-testid="wake-lock">
          螢幕可能會自動變暗，請點一下畫面。提示沒有消失時，請關閉省電模式或延長自動鎖定時間。
        </p>
      )}
      {wakeLock === 'unsupported' && (
        <p className="banner warn" data-testid="wake-lock">
          這個瀏覽器不支援螢幕常亮，請先延長自動鎖定時間。
        </p>
      )}
    </>
  )
  const nav = (
    <nav className="weave-nav">
      <a className="button" href={hrefFor({ page: 'editor', id: project.id })}>
        回到設計
      </a>
      <strong>{project.name}</strong>
      <span className="spacer" />
      {!preparing && (
        <button type="button" onClick={() => setPreparing(true)}>
          穿綜與綁綜
        </button>
      )}
      <a className="button" href={hrefFor({ page: 'print', id: project.id })}>
        列印織布單
      </a>
    </nav>
  )

  if (notice)
    return (
      <main className="weave message">
        {nav}
        {banners}
        <h1>設計已修改</h1>
        <p className="big" data-testid="design-changed">
          {notice}
        </p>
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={readOnly}
            onClick={async () => {
              await goTo(initial.pick)
              setNotice('')
            }}
          >
            {initial.pick === count ? '維持已織完' : `從第 ${initial.pick + 1} 緯繼續`}
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={async () => {
              await goTo(0)
              setNotice('')
              setPreparing(true)
            }}
          >
            從第 1 緯重新開始
          </button>
        </div>
      </main>
    )

  if (preparing)
    return (
      <main className="weave prepare">
        {nav}
        {banners}
        <h1>開始前的準備</h1>
        <div className="row">
          <button
            type="button"
            className="primary big"
            disabled={readOnly}
            onClick={async () => {
              await goTo(target.current)
              setPreparing(false)
            }}
          >
            {pick === 0 ? '開始織第 1 緯' : pick === count ? '回到已織完' : `繼續織第 ${pick + 1} 緯`}
          </button>
        </div>
        <TieupTable plan={plan} />
        <ThreadingTable plan={plan} />
      </main>
    )

  if (pick === count)
    return (
      <main className="weave message">
        {nav}
        {banners}
        <h1>已織完</h1>
        <p className="big" role="status" data-testid="finished">
          全部 {count} 緯都織好了。
        </p>
        <div className="row">
          <button type="button" disabled={readOnly} onClick={() => goTo(target.current - 1)}>
            上一緯
          </button>
        </div>
      </main>
    )

  const now = plan.picks[pick]
  return (
    <main className="weave step">
      {nav}
      {banners}
      <p className="pick" aria-live="polite">
        第 <b data-testid="pick">{now.pick}</b> 緯<small>／共 {count} 緯</small>
      </p>
      <progress max={count} value={pick} aria-label="織布進度" />
      <div className="now">
        <div className="treadle-now">
          <span>踏板</span>
          <b data-testid="treadle">{now.treadle}</b>
        </div>
        <div className="yarn-now" data-testid="yarn-now">
          <span>緯紗</span>
          <Yarn color={now.color} />
        </div>
      </div>
      <ol className="treadle-row" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          <li key={i} className={i + 1 === now.treadle ? 'on' : ''}>
            {i + 1}
          </li>
        ))}
      </ol>
      <section className="next" aria-label="接下來三緯">
        <h2>接下來</h2>
        <ol data-testid="upcoming">
          {plan.picks.slice(pick + 1, pick + 4).map((p) => (
            <li key={p.pick}>
              <small>第 {p.pick} 緯</small>
              <b>踏板 {p.treadle}</b>
              <Yarn color={p.color} />
            </li>
          ))}
          {pick === last && <li>這是最後一緯。</li>}
        </ol>
      </section>
      <div className="controls">
        <button type="button" disabled={pick === 0 || readOnly} onClick={() => goTo(target.current - 1)}>
          上一緯
        </button>
        <JumpField last={last} pick={pick} onJump={goTo} />
        <button
          type="button"
          className="primary"
          disabled={readOnly}
          onClick={() => goTo(target.current + 1)}
        >
          {pick === last ? '織完了' : '下一緯'}
        </button>
      </div>
    </main>
  )
}

function JumpField({ last, pick, onJump }: { last: number; pick: number; onJump: (pick: number) => void }) {
  return (
    <NumberField
      label="跳到第幾緯"
      value={pick + 1}
      min={1}
      max={last + 1}
      integer
      onCommit={(n) => onJump(n - 1)}
    />
  )
}

export function PrintSheet({ project }: { project: Project }) {
  const result = usePlan(project)
  if (!result.ok) return <PlanProblems id={project.id} problems={result.problems} />
  const { plan } = result
  return (
    <main className="sheet">
      <nav className="weave-nav no-print">
        <a className="button" href={hrefFor({ page: 'weave', id: project.id })}>
          回到織布
        </a>
        <span className="spacer" />
        <button type="button" className="primary" onClick={() => window.print()}>
          列印
        </button>
      </nav>
      <h1>{project.name}　織布單</h1>
      <TieupTable plan={plan} />
      <ThreadingTable plan={plan} />
      <PickTable plan={plan} />
    </main>
  )
}
