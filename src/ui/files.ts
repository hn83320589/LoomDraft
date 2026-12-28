import { toJson } from '../core/project/json'
import type { ProgressMark, Project, ProjectContent } from '../core/project/project'
import { writeWif } from '../core/wif/write'
import { getProgress, markBackup, putProgress, putProject } from '../storage/db'

export const REPO_URL = 'https://github.com/hn83320589/LoomDraft'

function download(name: string, extension: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${name.replace(/[\\/:*?"<>|]/g, '_')}.${extension}`
  a.click()
  // 部分瀏覽器在 click 之後才開始讀取內容。
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * 專案檔包含織布進度，換到平板可以接著織。
 * 資料庫失效時正是最需要匯出的時候，所以讀不到進度也照樣下載。傳回要告訴使用者的事，沒有就是 null。
 */
export async function exportJson(p: Project): Promise<string | null> {
  let progress: ProgressMark | undefined
  let notice: string | null = null
  try {
    progress = await getProgress(p.id)
  } catch (e) {
    console.error('讀取進度失敗', e)
    notice = '已匯出設計，但讀不到織布進度，檔案裡沒有進度。'
  }
  download(p.name, 'json', toJson(p, progress), 'application/json')
  try {
    await markBackup(p.id, Date.now())
  } catch (e) {
    console.error('記錄備份時間失敗', e)
    notice ??= '已匯出，但無法記錄備份時間，首頁不會顯示這次備份。'
  }
  return notice
}

export function exportWif(p: Project): void {
  const date = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  download(p.name, 'wif', writeWif(p, { date, developers: REPO_URL, version: __APP_VERSION__ }), 'text/plain')
}

export async function createProject(content: ProjectContent, progress?: ProgressMark): Promise<string> {
  const now = Date.now()
  const id = crypto.randomUUID()
  await putProject({ ...content, id, createdAt: now, updatedAt: now })
  if (progress) await putProgress({ ...progress, projectId: id })
  // 請瀏覽器不要在空間不足時自動清除；使用者可以拒絕，不影響使用。
  void navigator.storage?.persist?.().catch(() => false)
  return id
}
