import { describe, expect, it } from 'vitest'
import { hostnameOf } from './hostname'

describe('hostnameOf', () => {
  it('returns the hostname of a URL', () => {
    expect(hostnameOf('https://www.example.co.uk/a/b')).toBe('www.example.co.uk')
  })

  it('returns null for a string that is not a URL', () => {
    expect(hostnameOf('not a url')).toBeNull()
  })
})
