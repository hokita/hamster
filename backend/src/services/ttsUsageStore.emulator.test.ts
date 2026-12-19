import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { clearFirestore, ensureApp, requireEmulators } from '../testing/emulator'
import { CapReachedError, createUsageStore } from './ttsUsageStore'

const DEC = new Date('2026-12-19T03:00:00.000Z')
const JAN = new Date('2027-01-01T08:00:00.000Z')

function store({ limit = 10_000, at = DEC }: { limit?: number; at?: Date | (() => Date) } = {}) {
  const now = typeof at === 'function' ? at : () => at
  return createUsageStore({ db: getFirestore(), limit, now })
}

async function monthly(month: string) {
  return (await getFirestore().collection('ttsUsageMonthly').doc(month).get()).data()
}

async function entry(id: string) {
  return (await getFirestore().collection('ttsUsage').doc(id).get()).data()
}

async function seedUsed(month: string, okChars: number) {
  await getFirestore().collection('ttsUsageMonthly').doc(month).set({ okChars })
}

const request = {
  bookmarkId: 'b1',
  lang: 'en' as const,
  voice: 'en-US-Chirp3-HD-Kore',
  chars: 3000,
  requests: 2,
}

beforeAll(() => {
  requireEmulators()
  ensureApp()
})

beforeEach(async () => {
  await clearFirestore()
})

describe('reserve', () => {
  it('writes a pending entry and adds pendingChars', async () => {
    const { entryId, month } = await store().reserve(request)

    expect(month).toBe('2026-12')
    expect(await entry(entryId)).toMatchObject({
      bookmarkId: 'b1',
      lang: 'en',
      voice: 'en-US-Chirp3-HD-Kore',
      chars: 3000,
      requests: 2,
      month: '2026-12',
      status: 'pending',
      okChars: 0,
      uncertainChars: 0,
      rejectedChars: 0,
    })
    expect((await entry(entryId))?.createdAt).toBeInstanceOf(Timestamp)
    expect(await monthly('2026-12')).toMatchObject({ pendingChars: 3000 })
  })

  it('counts pending chars as used', async () => {
    const s = store()
    await s.reserve(request)

    const usage = await s.getUsage()
    expect(usage).toMatchObject({
      usedChars: 3000,
      pendingChars: 3000,
      remaining: 7000,
      percent: 30,
    })
  })

  it('admits only reservations that fit under the cap', async () => {
    await seedUsed('2026-12', 6000)
    const s = store()

    const results = await Promise.allSettled([s.reserve(request), s.reserve(request)])

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((r) => r.status === 'rejected')
    expect(rejected?.status === 'rejected' && rejected.reason).toBeInstanceOf(CapReachedError)
    expect(await monthly('2026-12')).toMatchObject({ okChars: 6000, pendingChars: 3000 })
  })

  it('reports the usage and the requested chars on a cap refusal', async () => {
    await seedUsed('2026-12', 9000)

    const error = await store()
      .reserve(request)
      .catch((e: unknown) => e)

    expect(error).toBeInstanceOf(CapReachedError)
    expect((error as CapReachedError).chars).toBe(3000)
    expect((error as CapReachedError).usage).toMatchObject({ usedChars: 9000, state: 'warn' })
    expect((await getFirestore().collection('ttsUsage').get()).size).toBe(0)
  })

  it('lets a reservation through when hardStop is off', async () => {
    await seedUsed('2026-12', 9000)
    const s = store()
    await s.updateSettings({ hardStop: false })

    await expect(s.reserve(request)).resolves.toMatchObject({ month: '2026-12' })
  })

  it('lets a reservation through when paid audio is allowed this month', async () => {
    await seedUsed('2026-12', 9000)
    const s = store()
    const usage = await s.updateSettings({ allowPaidThisMonth: true })

    expect(usage.allowPaid).toBe(true)
    await expect(s.reserve(request)).resolves.toMatchObject({ month: '2026-12' })
  })

  it('does not carry an allowance from last month', async () => {
    await getFirestore()
      .collection('settings')
      .doc('tts')
      .set({ hardStop: true, allowPaidMonth: '2026-12' })
    await seedUsed('2027-01', 9000)

    await expect(store({ at: JAN }).reserve(request)).rejects.toBeInstanceOf(CapReachedError)
  })

  it('starts a new month at zero', async () => {
    await seedUsed('2026-12', 9500)

    const usage = await store({ at: JAN }).getUsage()

    expect(usage).toMatchObject({
      month: '2027-01',
      usedChars: 0,
      state: 'ok',
      resetsAt: '2027-02-01T08:00:00.000Z',
    })
  })
})

describe('settle', () => {
  it('moves pending to ok', async () => {
    const s = store()
    const { entryId } = await s.reserve(request)

    await s.settle(entryId, { okChars: 3000, uncertainChars: 0, rejectedChars: 0 })

    expect(await entry(entryId)).toMatchObject({ status: 'ok', okChars: 3000 })
    expect((await entry(entryId))?.settledAt).toBeInstanceOf(Timestamp)
    expect(await monthly('2026-12')).toMatchObject({
      pendingChars: 0,
      okChars: 3000,
      syntheses: 1,
      failures: 0,
      chars: { en: 3000 },
    })
  })

  it('records a partial failure with its error code', async () => {
    const s = store()
    const { entryId } = await s.reserve(request)

    await s.settle(entryId, {
      okChars: 1000,
      uncertainChars: 500,
      rejectedChars: 500,
      errorCode: 'UNAVAILABLE',
    })

    expect(await entry(entryId)).toMatchObject({ status: 'partial', errorCode: 'UNAVAILABLE' })
    expect(await monthly('2026-12')).toMatchObject({
      pendingChars: 0,
      okChars: 1000,
      uncertainChars: 500,
      rejectedChars: 500,
      failures: 1,
      chars: { en: 1500 },
    })
    expect((await s.getUsage()).usedChars).toBe(1500)
  })

  it('records a failure with nothing ok', async () => {
    const s = store()
    const { entryId } = await s.reserve(request)

    await s.settle(entryId, {
      okChars: 0,
      uncertainChars: 0,
      rejectedChars: 1500,
      errorCode: 'INVALID_ARGUMENT',
    })

    expect(await entry(entryId)).toMatchObject({ status: 'failed' })
    expect((await s.getUsage()).usedChars).toBe(0)
  })

  it('settles into the reservation month', async () => {
    let at = new Date('2027-01-01T07:59:59.000Z')
    const s = store({ at: () => at })
    const { entryId } = await s.reserve(request)
    at = JAN

    await s.settle(entryId, { okChars: 3000, uncertainChars: 0, rejectedChars: 0 })

    expect(await monthly('2026-12')).toMatchObject({ okChars: 3000, pendingChars: 0 })
    expect(await monthly('2027-01')).toBeUndefined()
  })

  it('settles an entry only once', async () => {
    const s = store()
    const { entryId } = await s.reserve(request)

    await s.settle(entryId, { okChars: 3000, uncertainChars: 0, rejectedChars: 0 })
    await s.settle(entryId, { okChars: 3000, uncertainChars: 0, rejectedChars: 0 })

    expect(await monthly('2026-12')).toMatchObject({ okChars: 3000, pendingChars: 0, syntheses: 1 })
  })
})

describe('recordCacheHit', () => {
  it('increments cacheHits only', async () => {
    const s = store()
    await s.recordCacheHit()
    await s.recordCacheHit()

    expect(await s.getUsage()).toMatchObject({ cacheHits: 2, usedChars: 0, syntheses: 0 })
  })
})

describe('settings', () => {
  it('defaults to a hard stop without a paid allowance', async () => {
    expect(await store().getUsage()).toMatchObject({ hardStop: true, allowPaid: false })
  })

  it('clears the allowance', async () => {
    const s = store()
    await s.updateSettings({ allowPaidThisMonth: true })

    const usage = await s.updateSettings({ allowPaidThisMonth: false })

    expect(usage.allowPaid).toBe(false)
    expect((await getFirestore().collection('settings').doc('tts').get()).data()).toMatchObject({
      allowPaidMonth: null,
    })
  })
})
