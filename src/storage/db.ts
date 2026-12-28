import { type DBSchema, type IDBPDatabase, openDB } from 'idb'
import type { Project } from '../core/project/project'

/** 織布進度與專案分開存放，自動儲存設計時不會覆蓋進度。 */
export interface Progress {
  readonly projectId: string
  /** 目前要織的那一緯，從 0 開始。 */
  readonly pick: number
  /** 整份織布單的指紋；空字串代表進度來自其他裝置，沒有可比對的內容。 */
  readonly planPrint: string
  /** 已經織好的部分（目前這一緯之前）的指紋。 */
  readonly wovenPrint: string
}

interface Schema extends DBSchema {
  projects: { key: string; value: Project }
  progress: { key: string; value: Progress }
  /** 專案 id → 上次匯出 JSON 的時間。 */
  backups: { key: string; value: number }
}

let opening: Promise<IDBPDatabase<Schema>> | null = null

function db(): Promise<IDBPDatabase<Schema>> {
  opening ??= openDB<Schema>('loomdraft', 1, {
    upgrade(d) {
      d.createObjectStore('projects', { keyPath: 'id' })
      d.createObjectStore('progress', { keyPath: 'projectId' })
      d.createObjectStore('backups')
    },
    // 連線中斷或版本升級時，下次操作重新開啟。
    terminated() {
      opening = null
    },
    blocking(_current, _blocked, event) {
      ;(event.target as IDBDatabase).close()
      opening = null
    },
  }).catch((e) => {
    opening = null
    throw e
  })
  return opening
}

export const listProjects = async (): Promise<Project[]> =>
  (await (await db()).getAll('projects')).sort((a, b) => b.updatedAt - a.updatedAt)
export const getProject = async (id: string) => (await db()).get('projects', id)
export const putProject = async (p: Project) => {
  await (await db()).put('projects', p)
}

export async function deleteProject(id: string): Promise<void> {
  const tx = (await db()).transaction(['projects', 'progress', 'backups'], 'readwrite')
  await Promise.all([
    tx.objectStore('projects').delete(id),
    tx.objectStore('progress').delete(id),
    tx.objectStore('backups').delete(id),
    tx.done,
  ])
}

export const getProgress = async (id: string) => (await db()).get('progress', id)
export const listProgress = async () => (await db()).getAll('progress')

/** 交易完成後才回傳；呼叫端據此確定進度已經存好。 */
export async function putProgress(p: Progress): Promise<void> {
  const tx = (await db()).transaction('progress', 'readwrite')
  await Promise.all([tx.store.put(p), tx.done])
}

export const markBackup = async (id: string, at: number) => {
  await (await db()).put('backups', at, id)
}

export async function listBackups(): Promise<Map<string, number>> {
  const tx = (await db()).transaction('backups')
  const [keys, values] = await Promise.all([tx.store.getAllKeys(), tx.store.getAll()])
  return new Map(keys.map((k, i) => [k, values[i]]))
}

export function storageMessage(e: unknown): string {
  if (e instanceof DOMException && e.name === 'QuotaExceededError')
    return '瀏覽器空間不足，變更沒有儲存。請刪除不需要的專案，或先匯出 JSON。'
  return `無法存取瀏覽器的資料庫，變更沒有儲存。請匯出 JSON 保留設計。（${e instanceof Error ? e.message : String(e)}）`
}
