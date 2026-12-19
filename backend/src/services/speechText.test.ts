import { describe, expect, it } from 'vitest'
import { chunkForTts, toSpeechText } from './speechText'

describe('toSpeechText', () => {
  it('drops markdown syntax but keeps words', () => {
    expect(toSpeechText('## Key points\n\n- **Why move** — Cron skipped jobs.')).toBe(
      'Key points.\n\nWhy move — Cron skipped jobs.'
    )
  })

  it('ends Japanese headings with a Japanese full stop', () => {
    expect(toSpeechText('## 要点\n\n- **理由** — 移行した。')).toBe('要点。\n\n理由 — 移行した。')
  })

  it('keeps a heading that already ends a sentence', () => {
    expect(toSpeechText('## Why now?\n\nBecause.')).toBe('Why now?\n\nBecause.')
  })

  it('drops tables', () => {
    expect(toSpeechText('Intro.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nEnd.')).toBe('Intro.\n\nEnd.')
  })

  it('keeps each bullet on its own line', () => {
    expect(toSpeechText('Lead.\n- **One** — first.\n- **Two** — second.')).toBe(
      'Lead.\nOne — first.\nTwo — second.'
    )
  })

  it('trims stray blank lines and spaces', () => {
    expect(toSpeechText('\n\n  Overview.  \n\n\n\n## Takeaway\n\nDone.\n')).toBe(
      'Overview.\n\nTakeaway.\n\nDone.'
    )
  })
})

describe('chunkForTts', () => {
  it('returns the whole text when it fits', () => {
    expect(chunkForTts('Short text.', 1500)).toEqual(['Short text.'])
  })

  it('returns nothing for empty text', () => {
    expect(chunkForTts('', 1500)).toEqual([])
  })

  it('keeps every chunk under the byte limit and loses no text', () => {
    const ja = 'これはテストの文です。'.repeat(400)
    const chunks = chunkForTts(ja, 1500)
    expect(chunks.every((c) => Buffer.byteLength(c) <= 1500)).toBe(true)
    expect(chunks.join('')).toBe(ja)
  })

  it('splits an over-long sentence at the byte limit', () => {
    const long = 'あ'.repeat(1000)
    expect(chunkForTts(long, 1500).map((c) => Buffer.byteLength(c))).toEqual([1500, 1500])
  })

  it('splits at paragraph boundaries first', () => {
    const a = 'A'.repeat(60) + '.'
    const b = 'B'.repeat(60) + '.'
    expect(chunkForTts(`${a}\n\n${b}`, 100)).toEqual([`${a}\n\n`, b])
  })

  it('splits English sentences after the full stop and its space, not inside a number', () => {
    const text = 'It took 1.5 people. ' + 'The rest followed later on.'
    expect(chunkForTts(text, 30)).toEqual(['It took 1.5 people. ', 'The rest followed later on.'])
  })

  it('never splits a surrogate pair', () => {
    const text = '😀'.repeat(10)
    const chunks = chunkForTts(text, 6)
    expect(chunks.join('')).toBe(text)
    expect(chunks.every((c) => [...c].every((ch) => ch.length === 2))).toBe(true)
  })
})
