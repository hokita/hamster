import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from '../api'
import type { UsageSummary } from '../api'
import { UsageContext } from './useUsage'
import type { UsageApi } from './useUsage'

export function UsageProvider({ children }: { children: ReactNode }) {
  const [usage, setUsage] = useState<UsageSummary | null>(null)

  const refresh = useCallback(async () => {
    try {
      setUsage(await api.getTtsUsage())
    } catch {
      setUsage(null)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    api
      .getTtsUsage()
      .then((result) => {
        if (!cancelled) setUsage(result)
      })
      .catch(() => {
        if (!cancelled) setUsage(null)
      })
    function onVisible() {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const setHardStop = useCallback(async (on: boolean) => {
    setUsage(await api.updateTtsSettings({ hardStop: on }))
  }, [])

  const allowPaidThisMonth = useCallback(async () => {
    setUsage(await api.updateTtsSettings({ allowPaidThisMonth: true }))
  }, [])

  const value = useMemo<UsageApi>(
    () => ({
      usage,
      enabled: usage !== null,
      refresh,
      apply: setUsage,
      setHardStop,
      allowPaidThisMonth,
    }),
    [usage, refresh, setHardStop, allowPaidThisMonth]
  )

  return <UsageContext.Provider value={value}>{children}</UsageContext.Provider>
}
