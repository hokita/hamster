import { describe, expect, it } from 'vitest'
import { MAX_SPEECH_SENTENCE_CHARS, chunkForTts, toSpeechText } from './speechText'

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

  it('ends a Japanese sentence that Chirp 3 HD rejects as too long at its middle comma', () => {
    const body =
      'AIの超高速な実装力により試行錯誤のコストが大幅に下がり、セルフホスティングを試みて解析速度が落ちた際も、わずか1週間でCへの書き直しを完了させるなど計4回もの全面破棄を経験しました。'
    expect(toSpeechText(`- **作り直しの超低コスト化** — ${body}`)).toBe(
      '作り直しの超低コスト化 — AIの超高速な実装力により試行錯誤のコストが大幅に下がり。セルフホスティングを試みて解析速度が落ちた際も、わずか1週間でCへの書き直しを完了させるなど計4回もの全面破棄を経験しました。'
    )
  })

  it('keeps splitting a Japanese sentence until every part is short enough', () => {
    const clause = 'あ'.repeat(30)
    const sentence = `${clause}、${clause}、${clause}、${clause}、${clause}。`
    const speech = toSpeechText(sentence)
    expect(speech.split(/(?<=。)/).every((s) => [...s].length <= MAX_SPEECH_SENTENCE_CHARS)).toBe(
      true
    )
    expect(speech.replace(/。/g, '、')).toBe(sentence.replace(/。/g, '、'))
  })

  it('keeps Japanese sentences that are short enough as they are', () => {
    const sentence = `${'あ'.repeat(40)}、${'い'.repeat(MAX_SPEECH_SENTENCE_CHARS - 42)}。`
    expect(toSpeechText(`${sentence}${sentence}`)).toBe(`${sentence}${sentence}`)
  })

  it('keeps a long Japanese sentence that has no comma to end at', () => {
    const sentence = `${'あ'.repeat(MAX_SPEECH_SENTENCE_CHARS + 20)}。`
    expect(toSpeechText(sentence)).toBe(sentence)
  })

  it('keeps a long Japanese line that only has a comma at its very end', () => {
    const line = `${'あ'.repeat(MAX_SPEECH_SENTENCE_CHARS + 20)}、`
    expect(toSpeechText(line)).toBe(line)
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
