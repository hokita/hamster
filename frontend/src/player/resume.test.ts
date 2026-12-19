import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearPosition, loadPosition, savePosition } from './resume'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('resume positions', () => {
  it('saves and loads a position per bookmark and language', () => {
    savePosition('b1', 'en', 93.4)
    expect(loadPosition('b1', 'en')).toBe(93.4)
    expect(loadPosition('b1', 'ja')).toBe(0)
    expect(localStorage.getItem('hamster.tts.pos.b1.en')).toBe('93.4')
  })

  it('clears a position', () => {
    savePosition('b1', 'en', 12)
    clearPosition('b1', 'en')
    expect(loadPosition('b1', 'en')).toBe(0)
  })

  it('reads garbage as the start', () => {
    localStorage.setItem('hamster.tts.pos.b1.en', 'soon')
    expect(loadPosition('b1', 'en')).toBe(0)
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
    expect(() => savePosition('b1', 'en', 3)).not.toThrow()
    expect(() => clearPosition('b1', 'en')).not.toThrow()
    expect(loadPosition('b1', 'en')).toBe(0)
  })
})
