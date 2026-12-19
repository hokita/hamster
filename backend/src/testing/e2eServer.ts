import { getFirestore } from 'firebase-admin/firestore'
import { initFirebase } from '../config/firebase'
import { createApp, freeCharsFromEnv } from '../app'
import { createAudioGenerator } from '../services/audioGeneration'
import type { AudioStore } from '../services/audioStore'
import type { Synthesizer } from '../services/tts'
import { billableChars } from '../services/ttsUsageRules'
import { createUsageStore } from '../services/ttsUsageStore'
import { silentMp3 } from './mp3'

const E2E_AUDIO_SECONDS = 3

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_PROJECT_ID?.startsWith('demo-')) {
  throw new Error('The e2e server only runs against the Firestore emulator and a demo- project')
}

initFirebase()

const port = Number(process.env.PORT)
const files = new Map<string, Buffer>()

const store: AudioStore = {
  async save(path, mp3) {
    files.set(path, mp3)
  },
  async signedUrl(path) {
    return `http://localhost:${port}/e2e-audio?path=${encodeURIComponent(path)}`
  },
  async remove(path) {
    files.delete(path)
  },
  async removeAll(bookmarkId) {
    for (const path of files.keys()) {
      if (path.startsWith(`audio/${bookmarkId}/`)) files.delete(path)
    }
  },
}

const synthesizer: Synthesizer = {
  async synthesize(text) {
    return {
      mp3: silentMp3(32, E2E_AUDIO_SECONDS),
      durationSec: E2E_AUDIO_SECONDS,
      chars: billableChars(text),
    }
  },
}

const usage = createUsageStore({ db: getFirestore(), limit: freeCharsFromEnv(process.env) })
const generator = createAudioGenerator({ synthesizer, store, usage })
const app = createApp({ audio: { generator, store, usage } })

app.get('/e2e-audio', (req, res) => {
  const mp3 = files.get(String(req.query.path))
  if (!mp3) {
    res.status(404).end()
    return
  }
  res.type('audio/mpeg').send(mp3)
})

app.listen(port, () => {
  console.log(`e2e backend listening on port ${port}`)
})
