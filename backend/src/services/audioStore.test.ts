import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockSave = vi.fn()
const mockGetSignedUrl = vi.fn()
const mockFileDelete = vi.fn()
const mockFile = vi.fn(() => ({
  save: mockSave,
  getSignedUrl: mockGetSignedUrl,
  delete: mockFileDelete,
}))
const mockDeleteFiles = vi.fn()
const mockBucket = vi.fn(() => ({ file: mockFile, deleteFiles: mockDeleteFiles }))

vi.mock('firebase-admin/storage', () => ({
  getStorage: () => ({ bucket: mockBucket }),
}))

import { audioPath, createGcsAudioStore } from './audioStore'

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('audioPath', () => {
  it('keys audio by bookmark, language and source hash', () => {
    expect(audioPath('b1', 'ja', 'abc')).toBe('audio/b1/ja-abc.mp3')
  })
})

describe('createGcsAudioStore', () => {
  it('saves a private mp3 into the bucket', async () => {
    const mp3 = Buffer.from('mp3')
    await createGcsAudioStore('tts-bucket').save('audio/b1/en-h.mp3', mp3)
    expect(mockBucket).toHaveBeenCalledWith('tts-bucket')
    expect(mockFile).toHaveBeenCalledWith('audio/b1/en-h.mp3')
    expect(mockSave).toHaveBeenCalledWith(mp3, {
      resumable: false,
      contentType: 'audio/mpeg',
      metadata: { cacheControl: 'private, max-age=3600' },
    })
  })

  it('signs a v4 read url for the given lifetime', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-19T00:00:00.000Z'))
    mockGetSignedUrl.mockResolvedValue(['https://signed.example/a'])
    const url = await createGcsAudioStore('tts-bucket').signedUrl('audio/b1/en-h.mp3', 3600)
    expect(url).toBe('https://signed.example/a')
    expect(mockGetSignedUrl).toHaveBeenCalledWith({
      version: 'v4',
      action: 'read',
      expires: Date.parse('2026-12-19T01:00:00.000Z'),
    })
  })

  it('removes one object, ignoring one that is already gone', async () => {
    await createGcsAudioStore('tts-bucket').remove('audio/b1/en-h.mp3')
    expect(mockFileDelete).toHaveBeenCalledWith({ ignoreNotFound: true })
  })

  it('removes every object of a bookmark by prefix', async () => {
    await createGcsAudioStore('tts-bucket').removeAll('b1')
    expect(mockDeleteFiles).toHaveBeenCalledWith({ prefix: 'audio/b1/' })
  })
})
