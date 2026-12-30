import { useEffect, useRef, useState } from 'react'
import { collectHeadlines, type AutoResult, type Group } from './automatic'

// Separate from bookmarks, imported profiles and shared URLs. Only the opt-in
// is persistent. Changing the approved set of domains requires a new key.
const key = 'ss-auto-headlines-v1'
function optedIn() {
  try { return localStorage.getItem(key) === 'true' } catch { return false }
}

export function useHeadlines(open: boolean, groups: Group[]) {
  const [enabled, setEnabled] = useState(optedIn)
  const [temporary, setTemporary] = useState(false)
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible')
  const [results, setResults] = useState(() => new Map<string, AutoResult>())
  const cache = useRef(new Map<string, AutoResult>())
  const running = useRef<AbortController | null>(null)

  function setMode(on: boolean) {
    if (!on) {
      running.current?.abort()
      cache.current.clear()
      setResults(new Map())
    }
    setEnabled(on)
  }

  function toggle(on: boolean) {
    try {
      if (on) localStorage.setItem(key, 'true')
      else localStorage.removeItem(key)
      setTemporary(false)
    } catch { setTemporary(true) }
    setMode(on)
  }

  useEffect(() => {
    function refresh() {
      if (document.visibilityState !== 'visible') running.current?.abort()
      setVisible(document.visibilityState === 'visible')
    }
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        setMode(optedIn())
        setTemporary(false)
      }
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('storage', sync)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('storage', sync)
    }
  }, [])

  useEffect(() => {
    if (!open || !enabled || !visible || !groups.length) return
    const controller = new AbortController()
    running.current = controller
    // Coalesce rapid navigation and React development remounts. The queue
    // belongs to the whole selected edition, independent of list pagination.
    const start = setTimeout(() => {
      void collectHeadlines(groups, cache.current, controller.signal, (id, value) => {
        cache.current.set(id, value)
        setResults(new Map(cache.current))
      })
    }, 100)
    return () => {
      clearTimeout(start)
      controller.abort()
      running.current = null
    }
  }, [open, enabled, groups, visible])

  return { enabled, temporary, toggle, results }
}
