import { getStorage } from 'firebase-admin/storage'
import type { SpeechLang } from './tts'

export interface AudioStore {
  save(path: string, mp3: Buffer): Promise<void>
  signedUrl(path: string, ttlSec: number): Promise<string>
  remove(path: string): Promise<void>
  removeAll(bookmarkId: string): Promise<void>
}

export function audioPath(id: string, lang: SpeechLang, hash: string): string {
  return `audio/${id}/${lang}-${hash}.mp3`
}

export function createGcsAudioStore(bucketName: string): AudioStore {
  const bucket = () => getStorage().bucket(bucketName)
  return {
    async save(path, mp3) {
      await bucket()
        .file(path)
        .save(mp3, {
          resumable: false,
          contentType: 'audio/mpeg',
          metadata: { cacheControl: 'private, max-age=3600' },
        })
    },
    async signedUrl(path, ttlSec) {
      const [url] = await bucket()
        .file(path)
        .getSignedUrl({ version: 'v4', action: 'read', expires: Date.now() + ttlSec * 1000 })
      return url
    },
    async remove(path) {
      await bucket().file(path).delete({ ignoreNotFound: true })
    },
    async removeAll(bookmarkId) {
      await bucket().deleteFiles({ prefix: `audio/${bookmarkId}/` })
    },
  }
}
