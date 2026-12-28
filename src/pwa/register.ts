type Status = 'none' | 'ready' | 'update'

let status: Status = 'none'
let waiting: ServiceWorker | null = null
const listeners = new Set<() => void>()

const change = (next: Status) => {
  status = next
  for (const l of listeners) l()
}

export const offlineStatus = (): Status => status
export const subscribeOffline = (l: () => void): (() => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** 註冊離線支援。失敗時仍可連線使用，所以只記錄在主控台。 */
export function registerOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', async () => {
    try {
      const url = `${import.meta.env.BASE_URL}sw.js`
      const registration = await navigator.serviceWorker.register(url, { scope: import.meta.env.BASE_URL })
      const watch = (worker: ServiceWorker | null) => {
        if (!worker) return
        const check = () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            waiting = worker
            change('update')
          } else if (worker.state === 'activated') change('ready')
        }
        worker.addEventListener('statechange', check)
        check()
      }
      watch(registration.waiting ?? registration.installing ?? registration.active)
      registration.addEventListener('updatefound', () => watch(registration.installing))
    } catch (e) {
      console.warn('離線支援無法啟用', e)
    }
  })
}

export function applyUpdate(): void {
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
  waiting?.postMessage('activate')
}
