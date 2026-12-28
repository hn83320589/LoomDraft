import { useEffect, useState } from 'react'

type WakeLockState = 'pending' | 'on' | 'off' | 'unsupported'

/**
 * 元件存在期間讓螢幕保持常亮。
 *
 * 頁面隱藏或省電時系統會收回，收回後必須重新要求；Safari 重新整理後要等使用者點擊才核准。
 * 所以除了進入與回到頁面時，每次點擊或按鍵只要發現沒有常亮就再要求一次。
 */
export function useWakeLock(): WakeLockState {
  const [state, setState] = useState<WakeLockState>(navigator.wakeLock ? 'pending' : 'unsupported')
  useEffect(() => {
    if (!navigator.wakeLock) return
    let alive = true
    let pending = false
    let held: WakeLockSentinel | null = null
    const visible = () => document.visibilityState === 'visible'
    const acquire = async () => {
      if (pending || !visible() || (held && !held.released)) return
      pending = true
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (!alive) return await lock.release()
        held = lock
        lock.addEventListener('release', () => {
          // 頁面隱藏時收回是正常的，回來會再要求，不必提示。
          if (alive && held === lock && visible()) setState('off')
        })
        setState(lock.released ? 'off' : 'on')
      } catch (e) {
        console.warn('無法讓螢幕保持常亮', e)
        if (alive && visible()) setState('off')
      } finally {
        pending = false
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', acquire)
    window.addEventListener('click', acquire)
    window.addEventListener('keydown', acquire)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', acquire)
      window.removeEventListener('click', acquire)
      window.removeEventListener('keydown', acquire)
      held?.release().catch((e) => console.warn('無法釋放螢幕常亮', e))
    }
  }, [])
  return state
}
