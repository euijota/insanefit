import { useEffect, useState } from 'react'

interface WakeLockSentinelLike {
  readonly released: boolean
  release: () => Promise<void>
  addEventListener?: (type: 'release', listener: () => void) => void
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>
  }
}

export function useWakeLock(enabled: boolean): { supported: boolean; active: boolean } {
  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as NavigatorWithWakeLock).wakeLock?.request === 'function'

  const [lockHeld, setLockHeld] = useState(false)

  useEffect(() => {
    if (!enabled || !supported) {
      return
    }

    let disposed = false
    let sentinel: WakeLockSentinelLike | null = null

    const releaseSentinel = async () => {
      if (!sentinel) return
      const current = sentinel
      sentinel = null
      try {
        if (!current.released) {
          await current.release()
        }
      } catch {
        // Ignore release errors when document is already inactive
      }
      if (!disposed) {
        setLockHeld(false)
      }
    }

    const requestWakeLock = async () => {
      if (disposed) return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      if (sentinel && !sentinel.released) return

      try {
        const nav = navigator as NavigatorWithWakeLock
        const nextSentinel = await nav.wakeLock?.request('screen')
        if (!nextSentinel) return
        if (disposed) {
          await nextSentinel.release().catch(() => undefined)
          return
        }
        sentinel = nextSentinel
        setLockHeld(true)
        nextSentinel.addEventListener?.('release', () => {
          if (sentinel === nextSentinel) {
            sentinel = null
          }
          if (!disposed) {
            setLockHeld(false)
          }
        })
      } catch {
        if (!disposed) {
          setLockHeld(false)
        }
      }
    }

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void requestWakeLock()
      }
    }

    void requestWakeLock()
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    return () => {
      disposed = true
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
      void releaseSentinel()
    }
  }, [enabled, supported])

  return { supported, active: enabled && supported && lockHeld }
}
