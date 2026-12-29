import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import type { Firestore } from 'firebase-admin/firestore'
import type { SentChars, SpeechLang } from './tts'
import { monthResetAt, usageMonth, usageState } from './ttsUsageRules'
import type { UsageState } from './ttsUsageRules'
import { parseMonthlyDoc, parseSettingsDoc } from './firestoreSchemas'

export interface UsageSummary {
  month: string
  limit: number
  usedChars: number
  okChars: number
  uncertainChars: number
  pendingChars: number
  remaining: number
  percent: number
  state: UsageState
  syntheses: number
  failures: number
  cacheHits: number
  chars: { en: number; ja: number }
  resetsAt: string
  hardStop: boolean
  allowPaid: boolean
}

interface UsageRequest {
  bookmarkId: string
  lang: SpeechLang
  voice: string
  chars: number
  requests: number
}

export interface UsageOutcome extends SentChars {
  errorCode?: string
}

export type EntryStatus = 'pending' | 'ok' | 'partial' | 'failed'

export class CapReachedError extends Error {
  constructor(
    readonly usage: UsageSummary,
    readonly chars: number
  ) {
    super('the free text-to-speech allowance for this month is used up')
    this.name = 'CapReachedError'
  }
}

export interface UsageStore {
  reserve(request: UsageRequest): Promise<{ entryId: string; month: string }>
  settle(entryId: string, outcome: UsageOutcome): Promise<void>
  recordCacheHit(): Promise<void>
  getUsage(): Promise<UsageSummary>
  updateSettings(patch: { hardStop?: boolean; allowPaidThisMonth?: boolean }): Promise<UsageSummary>
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

export function toUsageSummary({
  month,
  limit,
  monthly,
  settings,
}: {
  month: string
  limit: number
  monthly: unknown
  settings: unknown
}): UsageSummary {
  const counts = parseMonthlyDoc(monthly)
  const { okChars, uncertainChars, pendingChars } = counts
  const usedChars = okChars + uncertainChars + pendingChars
  const stored = parseSettingsDoc(settings)
  const hardStop = stored.hardStop !== false
  return {
    month,
    limit,
    usedChars,
    okChars,
    uncertainChars,
    pendingChars,
    remaining: Math.max(0, limit - usedChars),
    percent: Math.floor((usedChars * 100) / limit),
    state: usageState(usedChars, limit),
    syntheses: counts.syntheses,
    failures: counts.failures,
    cacheHits: counts.cacheHits,
    chars: counts.chars,
    resetsAt: monthResetAt(month).toISOString(),
    hardStop,
    allowPaid: !hardStop || stored.allowPaidMonth === month,
  }
}

export function entryStatus(outcome: UsageOutcome): Exclude<EntryStatus, 'pending'> {
  const failed =
    outcome.uncertainChars + outcome.rejectedChars > 0 || outcome.errorCode !== undefined
  if (!failed) return 'ok'
  return outcome.okChars > 0 ? 'partial' : 'failed'
}

export function createUsageStore({
  db,
  limit,
  now = () => new Date(),
}: {
  db: Firestore
  limit: number
  now?: () => Date
}): UsageStore {
  const monthlyRef = (month: string) => db.collection('ttsUsageMonthly').doc(month)
  const settingsRef = db.collection('settings').doc('tts')

  async function getUsage(): Promise<UsageSummary> {
    const month = usageMonth(now())
    const [monthly, settings] = await Promise.all([monthlyRef(month).get(), settingsRef.get()])
    return toUsageSummary({
      month,
      limit,
      monthly: monthly.data(),
      settings: settings.data(),
    })
  }

  return {
    async reserve(request) {
      const at = now()
      const month = usageMonth(at)
      const entryRef = db.collection('ttsUsage').doc()
      await db.runTransaction(async (tx) => {
        const [monthly, settings] = await Promise.all([
          tx.get(monthlyRef(month)),
          tx.get(settingsRef),
        ])
        const usage = toUsageSummary({
          month,
          limit,
          monthly: monthly.data(),
          settings: settings.data(),
        })
        if (!usage.allowPaid && usage.usedChars + request.chars > limit) {
          throw new CapReachedError(usage, request.chars)
        }
        tx.create(entryRef, {
          ...request,
          month,
          status: 'pending',
          okChars: 0,
          uncertainChars: 0,
          rejectedChars: 0,
          createdAt: Timestamp.fromDate(at),
        })
        tx.set(
          monthlyRef(month),
          { pendingChars: FieldValue.increment(request.chars), updatedAt: Timestamp.fromDate(at) },
          { merge: true }
        )
      })
      return { entryId: entryRef.id, month }
    },

    async settle(entryId, outcome) {
      const entryRef = db.collection('ttsUsage').doc(entryId)
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(entryRef)
        const entry = snap.data() as
          { status?: unknown; month?: unknown; chars?: unknown; lang?: unknown } | undefined
        if (!entry || entry.status !== 'pending' || typeof entry.month !== 'string') return
        const status = entryStatus(outcome)
        const at = Timestamp.fromDate(now())
        const billed = outcome.okChars + outcome.uncertainChars
        tx.update(entryRef, {
          status,
          okChars: outcome.okChars,
          uncertainChars: outcome.uncertainChars,
          rejectedChars: outcome.rejectedChars,
          ...(outcome.errorCode !== undefined ? { errorCode: outcome.errorCode } : {}),
          settledAt: at,
        })
        tx.set(
          monthlyRef(entry.month),
          {
            pendingChars: FieldValue.increment(-count(entry.chars)),
            okChars: FieldValue.increment(outcome.okChars),
            uncertainChars: FieldValue.increment(outcome.uncertainChars),
            rejectedChars: FieldValue.increment(outcome.rejectedChars),
            syntheses: FieldValue.increment(1),
            failures: FieldValue.increment(status === 'ok' ? 0 : 1),
            ...(entry.lang === 'en' || entry.lang === 'ja'
              ? { chars: { [entry.lang]: FieldValue.increment(billed) } }
              : {}),
            updatedAt: at,
          },
          { merge: true }
        )
      })
    },

    async recordCacheHit() {
      const at = now()
      await monthlyRef(usageMonth(at)).set(
        { cacheHits: FieldValue.increment(1), updatedAt: Timestamp.fromDate(at) },
        { merge: true }
      )
    },

    getUsage,

    async updateSettings(patch) {
      const month = usageMonth(now())
      await settingsRef.set(
        {
          ...(patch.hardStop !== undefined ? { hardStop: patch.hardStop } : {}),
          ...(patch.allowPaidThisMonth !== undefined
            ? { allowPaidMonth: patch.allowPaidThisMonth ? month : null }
            : {}),
        },
        { merge: true }
      )
      return getUsage()
    },
  }
}
