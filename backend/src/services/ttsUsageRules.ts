export const FREE_CHARS_DEFAULT = 1_000_000
export const WARN_SHARE = 0.8
export const USAGE_TIME_ZONE = 'America/Los_Angeles'

export type UsageState = 'ok' | 'warn' | 'over'

const monthFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: USAGE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
})

const hourFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: USAGE_TIME_ZONE,
  hour: 'numeric',
  hourCycle: 'h23',
})

const PACIFIC_OFFSETS_HOURS = [7, 8]

export function billableChars(text: string): number {
  return [...text].length
}

export function usageMonth(at: Date): string {
  const parts = monthFormat.formatToParts(at)
  const year = parts.find((p) => p.type === 'year')?.value
  const month = parts.find((p) => p.type === 'month')?.value
  return `${year}-${month}`
}

export function monthResetAt(month: string): Date {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month)
  if (!match) throw new Error(`invalid usage month: ${month}`)
  const year = Number(match[1])
  const monthIndex = Number(match[2])
  for (const offset of PACIFIC_OFFSETS_HOURS) {
    const candidate = new Date(Date.UTC(year, monthIndex, 1, offset))
    if (Number(hourFormat.format(candidate)) === 0) return candidate
  }
  throw new Error(`no Pacific midnight found after ${month}`)
}

export function usageState(used: number, limit: number): UsageState {
  if (used >= limit) return 'over'
  if (used >= limit * WARN_SHARE) return 'warn'
  return 'ok'
}
