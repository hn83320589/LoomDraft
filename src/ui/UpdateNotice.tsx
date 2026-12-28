import { useSyncExternalStore } from 'react'
import { applyUpdate, offlineStatus, subscribeOffline } from '../pwa/register'

/** 新版本不會自動套用，以免在織布途中重新載入。 */
export function UpdateNotice() {
  const status = useSyncExternalStore(subscribeOffline, offlineStatus)
  if (status !== 'update') return null
  return (
    <p className="banner">
      有新版本可以使用。
      <button type="button" onClick={applyUpdate}>
        更新
      </button>
    </p>
  )
}
