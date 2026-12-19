export const CHARS_PER_SUMMARY = 3490
const ABBREVIATION = /^[A-Z]{2,5}$/
const NAME_LOCALES = ['en-US', 'ja-JP', 'en-GB']

export function viewerTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

function zoneName(date: Date, timeZone: string): string {
  const names = NAME_LOCALES.map(
    (locale) =>
      new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'short' })
        .formatToParts(date)
        .find((part) => part.type === 'timeZoneName')?.value ?? ''
  )
  return names.find((name) => ABBREVIATION.test(name)) ?? names[0]
}

function clock(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)
}

export function resetDay(iso: string, timeZone = viewerTimeZone()): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(
    new Date(iso)
  )
}

export function formatReset(iso: string, timeZone = viewerTimeZone()): string {
  const date = new Date(iso)
  const pacific = clock(date, 'America/Los_Angeles')
  return `${resetDay(iso, timeZone)}, ${clock(date, timeZone)} ${zoneName(date, timeZone)} (${pacific} PT)`
}

export function formatChars(value: number): string {
  return value.toLocaleString('en-US')
}

export function summariesLeft(remaining: number): number {
  return Math.floor(remaining / CHARS_PER_SUMMARY)
}

export function monthName(month: string): string {
  const [year, index] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, index - 1, 15))
  )
}
