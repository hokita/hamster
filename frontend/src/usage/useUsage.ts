import { createContext, useContext } from 'react'
import type { UsageSummary } from '../api'

export interface UsageApi {
  usage: UsageSummary | null
  enabled: boolean
  refresh(): Promise<void>
  apply(usage: UsageSummary): void
  setHardStop(on: boolean): Promise<void>
  allowPaidThisMonth(): Promise<void>
}

const DISABLED: UsageApi = {
  usage: null,
  enabled: false,
  refresh: async () => undefined,
  apply: () => undefined,
  setHardStop: async () => undefined,
  allowPaidThisMonth: async () => undefined,
}

export const UsageContext = createContext<UsageApi>(DISABLED)

export function useUsage(): UsageApi {
  return useContext(UsageContext)
}
