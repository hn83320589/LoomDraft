import { toJson } from '../core/project/json'
import type { Project, ProjectContent } from '../core/project/project'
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

/** 專案檔包含織布進度，換到平板可以接著織。 */
export async function exportJson(p: Project): Promise<void> {
  const progress = await getProgress(p.id)
  download(p.name, 'json', toJson(p, progress?.pick), 'application/json')
  await markBackup(p.id, Date.now())
}

export function exportWif(p: Project): void {
  const date = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  download(p.name, 'wif', writeWif(p, { date, developers: REPO_URL, version: __APP_VERSION__ }), 'text/plain')
}

export async function createProject(content: ProjectContent, pick?: number): Promise<string> {
  const now = Date.now()
  const id = crypto.randomUUID()
  await putProject({ ...content, id, createdAt: now, updatedAt: now })
  if (pick !== undefined) await putProgress({ projectId: id, pick, planPrint: '', wovenPrint: '' })
  // 請瀏覽器不要在空間不足時自動清除；使用者可以拒絕，不影響使用。
  void navigator.storage?.persist?.().catch(() => false)
  return id
}
