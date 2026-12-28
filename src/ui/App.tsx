import { useMemo } from 'react'
import { Editor } from './editor/Editor'
import { Home } from './home/Home'
import { hrefFor, parseRoute, useHash } from './route'
import { useProject } from './useProject'
import { PrintSheet, Weave } from './weave/Weave'

export function App() {
  const hash = useHash()
  const route = useMemo(() => parseRoute(hash), [hash])
  if (route.page === 'home') return <Home />
  // 換專案或換頁時重新讀取，確保看到的是已經存好的內容。
  return <ProjectPage key={`${route.id}/${route.page}`} id={route.id} page={route.page} />
}

function ProjectPage({ id, page }: { id: string; page: 'editor' | 'weave' | 'print' }) {
  const loaded = useProject(id)
  if (loaded.state === 'loading') return <p className="loading">讀取中…</p>
  if (loaded.state !== 'ready')
    return (
      <main className="weave message">
        <h1>{loaded.state === 'missing' ? '這台裝置上找不到這個專案' : '無法讀取專案'}</h1>
        <p>
          {loaded.state === 'missing'
            ? '專案只存在建立它的瀏覽器。請在原本的裝置匯出 JSON，再到這裡匯入。'
            : loaded.message}
        </p>
        <a className="button primary" href={hrefFor({ page: 'home' })}>
          回到專案清單
        </a>
      </main>
    )
  const { project, readOnly } = loaded
  if (page === 'editor') return <Editor project={project} readOnly={readOnly} />
  if (page === 'weave') return <Weave key={String(readOnly)} project={project} readOnly={readOnly} />
  return <PrintSheet project={project} />
}
