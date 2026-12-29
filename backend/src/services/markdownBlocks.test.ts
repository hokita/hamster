import { describe, expect, it } from 'vitest'
import { unspokenLineRanges } from './markdownBlocks'

describe('unspokenLineRanges', () => {
  it.each([
    [
      'inline triple backticks before a real fence',
      '```npm ci``` installs.\n\nMiddle.\n\n```\ncode\n```\n\nEnd.',
      [{ start: 5, end: 7 }],
    ],
    ['a header and delimiter row whose cell counts differ', 'Pros | cons | notes\n--- | ---', []],
    [
      'a table after a rejected delimiter row',
      'Summary\n---|---\nTier | Approvals\n--- | ---\nLow | None',
      [{ start: 3, end: 5 }],
    ],
    [
      'a table ended by a thematic break',
      'A | B\n--- | ---\n1 | 2\n---\nImportant warning.',
      [{ start: 1, end: 3 }],
    ],
    [
      'a table ended by an HTML comment',
      'A | B\n--- | ---\n1 | 2\n<!-- end table -->\nImportant warning.',
      [{ start: 1, end: 3 }],
    ],
    [
      'a table in a list item ended by an unindented paragraph',
      '- Item\n  A | B\n  --- | ---\n  1 | 2\nImportant warning.',
      [{ start: 2, end: 4 }],
    ],
    ['a table in a blockquote', '> A | B\n> --- | ---\n> 1 | 2\n\nEnd.', [{ start: 1, end: 3 }]],
    ['an unclosed fence', 'Intro.\n\n~~~\ncode\n\nmore', [{ start: 3, end: 6 }]],
    ['indented code', 'Intro.\n\n    code', []],
    [
      'CRLF line endings',
      'Intro.\r\n\r\n| a | b |\r\n|---|---|\r\n| 1 | 2 |\r\n\r\nEnd.',
      [{ start: 3, end: 5 }],
    ],
  ])('finds the lines GFM renders as a table or fenced code: %s', (_case, markdown, ranges) => {
    expect(unspokenLineRanges(markdown)).toEqual(ranges)
  })
})
