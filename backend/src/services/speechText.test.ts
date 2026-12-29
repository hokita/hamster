import { describe, expect, it } from 'vitest'
import {
  MAX_SPEECH_SENTENCE_CHARS,
  chunkForTts,
  shortSpeechSentences,
  toSpeechText,
} from './speechText'

function expectShortSentences(speech: string) {
  const sentences = speech.split(/(?<=[。．！？.!?])/)
  expect(sentences.filter((s) => [...s].length > MAX_SPEECH_SENTENCE_CHARS)).toEqual([])
}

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

  it('drops a table whose rows do not start with a pipe', () => {
    expect(
      toSpeechText('Intro.\n\nTier | Approvals\n--- | ---\nLow | None\nHigh | Two\n\nEnd.')
    ).toBe('Intro.\n\nEnd.')
  })

  it('drops a one-column table', () => {
    expect(toSpeechText('Intro.\n\n| a |\n| --- |\n| 1 |\n\nEnd.')).toBe('Intro.\n\nEnd.')
  })

  it('keeps a header and delimiter row whose cell counts differ', () => {
    expect(toSpeechText('Pros | cons | notes\n--- | ---')).toBe('Pros | cons | notes\n--- | ---')
  })

  it('drops a table that follows a rejected delimiter row in the same block', () => {
    expect(toSpeechText('Summary\n---|---\nTier | Approvals\n--- | ---\nLow | None')).toBe(
      'Summary\n---|---'
    )
  })

  it('keeps a line that starts with a pipe when no delimiter row follows it', () => {
    expect(toSpeechText('| Not a table, just a pipe.')).toBe('| Not a table, just a pipe.')
  })

  it.each([
    ['an ATX heading', '## Next', 'Next.\nImportant warning.'],
    ['an empty ATX heading', '#', '#\nImportant warning.'],
    ['an indented ATX heading', '   # Next', 'Next.\nImportant warning.'],
    ['a backtick fence', '```\ncode\n```', 'Important warning.'],
    ['a tilde fence', '~~~\ncode\n~~~', 'Important warning.'],
    ['a blockquote', '> Quote', '> Quote\nImportant warning.'],
    ['a bullet', '- Item', 'Item\nImportant warning.'],
    ['an empty bullet', '-', '-\nImportant warning.'],
    ['a tab after a bullet', '+\tItem', 'Item\nImportant warning.'],
    ['an ordered item', '2) Item', '2) Item\nImportant warning.'],
    ['a dash thematic break', '---', '---\nImportant warning.'],
    ['a star thematic break', '***', '*\nImportant warning.'],
    ['a spaced underscore thematic break', '_ _ _', '_ _ _\nImportant warning.'],
    ['a raw HTML tag', '<script>', '<script>\nImportant warning.'],
    ['an HTML comment', '<!-- end table -->', '<!-- end table -->\nImportant warning.'],
    ['an HTML processing instruction', '<?xml?>', '<?xml?>\nImportant warning.'],
    ['an HTML declaration', '<!DOCTYPE html>', '<!DOCTYPE html>\nImportant warning.'],
    ['an HTML CDATA section', '<![CDATA[x]]>', '<![CDATA[x]]>\nImportant warning.'],
    ['an HTML block tag', '<div class="note">', '<div class="note">\nImportant warning.'],
    ['an HTML closing block tag', '</DIV>', '</DIV>\nImportant warning.'],
    ['a complete inline HTML tag alone', '<a href="x">', '<a href="x">\nImportant warning.'],
    ['a self-closing HTML tag', '<br/>', '<br/>\nImportant warning.'],
    ['an HTML tag with chained unquoted values', '<a b=c=d>', '<a b=c=d>\nImportant warning.'],
    ['indented code', '    code', 'code\nImportant warning.'],
    ['tab-indented code', '\tcode', 'code\nImportant warning.'],
  ])('ends a table at %s', (_kind, start, speech) => {
    expect(toSpeechText(`A | B\n--- | ---\n1 | 2\n${start}\nImportant warning.`)).toBe(speech)
  })

  it.each([
    ['seven hashes', '####### Not a heading'],
    ['a hash with no space', '#tag'],
    ['an ordered marker with ten digits', '1234567890. Row'],
    ['an ordered marker with no space', '1.Row'],
    ['two dashes', '--'],
    ['an inline HTML tag followed by text', '<b>bold</b> row'],
    ['an unfinished inline HTML tag', '<span'],
    ['a lone angle bracket', '< div>'],
  ])('keeps %s inside a table, as GFM does', (_kind, row) => {
    expect(toSpeechText(`Intro.\n\nA | B\n--- | ---\n1 | 2\n${row}\n\nEnd.`)).toBe('Intro.\n\nEnd.')
  })

  it('speaks an unindented paragraph that ends the list holding a table', () => {
    expect(toSpeechText('- Item\n  A | B\n  --- | ---\n  1 | 2\nImportant warning.')).toBe(
      'Item\nImportant warning.'
    )
  })

  it('drops an unclosed fence to the end, as the page shows it as code', () => {
    expect(toSpeechText('Intro.\n\n```\ncode\n\nstill code')).toBe('Intro.')
  })

  it('drops a table row without a pipe that directly follows the table', () => {
    expect(toSpeechText('Intro.\n\na | b\n--- | ---\n1 | 2\nlast row\n\nEnd.')).toBe(
      'Intro.\n\nEnd.'
    )
  })

  it('drops a fenced diagram or code block, blank lines included', () => {
    expect(
      toSpeechText('Intro.\n\n```mermaid\nflowchart LR\n\n  A[Review] --> B{Tier}\n```\n\nEnd.')
    ).toBe('Intro.\n\nEnd.')
  })

  it('closes a fence at a longer run of the same character', () => {
    expect(toSpeechText('Intro.\n\n```\ncode\n````\n\nMiddle.\n\n```\nmore\n```\n\nEnd.')).toBe(
      'Intro.\n\nMiddle.\n\nEnd.'
    )
  })

  it('does not close a backtick fence with tildes', () => {
    expect(toSpeechText('Intro.\n\n```\ncode\n~~~\nstill code\n```\n\nEnd.')).toBe('Intro.\n\nEnd.')
  })

  it('keeps a paragraph that opens with inline triple backticks', () => {
    expect(toSpeechText('```npm ci``` installs.\n\nMiddle.\n\n```\ncode\n```\n\nEnd.')).toBe(
      '```npm ci``` installs.\n\nMiddle.\n\nEnd.'
    )
  })

  it('drops a tilde fence whose info string contains a backtick', () => {
    expect(toSpeechText('Intro.\n\n~~~ a`b\ncode\n~~~\n\nEnd.')).toBe('Intro.\n\nEnd.')
  })

  it('keeps a bullet with a pipe that follows a table with no blank line', () => {
    expect(
      toSpeechText('| A | B |\n| --- | --- |\n| 1 | 2 |\n- **Safety** — Check the a | b output.')
    ).toBe('Safety — Check the a | b output.')
  })

  it('keeps a heading with a pipe that follows a table with no blank line', () => {
    expect(toSpeechText('A | B\n--- | ---\n1 | 2\n## Pros | cons')).toBe('Pros | cons.')
  })

  it('keeps a sentence that contains a pipe outside a table', () => {
    expect(toSpeechText('Pipe the output with a | b to grep.')).toBe(
      'Pipe the output with a | b to grep.'
    )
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

  it('splits a long Japanese sentence with no punctuation near its middle', () => {
    const sentence = `${'東京都特許許可局長今日急遽休暇許可拒否'.repeat(8).slice(0, 150)}。`
    const speech = toSpeechText(sentence)
    expectShortSentences(speech)
    expect(speech).toBe(`${sentence.slice(0, 75)}。${sentence.slice(75)}`)
  })

  it('splits a long Japanese line that only has a comma at its very end', () => {
    const line = `${'あ'.repeat(MAX_SPEECH_SENTENCE_CHARS + 20)}、`
    const speech = toSpeechText(line)
    expectShortSentences(speech)
    expect(speech.replace(/。/g, '')).toBe(line)
  })

  it.each([
    ['a full-width comma', '，', '。'],
    ['a middle dot', '・', '。'],
    ['an ideographic space', '\u3000', '。'],
    ['a space', ' ', '。'],
    ['a closing bracket', '」', '」。'],
  ])('ends a long Japanese sentence with no 、 at %s', (_name, mark, replacement) => {
    const half = 'あ'.repeat(50)
    expect(toSpeechText(`${half}${mark}${half}。`)).toBe(`${half}${replacement}${half}。`)
  })

  it('prefers 、 over the other break points', () => {
    const sentence = `${'あ'.repeat(30)}、${'い'.repeat(20)}・${'う'.repeat(50)}。`
    expect(toSpeechText(sentence)).toBe(sentence.replace('、', '。'))
  })

  it('never splits a combining sequence', () => {
    const sentence = `${'が'.repeat(MAX_SPEECH_SENTENCE_CHARS)}。`
    const speech = toSpeechText(sentence)
    expectShortSentences(speech)
    expect(speech.split('。').every((part) => !part.startsWith('゙'))).toBe(true)
    expect(speech.replace(/。/g, '')).toBe(sentence.replace(/。/g, ''))
  })

  it('never splits a surrogate pair', () => {
    const sentence = `${'あ𠮷'.repeat(MAX_SPEECH_SENTENCE_CHARS)}。`
    const speech = shortSpeechSentences(sentence)
    expectShortSentences(speech)
    expect(speech.replace(/。/g, '')).toBe(sentence.replace(/。/g, ''))
    expect(speech).not.toMatch(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
    )
  })

  it('leaves long English sentences as they are', () => {
    const sentence = `${'This English sentence goes on and on, '.repeat(4)}until it ends.`
    expect(toSpeechText(sentence)).toBe(sentence)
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
