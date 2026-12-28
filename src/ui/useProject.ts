import { useEffect, useState } from 'react'
import type { Project } from '../core/project/project'
import { getProject, storageMessage } from '../storage/db'

export type Loaded =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'error'; message: string }
  | { state: 'ready'; project: Project; readOnly: boolean }

/**
 * 讀取專案並取得編輯鎖。同一專案同時只有一個分頁能修改；
 * 其他分頁先以唯讀開啟，等對方關閉後重新讀取，自動變成可編輯。
 */
export function useProject(id: string): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' })
  useEffect(() => {
    let alive = true
    const abort = new AbortController()
    let release = () => {}
    const load = async (readOnly: boolean) => {
      try {
        const project = await getProject(id)
        if (alive) setLoaded(project ? { state: 'ready', project, readOnly } : { state: 'missing' })
      } catch (e) {
        if (alive) setLoaded({ state: 'error', message: storageMessage(e) })
      }
    }
    setLoaded({ state: 'loading' })
    if (!navigator.locks) {
      void load(false)
      return () => {
        alive = false
      }
    }
    // 重新整理時，舊頁面可能晚一點才釋放鎖，稍等再判定為唯讀。
    const timer = setTimeout(() => void load(true), 400)
    navigator.locks
      .request(`loomdraft:${id}`, { signal: abort.signal }, async () => {
        clearTimeout(timer)
        if (!alive) return
        await load(false)
        await new Promise<void>((resolve) => {
          release = resolve
          if (!alive) resolve()
        })
      })
      .catch((e) => {
        if (!abort.signal.aborted) throw e
      })
    return () => {
      alive = false
      clearTimeout(timer)
      release()
      abort.abort()
    }
  }, [id])
  return loaded
}
