import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { VIDEO_MODEL } from './videoSummarizer'
import { sourceHash, speechSource } from './speechSource'
import type { SpeechLang } from './tts'
import { parseBookmarkDoc, type VideoSummaryCode } from './firestoreSchemas'

export type { VideoSummaryCode }

export interface AudioMeta {
  path: string
  sourceHash: string
  durationSec: number
  createdAt: string
}

export interface BookmarkDoc {
  id: string
  url: string
  title: string
  faviconUrl?: string
  summary?: string
  shortSummary?: string
  summaryTranslation?: string
  labels?: string[]
  isRead: boolean
  videoSummaryState?: { status: 'running' | 'failed'; code?: VideoSummaryCode; updatedAt: string }
  audio?: Partial<Record<SpeechLang, AudioMeta>>
  createdAt: string
}

export async function createBookmark(
  url: string,
  title: string,
  faviconUrl?: string | null
): Promise<BookmarkDoc> {
  const db = getFirestore()
  const now = Timestamp.now()
  const favicon = faviconUrl ? { faviconUrl } : {}
  const ref = await db
    .collection('bookmarks')
    .add({ url, title, ...favicon, isRead: false, createdAt: now })
  return {
    id: ref.id,
    url,
    title,
    ...favicon,
    isRead: false,
    createdAt: now.toDate().toISOString(),
  }
}

export async function getBookmark(id: string): Promise<BookmarkDoc | null> {
  const db = getFirestore()
  const snap = await db.collection('bookmarks').doc(id).get()
  if (!snap.exists) return null
  return parseBookmarkDoc(snap.id, snap.data())
}

export async function updateSummary(
  id: string,
  summary: string,
  shortSummary?: string
): Promise<void> {
  const db = getFirestore()
  await db
    .collection('bookmarks')
    .doc(id)
    .update({
      summary,
      shortSummary: shortSummary ?? FieldValue.delete(),
      labels: FieldValue.delete(),
      summaryTranslation: FieldValue.delete(),
      audio: FieldValue.delete(),
    })
}

export async function storeSummaryTranslation(
  id: string,
  source: string,
  translation: string
): Promise<boolean> {
  const db = getFirestore()
  const ref = db.collection('bookmarks').doc(id)
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const summary: unknown = snap.data()?.summary
    if (!snap.exists || summary !== source) return false
    tx.update(ref, { summaryTranslation: translation })
    return true
  })
}

export async function storeAudioMeta(
  id: string,
  lang: SpeechLang,
  meta: AudioMeta
): Promise<boolean> {
  const db = getFirestore()
  const ref = db.collection('bookmarks').doc(id)
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) return false
    const current = parseBookmarkDoc(snap.id, snap.data())
    const source = current ? speechSource(current, lang) : null
    if (source === null || sourceHash(source) !== meta.sourceHash) return false
    tx.update(ref, {
      [`audio.${lang}`]: {
        path: meta.path,
        sourceHash: meta.sourceHash,
        durationSec: meta.durationSec,
        createdAt: Timestamp.fromDate(new Date(meta.createdAt)),
      },
    })
    return true
  })
}

const NOT_FOUND = 5

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === NOT_FOUND
}

export async function setReadState(id: string, isRead: boolean): Promise<boolean> {
  const db = getFirestore()
  try {
    await db.collection('bookmarks').doc(id).update({ isRead })
    return true
  } catch (error) {
    if (isNotFound(error)) return false
    throw error
  }
}

export async function updateLabels(id: string, labels: string[]): Promise<void> {
  const db = getFirestore()
  await db.collection('bookmarks').doc(id).update({ labels })
}

const MAX_VOCABULARY = 100

export async function listAllLabels(): Promise<string[]> {
  const db = getFirestore()
  const snap = await db.collection('bookmarks').select('labels').get()
  const counts = new Map<string, number>()
  for (const doc of snap.docs) {
    const value: unknown = doc.data().labels
    if (!Array.isArray(value)) continue
    for (const label of value) {
      if (typeof label !== 'string') continue
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
  }

  if (counts.size <= MAX_VOCABULARY) {
    return [...counts.keys()].sort()
  }

  const mostFrequent = [...counts.entries()]
    .sort(([labelA, countA], [labelB, countB]) =>
      countB !== countA ? countB - countA : labelA.localeCompare(labelB)
    )
    .slice(0, MAX_VOCABULARY)
    .map(([label]) => label)

  return mostFrequent.sort()
}

export async function deleteBookmark(id: string): Promise<void> {
  const db = getFirestore()
  const batch = db.batch()
  batch.delete(db.collection('bookmarks').doc(id))
  batch.delete(db.collection('transcripts').doc(id))
  await batch.commit()
}

export async function getTranscript(bookmarkId: string): Promise<string | null> {
  const db = getFirestore()
  const snap = await db.collection('transcripts').doc(bookmarkId).get()
  if (!snap.exists) return null
  const transcript: unknown = snap.data()?.transcript
  return typeof transcript === 'string' ? transcript : null
}

export async function saveVideoSummary(
  id: string,
  data: {
    videoId: string
    transcript: string
    summary: string
    shortSummary?: string
    title?: string
  }
): Promise<void> {
  const db = getFirestore()
  const batch = db.batch()
  batch.set(db.collection('transcripts').doc(id), {
    videoId: data.videoId,
    transcript: data.transcript,
    model: VIDEO_MODEL,
    createdAt: Timestamp.now(),
  })
  batch.update(db.collection('bookmarks').doc(id), {
    summary: data.summary,
    shortSummary: data.shortSummary ?? FieldValue.delete(),
    labels: FieldValue.delete(),
    summaryTranslation: FieldValue.delete(),
    audio: FieldValue.delete(),
    videoSummaryState: FieldValue.delete(),
    ...(data.title !== undefined ? { title: data.title } : {}),
  })
  await batch.commit()
}

export async function setVideoSummaryState(
  id: string,
  state: { status: 'running' } | { status: 'failed'; code: VideoSummaryCode }
): Promise<void> {
  const db = getFirestore()
  try {
    await db
      .collection('bookmarks')
      .doc(id)
      .update({ videoSummaryState: { ...state, updatedAt: Timestamp.now() } })
  } catch (error) {
    if (isNotFound(error)) return
    throw error
  }
}

export async function listBookmarks(): Promise<BookmarkDoc[]> {
  const db = getFirestore()
  const snap = await db.collection('bookmarks').orderBy('createdAt', 'desc').get()
  const bookmarks: BookmarkDoc[] = []
  for (const doc of snap.docs) {
    const bookmark = parseBookmarkDoc(doc.id, doc.data())
    if (bookmark) bookmarks.push(bookmark)
  }
  return bookmarks
}

export async function takeSummarySlot({
  limit,
  windowMs,
}: {
  limit: number
  windowMs: number
}): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
  const db = getFirestore()
  const ref = db.collection('usage').doc('mcpSummaries')
  return db.runTransaction(async (tx) => {
    const now = Date.now()
    const snap = await tx.get(ref)
    const stored: unknown = snap.data()?.startedAt
    const kept = (Array.isArray(stored) ? stored : [])
      .filter((entry): entry is Timestamp => typeof entry?.toMillis === 'function')
      .filter((entry) => entry.toMillis() > now - windowMs)
      .sort((a, b) => a.toMillis() - b.toMillis())
    if (kept.length >= limit) {
      const waitMs = kept[0].toMillis() + windowMs - now
      return { ok: false as const, retryAfterSeconds: Math.ceil(waitMs / 1000) }
    }
    tx.set(ref, { startedAt: [...kept, Timestamp.fromMillis(now)] })
    return { ok: true as const }
  })
}
