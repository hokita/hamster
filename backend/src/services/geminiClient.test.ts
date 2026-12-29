import { describe, it, expect, vi, afterEach } from 'vitest'
import { createGeminiClient } from './geminiClient'

function stubFetch() {
  const fetchMock = vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function requestedUrl(): Promise<string> {
  const fetchMock = stubFetch()
  await createGeminiClient('test-key').models.generateContent({
    model: 'gemini-3.8-flash',
    contents: 'hello',
  })
  return String(fetchMock.mock.calls[0][0])
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('createGeminiClient', () => {
  it('sends requests to API v1beta, which accepts JSON mode and systemInstruction', async () => {
    expect(await requestedUrl()).toContain('/v1beta/models/gemini-3.8-flash:generateContent')
  })

  it('keeps v1beta when GOOGLE_GENAI_API_VERSION asks for another version', async () => {
    vi.stubEnv('GOOGLE_GENAI_API_VERSION', 'v1')
    expect(await requestedUrl()).toContain('/v1beta/models/')
  })
})
