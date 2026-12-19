import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearPosition, loadPosition, savePosition } from './resume'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('resume positions', () => {
  it('saves and loads a position per bookmark, language and summary revision', () => {
    savePosition('b1', 'en', 'r1', 93.4)
    expect(loadPosition('b1', 'en', 'r1')).toBe(93.4)
    expect(loadPosition('b1', 'ja', 'r1')).toBe(0)
    expect(localStorage.getItem('hamster.tts.pos.b1.en.r1')).toBe('93.4')
  })

  it('starts a regenerated summary from the beginning', () => {
    savePosition('b1', 'en', 'r1', 93.4)
    expect(loadPosition('b1', 'en', 'r2')).toBe(0)
  })

  it('drops positions of older revisions of the same bookmark and language', () => {
    savePosition('b1', 'en', 'r1', 93.4)
    savePosition('b1', 'ja', 'r1', 12)
    savePosition('b10', 'en', 'r1', 5)
    savePosition('b1', 'en', 'r2', 4)
    expect(localStorage.getItem('hamster.tts.pos.b1.en.r1')).toBeNull()
    expect(loadPosition('b1', 'en', 'r2')).toBe(4)
    expect(loadPosition('b1', 'ja', 'r1')).toBe(12)
    expect(loadPosition('b10', 'en', 'r1')).toBe(5)
  })

  it('clears a position', () => {
    savePosition('b1', 'en', 'r1', 12)
    clearPosition('b1', 'en', 'r1')
    expect(loadPosition('b1', 'en', 'r1')).toBe(0)
  })

  it('reads garbage as the start', () => {
    localStorage.setItem('hamster.tts.pos.b1.en.r1', 'soon')
    expect(loadPosition('b1', 'en', 'r1')).toBe(0)
  })

  it('survives storage that throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => savePosition('b1', 'en', 'r1', 3)).not.toThrow()
    expect(() => clearPosition('b1', 'en', 'r1')).not.toThrow()
    expect(loadPosition('b1', 'en', 'r1')).toBe(0)
  })
})
