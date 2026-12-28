import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_PICKS, MAX_WARPS } from '../../core/draft/types'
import { fromJson } from '../../core/project/json'
import { cleanName, type ProgressMark, type Project, type ProjectContent } from '../../core/project/project'
import { blankContent, SAMPLES } from '../../core/project/samples'
import { decodeText } from '../../io/decode'
import {
  deleteProject,
  getProject,
  listBackups,
  listProgress,
  listProjects,
  storageMessage,
} from '../../storage/db'
import { ClothPreview } from '../ClothPreview'
import { createProject, exportJson, REPO_URL } from '../files'
import { formatTime } from '../format'
import { NumberField } from '../NumberField'
import { hrefFor, navigate } from '../route'
import { UpdateNotice } from '../UpdateNotice'
import { WifImport } from './WifImport'

interface Data {
  projects: Project[]
  picks: Map<string, number>
  backups: Map<string, number>
}

export function Home() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [wif, setWif] = useState<{ text: string; warning?: string | undefined } | null>(null)
  const [size, setSize] = useState({ warps: 40, picks: 40 })
  const fileRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    try {
      const [projects, progress, backups] = await Promise.all([listProjects(), listProgress(), listBackups()])
      setData({ projects, picks: new Map(progress.map((p) => [p.projectId, p.pick])), backups })
    } catch (e) {
      setError(storageMessage(e))
    }
  }, [])
  useEffect(() => void refresh(), [refresh])

  const open = async (content: ProjectContent, progress?: ProgressMark) => {
    try {
      navigate({ page: 'editor', id: await createProject(content, progress) })
    } catch (e) {
      setError(storageMessage(e))
    }
  }

  const importFile = async (file: File) => {
    setError('')
    const { text, warning } = decodeText(new Uint8Array(await file.arrayBuffer()))
    if (text.trimStart().startsWith('{')) {
      const r = fromJson(text)
      if (r.ok) await open(r.content, r.progress)
      else setError(`無法匯入「${file.name}」：${r.error}`)
    } else setWif({ text, warning })
  }

  return (
    <div className="home">
      <header>
        <h1>LoomDraft</h1>
        <p>手織組織圖設計台・八片綜、十踏板沉綜織機</p>
      </header>
      <UpdateNotice />
      {error && (
        <p className="banner bad" role="alert">
          {error}
        </p>
      )}
      {wif && <WifImport source={wif} onCancel={() => setWif(null)} onAccept={(c) => void open(c)} />}

      <section aria-labelledby="mine">
        <h2 id="mine">我的專案</h2>
        <div className="actions">
          <NumberField
            label="經紗"
            value={size.warps}
            min={1}
            max={MAX_WARPS}
            integer
            onCommit={(warps) => setSize((s) => ({ ...s, warps }))}
          />
          <NumberField
            label="緯紗"
            value={size.picks}
            min={1}
            max={MAX_PICKS}
            integer
            onCommit={(picks) => setSize((s) => ({ ...s, picks }))}
          />
          <button
            type="button"
            className="primary"
            onClick={() => void open(blankContent('新的設計', size.warps, size.picks))}
          >
            建立新設計
          </button>
          <button type="button" onClick={() => fileRef.current?.click()}>
            匯入 WIF 或 JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".wif,.json,text/plain,application/json"
            aria-label="選擇要匯入的檔案"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void importFile(file)
            }}
          />
        </div>
        {data?.projects.length === 0 && <p>還沒有專案。從下面挑一個範例開始，或建立新設計。</p>}
        <ul className="cards">
          {data?.projects.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              pick={data.picks.get(p.id)}
              backup={data.backups.get(p.id)}
              onChange={refresh}
              onError={setError}
            />
          ))}
        </ul>
        <p className="hint">
          專案只存在這台裝置的這個瀏覽器。要在平板上織，請在這裡「匯出 JSON」，把檔案傳到平板後再匯入，
          織布進度會一起帶過去。iPad 的 Safari 可能清除久未使用的網站資料，請把 LoomDraft
          加入主畫面，並定期匯出備份。
        </p>
      </section>

      <section aria-labelledby="samples">
        <h2 id="samples">範例</h2>
        <ul className="cards">
          {SAMPLES.map((s) => (
            <li key={s.id}>
              <button type="button" className="card" onClick={() => void open(s.content)}>
                <ClothPreview draft={s.content.draft} width={216} height={120} label="" />
                <strong>{s.content.name}</strong>
                <span>{s.note}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <footer>
        <a href={REPO_URL}>原始碼與說明</a>　版本 {__APP_VERSION__}
      </footer>
    </div>
  )
}

function ProjectCard({
  project: p,
  pick,
  backup,
  onChange,
  onError,
}: {
  project: Project
  pick: number | undefined
  backup: number | undefined
  onChange: () => Promise<void>
  onError: (message: string) => void
}) {
  const [confirming, setConfirming] = useState(false)
  const attempt = (work: () => Promise<unknown>) => {
    work()
      .then(onChange)
      .catch((e) => onError(storageMessage(e)))
  }
  /** 開著首頁時，專案可能已在另一個分頁修改，所以先重新讀取。 */
  const withLatest = (work: (latest: Project) => Promise<unknown>) =>
    attempt(async () => {
      const latest = await getProject(p.id)
      if (latest) await work(latest)
      else onError('這個專案已經在另一個分頁刪除。')
    })
  const picks = p.draft.treadling.length
  return (
    <li>
      <a className="card" href={hrefFor({ page: 'editor', id: p.id })}>
        <ClothPreview draft={p.draft} width={216} height={120} label="" />
        <strong>{p.name}</strong>
        <span>
          {p.draft.threading.length} 經 × {picks} 緯・{formatTime(p.updatedAt)} 修改
        </span>
        {pick !== undefined && (
          <span>
            {pick === picks
              ? `已織完，共 ${picks} 緯`
              : `織到第 ${Math.min(pick, picks - 1) + 1} 緯／共 ${picks} 緯`}
          </span>
        )}
        <span className={backup === undefined || backup < p.updatedAt ? 'warn' : ''}>
          {backup === undefined
            ? '尚未備份'
            : backup < p.updatedAt
              ? `${formatTime(backup)} 備份後又有修改`
              : `${formatTime(backup)} 已備份`}
        </span>
      </a>
      <div className="row">
        <a className="button" href={hrefFor({ page: 'weave', id: p.id })}>
          織布
        </a>
        <button
          type="button"
          onClick={() =>
            withLatest(async (latest) => {
              const notice = await exportJson(latest)
              if (notice) onError(notice)
            })
          }
        >
          匯出 JSON
        </button>
        <button
          type="button"
          onClick={() =>
            withLatest(({ id: _id, createdAt: _c, updatedAt: _u, ...content }) =>
              createProject({ ...content, name: cleanName(`${content.name} 副本`) }),
            )
          }
        >
          複製
        </button>
        {confirming ? (
          <>
            <button type="button" className="danger" onClick={() => attempt(() => deleteProject(p.id))}>
              確定刪除
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              取消
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)}>
            刪除
          </button>
        )}
      </div>
    </li>
  )
}
