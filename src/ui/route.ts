import { useSyncExternalStore } from 'react'

export type Route = { page: 'home' } | { page: 'editor' | 'weave' | 'print'; id: string }

/** 使用網址雜湊：GitHub Pages 沒有伺服器轉址，重新整理時才能回到同一頁。 */
export function parseRoute(hash: string): Route {
  const [, kind, id, page] = hash.split('/')
  if (kind !== 'p' || !id) return { page: 'home' }
  return { page: page === 'weave' || page === 'print' ? page : 'editor', id }
}

export const hrefFor = (r: Route): string =>
  r.page === 'home' ? '#/' : `#/p/${r.id}${r.page === 'editor' ? '' : `/${r.page}`}`

export const navigate = (r: Route): void => {
  window.location.hash = hrefFor(r)
}

const subscribe = (f: () => void) => {
  window.addEventListener('hashchange', f)
  return () => window.removeEventListener('hashchange', f)
}

export const useHash = (): string => useSyncExternalStore(subscribe, () => window.location.hash)
