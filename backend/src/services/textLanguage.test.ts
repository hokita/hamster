import { describe, expect, it } from 'vitest'
import { textLanguage } from './textLanguage'

describe('textLanguage', () => {
  it('reads an English paragraph as English', () => {
    expect(textLanguage('The article explains how widgets are built and tested.')).toBe('en')
  })

  it('reads a Japanese sentence as Japanese', () => {
    expect(textLanguage('この記事はウィジェットの仕組みを説明しています。')).toBe('ja')
  })

  it('reads English with one Japanese word as English', () => {
    expect(textLanguage('The word 改善 means continuous improvement in manufacturing.')).toBe('en')
  })

  it('reads empty text as English', () => {
    expect(textLanguage('')).toBe('en')
  })
})
