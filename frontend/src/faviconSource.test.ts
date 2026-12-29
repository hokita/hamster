import { describe, expect, it } from 'vitest'
import { originFaviconOf } from './faviconSource'

describe('originFaviconOf', () => {
  it('derives /favicon.ico on the page origin', () => {
    expect(originFaviconOf('https://example.com/post?x=1')).toBe('https://example.com/favicon.ico')
  })

  it('derives the favicon for an ordinary public IPv6 literal', () => {
    expect(originFaviconOf('http://[2606:2800:220:1:248:1893:25c8:1946]/')).toBe(
      'http://[2606:2800:220:1:248:1893:25c8:1946]/favicon.ico'
    )
  })

  it.each([
    ['localhost', 'http://localhost:5173/'],
    ['a private IPv4 host', 'https://192.168.1.1'],
    ['an IPv4 loopback host', 'http://127.0.0.1:8080/'],
    ['a bracketed IPv6 loopback host', 'http://[::1]/'],
    ['an IPv4-mapped IPv6 loopback host (dotted form)', 'http://[::ffff:127.0.0.1]/'],
    ['an IPv4-mapped IPv6 private host (dotted form)', 'http://[::ffff:192.168.1.1]/'],
    ['an IPv4-mapped IPv6 loopback host (normalized hex form)', 'http://[::ffff:7f00:1]/'],
    ['an IPv4-mapped IPv6 private host (normalized hex form)', 'http://[::ffff:c0a8:101]/'],
    ['a unique-local IPv6 host', 'http://[fd00::1]/'],
  ])('derives nothing for %s', (_name, url) => {
    expect(originFaviconOf(url)).toBeNull()
  })

  it('derives nothing for a URL that does not parse', () => {
    expect(originFaviconOf('not a url')).toBeNull()
  })
})
