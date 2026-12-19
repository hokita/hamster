import { describe, expect, it } from 'vitest'
import { chunkForTts, toSpeechText } from './speechText'
import {
  billableChars,
  FREE_CHARS_DEFAULT,
  monthResetAt,
  usageMonth,
  usageState,
} from './ttsUsageRules'

const JA_FIXTURE =
  'ジョブの移行についての記事です。\n\n## 要点\n\n' +
  Array.from({ length: 40 }, (_, i) => `- **項目${i}** — 説明の文です。次の文も続きます。`).join(
    '\n'
  ) +
  '\n\n## まとめ\n\n役に立つ記事です。'

describe('billableChars', () => {
  it('counts spaces and line breaks', () => {
    expect(billableChars('Key points.\n\nWhy move')).toBe(21)
  })

  it('counts each Japanese character once, not per byte', () => {
    expect(billableChars('要点。')).toBe(3)
  })

  it('chunk counts add up to the whole text', () => {
    const text = toSpeechText(JA_FIXTURE)
    const chunks = chunkForTts(text, 1500)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.reduce((n, c) => n + billableChars(c), 0)).toBe(billableChars(text))
  })

  it('speech text has no astral characters, so code points equal UTF-16 units', () => {
    const t = toSpeechText('Ship it 🚀 today 𠮷')
    expect([...t].length).toBe(t.length)
  })
})

describe('usageMonth', () => {
  it('uses the Pacific Time month', () => {
    expect(usageMonth(new Date('2027-01-01T07:59:59Z'))).toBe('2026-12')
    expect(usageMonth(new Date('2027-01-01T08:00:00Z'))).toBe('2027-01')
    expect(usageMonth(new Date('2027-04-01T06:59:59Z'))).toBe('2027-03')
  })
})

describe('monthResetAt', () => {
  it('resets at 00:00 PT on the first of the next month', () => {
    expect(monthResetAt('2026-12').toISOString()).toBe('2027-01-01T08:00:00.000Z')
    expect(monthResetAt('2027-03').toISOString()).toBe('2027-04-01T07:00:00.000Z')
  })

  it('rejects a malformed month', () => {
    expect(() => monthResetAt('2027-13')).toThrow()
  })
})

describe('usageState', () => {
  it('warns at 80 % and is over at 100 %', () => {
    expect([799_999, 800_000, 999_999, 1_000_000].map((u) => usageState(u, 1_000_000))).toEqual([
      'ok',
      'warn',
      'warn',
      'over',
    ])
  })

  it('defaults to one million free characters', () => {
    expect(FREE_CHARS_DEFAULT).toBe(1_000_000)
  })
})
