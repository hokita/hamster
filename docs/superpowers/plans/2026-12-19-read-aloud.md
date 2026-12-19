# hamster Read-Aloud (Plan A: server-side TTS) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Listen to unread bookmarks' summaries as audio: the backend generates speech, stores it, and the React app plays it as a queue that keeps going with the phone locked.

**Architecture:** A new `POST /api/bookmarks/:id/audio` call turns the stored Markdown summary (EN, or the stored JA text) into speech with Cloud Text-to-Speech (Chirp 3 HD). The MP3 goes to a private Cloud Storage bucket. The bookmark document stores only a small `audio` pointer, and the app gets a short-lived signed URL. Audio is made on first play, and the next item in the queue is generated in the background while the current one plays. One `<audio>` element sits above the router, with Media Session handlers for lock-screen controls.

**Free-tier usage meter:** every Cloud TTS request is counted with Google's billing rule (every character of the text sent, spaces and line breaks included; we send plain text, never SSML). The count is written to Firestore: a `ttsUsage` log entry per synthesis and a `ttsUsageMonthly/{YYYY-MM}` aggregate updated with atomic increments. The month is the Pacific Time calendar month. Before each synthesis, a transaction reserves the characters and refuses the call if it would cross the limit. A header chip and a usage sheet show this month's total against the free 1,000,000 characters. The chip turns amber with a banner at 80 % and red at 100 %. At the limit, new synthesis stops (saved audio still plays) until the next month, unless the user taps "Allow paid audio until <reset>".

**Tech Stack:** Node 26 / Express / firebase-admin (Firestore + bundled `@google-cloud/storage`), new `@google-cloud/text-to-speech`, React 18 / Vite / Tailwind v4, Vitest, Playwright.

**Spec:** the orchestrator's Plan A brief. The decisions below are the recommended options from `plan.html`, updated with the user's decisions of 2026-12-19 after the Task 1 listening test (D1 voice, D3 latency, chunking and prefetch).

Code read at `origin/main` @ `8098eed`. Prices and facts are from search results, checked 2026-12-18 (see Sources). The usage-meter billing rules were checked 2026-12-19. Exchange rate: **¥162 / US$**.

---

## As-is (what the code does today)

| Area | Today |
|---|---|
| Bookmark doc (`bookmarks/{id}`, `backend/src/services/firestore.ts`) | `url, title, faviconUrl?, summary? (Markdown, EN or JA), shortSummary?, summaryTranslation? (JA of an EN summary), labels?, isRead, videoSummaryState?, createdAt`. **No article text.** YouTube transcripts sit in a separate `transcripts/{id}` doc. |
| Save (`POST /api/bookmarks` → `bookmarkSave.ts`) | Fetches only metadata (title, favicon) or the YouTube oEmbed title. It does **not** fetch the article text. |
| Summary (`POST /:id/summary` → `summaryGeneration.ts`) | The client calls this right after a save. It runs `fetchArticleText(url)` (SSRF-guarded fetch, max 1.5 MB, crude tag-strip that keeps nav and footer text, max 200,000 chars, Medium RSS fallback), then `gemini-3.8-flash` for the summary, `gemini-3.5-flash-lite` for the short summary and labels, and a fire-and-forget JA translation for EN summaries. The text is thrown away afterwards. Chat refetches the page for every question. |
| Gemini calls | `@google/genai` `GoogleGenAI` with `GEMINI_API_KEY` (from Secret Manager), timeouts of 30–45 s, `ThinkingLevel.LOW`. |
| Summary size | Prompt asks for a 3–5 sentence overview, 8–12 bullets of 2–4 sentences each, and a takeaway. Estimate: ≈ 600–700 words / ≈ 4,000 chars EN, ≈ 2,300 chars JA. |
| Deploy | Backend: GitHub Actions → Artifact Registry → Cloud Run `hamster-backend` (asia-northeast1, min 0 / max 2 instances, `--no-cpu-throttling`, 600 s timeout, default compute SA, secrets `ALLOWED_EMAILS`, `GEMINI_API_KEY`, `YOUTUBE_API_KEY`, optional MCP token). Frontend: Firebase Hosting. Node is **26.15.0** (not 24). |
| Frontend | Routes `/` (list: All/Unread/Read filter, rows with read toggle, open, delete) and `/bookmarks/:id` (summary, Show Japanese, Regenerate, chat). No audio anywhere. `site.webmanifest` has `"display": "browser"`, and there is no service worker. |
| Auth | Firebase ID token in the `Authorization` header. An `<audio src>` request cannot send that header. |

## Decisions (recommended option in **bold**; full comparison in plan.html)

| # | Decision | Options | Recommended |
|---|---|---|---|
| D1 | TTS engine | Gemini 3.8 Flash TTS · Gemini 3.8 Flash-Lite TTS · **Cloud TTS Chirp 3 HD** · Cloud TTS Neural2 | **Chirp 3 HD, voice Kore for both languages** (`en-US-Chirp3-HD-Kore`, `ja-JP-Chirp3-HD-Kore`), picked by the user after the Task 1 listening test. The first 1M chars/month are free, so 5/day costs ¥0. It outputs MP3 directly and authenticates with the Cloud Run service account (no new secret). |
| D2 | What is read | **Summary only** · full article text · both | **Summary**, in its own language, with the JA translation available as a second choice. Full text needs new extraction, storage and a backfill, costs about 3× more, and today's tag-strip would read menus aloud. |
| D3 | When audio is made | at save · **on first play + prefetch next in queue** · batch at night | **On demand + prefetch, split and prepared early.** You pay only for what is played. Task 1 measured Chirp 3 HD at ≈ 30 s for a 3,628-char EN summary in one request and ≈ 50 s for a 2,110-char JA summary in 3 sequential requests (the 4,027-byte chunk alone took 34 s). So each item is split into chunks of ≤ 1,500 bytes, sent in parallel (at most 4 at a time), and the next queue item is resolved as soon as the current one starts playing. Only the first item waits. |
| D4 | Storage | **Cloud Storage bucket (private, signed URL)** · Firestore blob · stream through the backend | **GCS**: one MP3 is ~1–2 MB, which won't fit a 1 MiB Firestore doc. A signed URL lets `<audio>` stream and seek with Range requests. |
| D5 | Queue order | **list order of the Unread view (newest first)** · oldest first | **Newest first**: it matches what the user sees. |
| D6 | After listening | **auto-mark read on `ended`** · ask · never | **Auto**: one click undoes it. |
| D7 | Resume position | **localStorage per device** · Firestore (cross-device) | **localStorage**. |
| D8 | Counting rule | **Unicode code points of the exact `input.text` of each request, spaces and newlines included** · UTF-16 length · UTF-8 bytes | **Code points.** Google counts every character, spaces and newlines included, and a Japanese character once (not per byte). `toSpeechText` strips astral-plane characters (emoji), so code points equal UTF-16 units and the open "which unit" question cannot change the number. No SSML is sent, so the SSML-tag rule does not apply. |
| D9 | When it is counted | **reserve before each call in a transaction (checks the cap), settle after** · count after success only · count every attempt | **Reserve, then settle.** On success the chars count as `ok`. A timeout, 5xx or unknown error counts as `uncertain`, and it counts toward the meter and the cap (failed-request billing is unverified, so we err high). A clear rejection before synthesis (`INVALID_ARGUMENT`, `PERMISSION_DENIED`, `UNAUTHENTICATED`, `RESOURCE_EXHAUSTED`, `FAILED_PRECONDITION`) is logged as `rejected` and not counted. A crash between the call and the settle leaves the chars as `pending`, which also counts. Plan A has no automatic retries; a manual retry is a new, separately counted synthesis. Cache hits and joined in-flight calls send nothing and add 0 chars; they only increment `cacheHits`. |
| D10 | At / over the free 1M | warn only · confirm each new item · **block new synthesis at the limit, with a one-tap "Allow paid audio until <reset>" override** | **Block + override.** Warn-only lets a locked-phone queue run past the limit unnoticed. Per-item confirmation can't be answered from the lock screen. Saved audio always plays. "Stop new audio at the free limit" is a setting (default on), and the limit is the env `TTS_FREE_CHARS` (default 1,000,000; lower it if other projects use Chirp 3 HD). |
| D11 | Where the meter is shown | **header chip on the list page → usage sheet (phone) / popover (desktop), banner at ≥ 80 %** · a separate `/usage` page · player bar only | **Chip + sheet.** The app has no settings page today, the chip is always visible, and the banner shows only when it matters. |
| D12 | Month boundary | **Pacific Time calendar month** · Japan time | **PT**: Cloud Billing budgets start at 00:00 PT. The invoice month's time zone is *unverified*, so the sheet says "Resets Jan 1, 17:00 JST (00:00 PT)". |
| D13 | Reconcile with Google's numbers | **no automated reconciliation; a Cloud Billing budget alert + a monthly look at Billing → Reports (SKU "Count of characters for Chirp3-HD voices")** · nightly BigQuery billing-export query shown in the sheet · Cloud Monitoring metric | **Budget alert.** It is free and covers every project on the billing account, which our counter cannot see. A billing export costs ≈ +1.5 days (BigQuery dataset, IAM, a nightly job) for a number that arrives about a day late. No Cloud Monitoring metric for TTS characters was confirmed. |

## Cost (D1 × D2, ¥162/$, 2027 list prices)

Inputs: EN summary 4,000 chars ≈ 260 s of speech, JA summary 2,300 chars ≈ 395 s, full EN article ≈ 9,000 chars ≈ 600 s. Mix: 70 % EN / 30 % JA. Gemini: 25 audio tokens per second of audio.

| Engine | ¥ / EN summary | ¥ / JA summary | ¥ / full article | ¥/month 5/day (150) | ¥/month 20/day (600) |
|---|---|---|---|---|---|
| Gemini 3.8 Flash TTS ($18/M audio tok) | 19.1 | 28.9 | 44.2 | 3,300 | 13,200 |
| Gemini 3.8 Flash-Lite TTS ($12/M) | 12.8 | 19.4 | 29.6 | 2,200 | 8,900 |
| **Chirp 3 HD ($30/M chars, 1M free)** | 19.4 (¥0 in free tier) | 11.2 | 43.7 | **0** | **≈ 5,300** |
| Neural2 ($16/M chars, 1M free) | 10.4 | 6.0 | 23.3 | 0 | ≈ 2,800 |
| + GCS storage (all; egress price unverified, est. < ¥30) | | | | ≈ 5 | ≈ 5 |

Monthly figures assume every article is played once (the worst case for on-demand). Generating at save time costs the same plus the unplayed ones. Gemini prices double on 2027-01-01, and these are the 2027 prices. Chirp/Neural2 monthly: 3,490 chars avg × 150 = 0.52M (free) and × 600 = 2.09M, so 1.09M chars are billable.

**With the usage meter (D10 default):** at 20/day the cap stops new synthesis after ≈ 286 summaries (1M ÷ 3,490), around day 14. The monthly TTS bill stays **¥0** unless the user taps "Allow paid audio", or another project on the same billing account uses Chirp 3 HD. The meter itself costs ≈ 3 Firestore writes + 1 transaction per synthesis and 1 read per page load. That is well inside Firestore's free daily quota, so ≈ ¥0.

## Effort

| Task | Size | Days |
|---|---|---|
| 1 Listening test + latency measurement (gate) | S | 0.5 |
| 2 GCP setup (API, bucket, IAM, lifecycle) | S | 0.5 |
| 3 Speech text + chunking | S | 0.5 |
| 4 TTS synthesizer | M | 1 |
| 5 Audio store + Firestore pointer + delete cleanup | M | 1 |
| 6 Audio generator + route | M | 1.5 |
| 7 Player core (context, `<audio>`, Media Session) | L | 2 |
| 8 Listen UI, queue, auto-advance, mark read, resume | M | 1.5 |
| 9 e2e + real iPhone check | M | 1 |
| *Subtotal read-aloud* | | *9.5* |
| 10 Character counting + PT usage month | S | 0.5 |
| 11 Usage store: reserve/settle transaction, log, monthly aggregate, settings | M | 1 |
| 12 Synthesizer outcome per chunk + generator wiring (cap, cache hits) | M | 1 |
| 13 `GET /api/tts/usage`, `PUT /api/tts/settings`, 409 `free_tier_cap` | S | 0.5 |
| 14 Usage chip, sheet/popover, 80 % banner, cap dialog, queue stop | M | 1.5 |
| 15 e2e for 80 % / 100 % + budget-alert docs | S | 0.5 |
| *Subtotal usage meter* | | *+5* |
| **Total** | | **≈ 14.5 days** |

Build order: 1 → 2 → 3 → 4 → 10 → 5 → 11 → 6 → 12 → 13 → 7 → 8 → 14 → 9 → 15. The meter lands before the audio route can be reached in production, so no synthesis goes uncounted.

## Global Constraints

- TDD red/green for every task. No code comments. No lint or type suppression (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`).
- Feature branch + PR; never push to `main`. Codex reviews every push.
- No install outside the repo without asking. GCP resources (Task 2) are created by the user or with explicit approval.
- Region `asia-northeast1` for the bucket. Bucket name `hamster-52b093-tts-audio`.
- Audio format MP3, mono, 24 kHz. Signed URL lifetime 3600 s.
- Cloud TTS request text ≤ 5,000 bytes (JA ≈ 3 bytes/char). Chunks are split at ≤ 1,500 bytes (`TTS_CHUNK_BYTES`) on paragraph, then sentence boundaries, then hard-split at a code-point boundary. Chunks are synthesized in parallel, at most 4 requests at a time, with a 90 s timeout per request; the MP3 frames are concatenated in chunk order (Cloud TTS MP3s have no ID3/Xing header, measured in Task 1).
- Voices: `en-US-Chirp3-HD-Kore` and `ja-JP-Chirp3-HD-Kore` (chosen in Task 1), set as constants.
- Backend env: `AUDIO_BUCKET` (unset ⇒ audio disabled, the route answers 503, and the app hides the Listen controls).
- Backend env: `TTS_FREE_CHARS` (default `1000000`). Warning threshold 80 %, over at 100 %. Usage month key `YYYY-MM` in `America/Los_Angeles`.
- Usage collections: `ttsUsage/{autoId}` (per synthesis), `ttsUsageMonthly/{YYYY-MM}` (aggregate, `FieldValue.increment` only), `settings/tts`. All are backend-only: Firestore rules stay deny-all for clients, as today.
- Numbers in the UI use `toLocaleString('en-US')`. The reset time is shown in the viewer's time zone plus PT.

## Review Focus

1. **Locked phone at the end of an item while the next MP3 isn't ready.** iOS may close the audio session at a natural `ended`, and the queue stops. Expected: the next URL is resolved as soon as the current item starts playing, so `ended` swaps `src` and calls `play()` synchronously. Tests: Task 8 `prefetches the next item on play start` and `advances synchronously on ended with a prefetched url`.
2. **Summary regenerated after audio was made.** Expected: never play stale audio. The object key and pointer carry `sourceHash`, and a hash mismatch means regenerate. Test: Task 6 `regenerates when the summary changed`.
3. **Bookmark deleted while generation runs.** Expected: no pointer is written and the object is removed. Test: Task 6 `drops audio when the bookmark vanished`.
4. **Paused for over an hour, then resumed (signed URL expired).** Expected: playback resumes after a fresh URL is fetched at the same position. Test: Task 7 `refreshes an expired url on error and keeps position`.
5. **Two taps or two instances asking for the same audio.** Expected: one synthesis per instance (join in flight). Across the 2 instances, the second write wins harmlessly. Test: Task 6 `joins an in-flight generation`.
6. **Two instances reserve near the cap at the same time.** Expected: the Firestore transaction admits only the reservations that fit. Test: Task 11 `admits only reservations that fit under the cap`.
7. **Instance dies between the TTS call and the settle.** Expected: the chars stay `pending` and still count toward the meter and cap (they over-count, never under-count). Test: Task 11 `counts pending chars as used`.
8. **Month rolls over mid-synthesis (Dec 31 23:59 PT).** Expected: the settle increments the month stored on the log entry, not the month at settle time. Test: Task 11 `settles into the reservation month`.
9. **Locked-phone queue hits the cap.** Expected: the prefetch gets 409 `free_tier_cap`. The queue ends after the current item, with no retry loop, and the dialog shows when the page is next visible. Test: Task 14 `stops the queue on free_tier_cap`.
10. **Counter vs bill.** Expected: the counter ≥ Google's count for this project (timeouts counted, pending counted). Known gaps where it is lower: other projects on the billing account, and Task 1's samples. The budget alert (Task 15) catches those.

---

### Task 1: Listening test and latency gate (no code merged)

**Files:** scratch only (outside the repo).

**Done 2026-12-19** (results: Task 1 measured Chirp 3 HD EN 29–31 s, JA 49–51 s sequential; Neural2 6–9 s; Gemini Flash-Lite TTS 19–24 s. Chirp 3 HD MP3 is 32 kbps CBR, 24 kHz mono; Neural2 is 64 kbps. The user picked Chirp 3 HD Kore.)

- [x] **Step 1:** With the user's approval, enable `texttospeech.googleapis.com`. Synthesize one fixed EN summary and one fixed JA summary (from the e2e fixtures, not real data) with Chirp 3 HD (2 voices each), Neural2 (1 each) and Gemini 3.8 Flash-Lite TTS (1 each): 8 samples, ≈ 25k chars, ¥0 (free tiers) to ≈ ¥40. The Chirp 3 HD samples (≈ 12k chars) use the same monthly free 1M, but the app's meter does not see them (Task 10 does not exist yet). Note the date. If it falls in the launch month, lower `TTS_FREE_CHARS` for that month or accept the 1–2 % gap.
- [x] **Step 2:** Record the wall-clock synthesis time per sample and the MP3 bitrate and size.
- [x] **Step 3:** The user listens and picks an engine and voices. If the pick is a Gemini model, swap Task 4's implementation (same interface) and add a WAV→MP3 step. Update D1 and the constants.

### Task 2: GCP setup (user-run, documented in README)

**Files:** Modify `README.md` (new "Read aloud" section with the one-time setup), `.github/workflows/backend.yml:84` (add `AUDIO_BUCKET=hamster-52b093-tts-audio` to `--set-env-vars`).

- [ ] **Step 1:** Document the commands. Create the bucket `gcloud storage buckets create gs://hamster-52b093-tts-audio --location asia-northeast1 --uniform-bucket-level-access --public-access-prevention`. Add a lifecycle rule (delete age > 30 days). Grant `roles/storage.objectAdmin` on the bucket and `roles/iam.serviceAccountTokenCreator` on itself (for `signBlob`) to `307699341719-compute@developer.gserviceaccount.com`. Enable the TTS API.
- [ ] **Step 2:** Commit (docs + workflow env).

### Task 3: Speech text and chunking

**Files:** Create `backend/src/services/speechText.ts`, `backend/src/services/speechText.test.ts`

**Interfaces:**
- Produces: `toSpeechText(markdown: string): string`, `chunkForTts(text: string, maxBytes: number): string[]`

- [ ] **Step 1: Failing tests**

```ts
it('drops markdown syntax but keeps words', () => {
  expect(toSpeechText('## Key points\n\n- **Why move** — Cron skipped jobs.')).toBe('Key points.\n\nWhy move — Cron skipped jobs.')
})
it('ends Japanese headings with a Japanese full stop', () => {
  expect(toSpeechText('## 要点\n\n- **理由** — 移行した。')).toBe('要点。\n\n理由 — 移行した。')
})
it('drops tables', () => {
  expect(toSpeechText('Intro.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nEnd.')).toBe('Intro.\n\nEnd.')
})
it('keeps every chunk under the byte limit and loses no text', () => {
  const ja = 'これはテストの文です。'.repeat(400)
  const chunks = chunkForTts(ja, 1500)
  expect(chunks.every((c) => Buffer.byteLength(c) <= 1500)).toBe(true)
  expect(chunks.join('')).toBe(ja)
})
it('splits an over-long sentence at the byte limit', () => {
  const long = 'あ'.repeat(1000)
  expect(chunkForTts(long, 1500).map((c) => Buffer.byteLength(c))).toEqual([1500, 1500])
})
```

- [ ] **Step 2:** Run `cd backend && npx vitest run src/services/speechText.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement. Headings get a trailing `.` in English and `。` in Japanese (a heading that already ends in sentence punctuation keeps it). Bullets and bold markers are stripped. Tables are removed. Chunking splits on paragraphs, then on sentence ends (`。．.!?！？`), then hard-splits at a code-point boundary.
- [ ] **Step 4:** Run again. Expected: PASS. Then `npm run lint && npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat: convert summaries to speech text`.

### Task 4: TTS synthesizer

**Files:** Create `backend/src/services/tts.ts`, `backend/src/services/tts.test.ts`. Modify `backend/package.json` (add `@google-cloud/text-to-speech`).

**Interfaces:**
- Consumes: `chunkForTts` (Task 3)
- Produces: `type SpeechLang = 'en' | 'ja'`; `interface Synthesizer { synthesize(text: string, lang: SpeechLang): Promise<{ mp3: Buffer; durationSec: number }> }`; `createCloudTtsSynthesizer(client?: Pick<TextToSpeechClient, 'synthesizeSpeech'>): Synthesizer`; `mp3DurationSec(mp3: Buffer): number`; `class SynthesisError extends Error`

- [ ] **Step 1: Failing tests** (fake client)

```ts
it('sends each chunk with the voice for its language and concatenates the mp3s', async () => {
  const calls: unknown[] = []
  const client = { synthesizeSpeech: async (req: unknown) => { calls.push(req); return [{ audioContent: FRAME_32K_1S }] } }
  const out = await createCloudTtsSynthesizer(client).synthesize('あ'.repeat(1000), 'ja')
  expect(calls).toHaveLength(2)
  expect(calls[0]).toMatchObject({ voice: { languageCode: 'ja-JP', name: JA_VOICE }, audioConfig: { audioEncoding: 'MP3' } })
  expect(out.mp3.length).toBe(FRAME_32K_1S.length * 2)
  expect(out.durationSec).toBeCloseTo(2, 0)
})
it('wraps client failures in SynthesisError', async () => {
  const client = { synthesizeSpeech: async () => { throw new Error('quota') } }
  await expect(createCloudTtsSynthesizer(client).synthesize('Hi.', 'en')).rejects.toBeInstanceOf(SynthesisError)
})
```

`FRAME_32K_1S` is a fixture MP3 of 1 s silence (MPEG-2 Layer III, 32 kbps, 24 kHz), committed under `backend/src/services/__fixtures__/`.

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Chunks of ≤ 1,500 bytes are sent in parallel with at most 4 requests in flight, results are concatenated in chunk order, 90 s timeout per call. After any chunk fails, no further chunk is started (chunks already in flight finish and are counted). A quota / 429 (`RESOURCE_EXHAUSTED`) error is a failure like any other. `mp3DurationSec` reads the bitrate and sample rate from the first frame header (Chirp 3 HD returns 32 kbps, Neural2 64 kbps) and computes `bytes*8/bitrate` (CBR output). Extra tests: `keeps at most 4 requests in flight`, `keeps chunk order when later chunks finish first`, `starts no new chunk after a failure`, `reads 64 kbps frames`.
- [ ] **Step 4:** Run. Expected: PASS. Lint and tsc are clean.
- [ ] **Step 5:** Commit `feat: synthesize speech with Cloud TTS`.

### Task 5: Audio store, Firestore pointer, delete cleanup

**Files:** Create `backend/src/services/audioStore.ts`, `audioStore.test.ts`. Modify `backend/src/services/firestore.ts` (type, `toBookmark`, new functions, `deleteBookmark`), `firestore.test.ts`, `firestore.emulator.test.ts`, `backend/src/services/withoutTranslation.ts` (also strip `audio` from the list response).

**Interfaces:**
- Produces:
  - `interface AudioMeta { path: string; sourceHash: string; durationSec: number }`; `BookmarkDoc.audio?: Partial<Record<SpeechLang, AudioMeta>>`
  - `storeAudioMeta(id: string, lang: SpeechLang, meta: AudioMeta, source: string): Promise<boolean>`: a transaction that writes only if the bookmark exists and its current source text for `lang` still hashes to `meta.sourceHash`
  - `sourceHash(text: string): string` (sha256 hex, first 16 chars)
  - `interface AudioStore { save(path: string, mp3: Buffer): Promise<void>; signedUrl(path: string, ttlSec: number): Promise<string>; removeAll(bookmarkId: string): Promise<void> }`; `createGcsAudioStore(bucketName: string): AudioStore`; `audioPath(id: string, lang: SpeechLang, hash: string): string` → `audio/${id}/${lang}-${hash}.mp3`
  - `updateSummary` and `saveVideoSummary` also delete `audio` (as they already do for `summaryTranslation`)

- [ ] **Step 1: Failing tests:** `toBookmark` parses a valid `audio` map and drops malformed entries. `updateSummary` clears `audio`. `storeAudioMeta` returns false when the summary changed or the doc is gone (emulator test). `audioPath('b1','ja','abc')` is `'audio/b1/ja-abc.mp3'`. The list response has no `audio` field.
- [ ] **Step 2:** Run `npm test` and `npm run test:emulator` (root). Expected: FAIL.
- [ ] **Step 3:** Implement. The GCS store uses `getStorage().bucket(name)` from firebase-admin (`contentType: 'audio/mpeg'`, `cacheControl: 'private, max-age=3600'`, signed URL v4 `read`). `removeAll` = `deleteFiles({ prefix: 'audio/<id>/' })`. The route-level delete calls `removeAll` after the Firestore delete and logs failures without changing the 204.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat: store audio pointers and clean up audio on delete`.

### Task 6: Audio generator and route

**Files:** Create `backend/src/services/audioGeneration.ts`, `audioGeneration.test.ts`. Modify `backend/src/routes/bookmarks.ts`, `bookmarks.test.ts`, `backend/src/app.ts`.

**Interfaces:**
- Consumes: Tasks 3–5.
- Produces:
  - `speechSource(bookmark: BookmarkDoc, lang: SpeechLang): string | null`: `ja` → the summary if it is Japanese, else `summaryTranslation`; `en` → the summary if it is English, else null
  - `createAudioGenerator({ synthesizer, store }): { getOrCreate(bookmark: BookmarkDoc, lang: SpeechLang): Promise<AudioMeta> }`, which throws `NoSpeechSourceError` or `SynthesisError`
  - `createBookmarksRouter({ summaries, audio })`, where `audio` is `{ generator, store } | null` (null ⇒ 503)
  - `POST /api/bookmarks/:id/audio` body `{ lang: 'en' | 'ja' }` → `200 { url: string, durationSec: number, expiresAt: string }`; `400` bad lang; `404`; `409 { code: 'no_source' }`; `503` disabled; `502` synthesis failed

- [ ] **Step 1: Failing tests:** `reuses stored audio when the hash matches` (synthesizer not called), `regenerates when the summary changed`, `joins an in-flight generation` (two calls → 1 synth), `drops audio when the bookmark vanished` (`storeAudioMeta` → false ⇒ the store removes the path and the generator throws `BookmarkGoneError` → route 404), route status codes as listed, and `503 when AUDIO_BUCKET is unset`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. In-flight map keyed by `${id}:${lang}:${hash}`. The app builds `audio` from `process.env.AUDIO_BUCKET`.
- [ ] **Step 4:** Run the full backend suite, lint and tsc. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add audio generation endpoint`.

### Task 7: Player core

**Files:** Create `frontend/src/player/PlayerContext.tsx`, `PlayerContext.test.tsx`, `frontend/src/player/mediaSession.ts`, `mediaSession.test.ts`, `frontend/src/player/resume.ts`, `resume.test.ts`, `frontend/src/components/PlayerBar.tsx`, `PlayerBar.test.tsx`. Modify `frontend/src/App.tsx` (wrap `<Routes>` in `<PlayerProvider>`, render `<PlayerBar/>` outside routes), `frontend/src/api.ts` (`createAudio(id: string, lang: 'en'|'ja'): Promise<{ url: string; durationSec: number; expiresAt: string }>`).

**Interfaces:**
- Produces:
  - `interface QueueItem { id: string; title: string; host: string; lang: 'en' | 'ja' }`
  - `usePlayer(): { current: QueueItem | null; status: 'idle'|'loading'|'playing'|'paused'|'error'; position: number; duration: number; rate: number; upNext: number; playQueue(items: QueueItem[], start: number): void; toggle(): void; seekBy(sec: number): void; next(): void; previous(): void; setRate(rate: 1 | 1.25 | 1.5 | 1.75 | 2): void; onItemEnded(cb: (id: string) => void): () => void }`
  - `bindMediaSession(audio: HTMLAudioElement, item: QueueItem, actions: { play, pause, seekBy, seekTo, next, previous }): () => void`, which sets metadata (title, artist = host, artwork = `/web-app-manifest-512x512.png`) and `setPositionState`, and registers handlers only after the first `playing` event
  - `loadPosition(id: string, lang: string): number`, `savePosition(id: string, lang: string, sec: number): void` (key `hamster.tts.pos.<id>.<lang>`, try/catch, saves every 5 s and on pause; clears on ended)

- [ ] **Step 1: Failing tests:** one `<audio>` element persists across route changes; rate persists across items; `refreshes an expired url on error and keeps position` (error event → `createAudio` again → `currentTime` restored); Media Session handlers are registered after `playing`, not before; seekbackward/seekforward are 15 s / 30 s; PlayerBar renders title, time, and controls with accessible names (`Back 15 seconds`, `Pause`, `Forward 30 seconds`, `Next`, `Speed 1.25×`).
- [ ] **Step 2:** Run `cd frontend && npx vitest run src/player src/components/PlayerBar.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement. The bar is fixed at the bottom with safe-area padding, and the page gets bottom padding while the bar is visible.
- [ ] **Step 4:** Run. Expected: PASS. Lint and tsc are clean.
- [ ] **Step 5:** Commit `feat: add audio player with lock-screen controls`.

### Task 8: Listen UI, queue, auto-advance, mark read

**Files:** Create `frontend/src/player/queue.ts`, `queue.test.ts`. Modify `frontend/src/pages/BookmarksPage.tsx` (Play unread button beside the filter, wired to the read-toggle code path), `frontend/src/components/BookmarkList.tsx` (row ▶ button), `frontend/src/pages/BookmarkPage.tsx` (Listen pill + EN/JA choice), and the matching tests.

**Interfaces:**
- Consumes: Task 7 `usePlayer`, existing `api.setReadState`.
- Produces: `buildUnreadQueue(bookmarks: Bookmark[], startId?: string): { items: QueueItem[]; start: number }`, which keeps unread bookmarks with a `summary`, in list order. `lang` comes from `textLanguage(summary)`. The next item's audio is resolved as soon as the current item fires `playing` (not at 80 %).

- [ ] **Step 1: Failing tests:** the queue skips read items and items without a summary; `Play unread (n)` shows only when n > 0 and audio is enabled; the row ▶ starts the queue at that row; the next item's URL is requested when the current item starts playing (`prefetches the next item on play start`); `advances synchronously on ended with a prefetched url` (`src` set and `play()` called in the same handler); `ended` marks read through the same optimistic path as the check button; the JA pill is enabled only when the summary is JA or a translation exists.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the frontend suite, lint and tsc. Expected: PASS.
- [ ] **Step 5:** Commit `feat: play unread summaries as a queue`.

### Task 9: e2e and device check

**Files:** Create `e2e/tests/read-aloud.spec.ts`. Modify `backend/src/index.ts` or the e2e start script so e2e runs with a fake synthesizer and the Firebase Storage emulator (`FIREBASE_STORAGE_EMULATOR_HOST`, add `storage` to the emulator list in `firebase.json`).

- [ ] **Step 1:** e2e: seed 2 unread bookmarks → Play unread → the bar shows item 1 → the `ended` event is dispatched → item 2 plays and item 1 shows "Read".
- [ ] **Step 2:** Run `cd e2e && npm test`. Expected: PASS.
- [ ] **Step 3:** Manual check on a real iPhone (Safari tab, and Home-Screen icon): lock the screen mid-item, check the lock-screen title and artwork, ⏭ from the lock screen, auto-advance while locked, resume after 2 min paused, resume after >1 h paused. Record the results in the PR.
- [ ] **Step 4:** Commit `test: cover read-aloud end to end`. Open the PR.

### Task 10: Character counting and usage month

**Files:** Create `backend/src/services/ttsUsageRules.ts`, `ttsUsageRules.test.ts`. Modify `backend/src/services/speechText.ts`, `speechText.test.ts`.

**Interfaces:**
- Produces: `billableChars(text: string): number` (code points: `[...text].length`); `usageMonth(at: Date): string` (`YYYY-MM` in `America/Los_Angeles`); `monthResetAt(month: string): Date` (first instant of the next PT month); `usageState(used: number, limit: number): 'ok' | 'warn' | 'over'` (warn ≥ 80 %, over ≥ 100 %); `FREE_CHARS_DEFAULT = 1_000_000`

- [ ] **Step 1: Failing tests**

```ts
it('counts spaces and line breaks', () => {
  expect(billableChars('Key points.\n\nWhy move')).toBe(21)
})
it('counts each Japanese character once, not per byte', () => {
  expect(billableChars('要点。')).toBe(3)
})
it('chunk counts add up to the whole text', () => {
  const text = toSpeechText(JA_FIXTURE)
  expect(chunkForTts(text, 1500).reduce((n, c) => n + billableChars(c), 0)).toBe(billableChars(text))
})
it('speech text has no astral characters, so code points equal UTF-16 units', () => {
  const t = toSpeechText('Ship it 🚀 today 𠮷')
  expect([...t].length).toBe(t.length)
})
it('uses the Pacific Time month', () => {
  expect(usageMonth(new Date('2027-01-01T07:59:59Z'))).toBe('2026-12')
  expect(usageMonth(new Date('2027-01-01T08:00:00Z'))).toBe('2027-01')
  expect(usageMonth(new Date('2027-04-01T06:59:59Z'))).toBe('2027-03')
})
it('resets at 00:00 PT on the first of the next month', () => {
  expect(monthResetAt('2026-12').toISOString()).toBe('2027-01-01T08:00:00.000Z')
  expect(monthResetAt('2027-03').toISOString()).toBe('2027-04-01T07:00:00.000Z')
})
it('warns at 80 % and is over at 100 %', () => {
  expect([799_999, 800_000, 999_999, 1_000_000].map((u) => usageState(u, 1_000_000))).toEqual(['ok', 'warn', 'warn', 'over'])
})
```

`𠮷` is an astral kanji. Stripping it is accepted for summaries; the test pins the decision.

- [ ] **Step 2:** Run `cd backend && npx vitest run src/services/ttsUsageRules.test.ts src/services/speechText.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Use `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' })` for the month. `monthResetAt` searches the PT offset with `Intl` (no new dependency). `toSpeechText` removes `/[\u{10000}-\u{10FFFF}]/gu`.
- [ ] **Step 4:** Run. Expected: PASS. Lint and tsc are clean.
- [ ] **Step 5:** Commit `feat: count TTS characters the way Cloud TTS bills them`.

### Task 11: Usage store

**Files:** Create `backend/src/services/ttsUsageStore.ts`, `ttsUsageStore.emulator.test.ts`, `ttsUsageStore.test.ts`.

**Interfaces:**
- Consumes: Task 10.
- Produces:
  - `interface UsageEntry { bookmarkId: string; lang: SpeechLang; voice: string; chars: number; requests: number; month: string; status: 'pending' | 'ok' | 'partial' | 'failed'; okChars: number; uncertainChars: number; rejectedChars: number; errorCode?: string; createdAt: Timestamp; settledAt?: Timestamp }` in `ttsUsage/{autoId}`
  - `ttsUsageMonthly/{YYYY-MM}`: `{ okChars, uncertainChars, rejectedChars, pendingChars, syntheses, failures, cacheHits, chars: { en, ja }, updatedAt }`
  - `settings/tts`: `{ hardStop: boolean, allowPaidMonth: string | null }` (missing doc ⇒ `{ hardStop: true, allowPaidMonth: null }`)
  - `usedChars(m) = okChars + uncertainChars + pendingChars`
  - `createUsageStore({ db, limit, now }): { reserve(req: { bookmarkId; lang; voice; chars; requests }): Promise<{ entryId: string; month: string }>; settle(entryId: string, outcome: { okChars: number; uncertainChars: number; rejectedChars: number; errorCode?: string }): Promise<void>; recordCacheHit(): Promise<void>; getUsage(): Promise<UsageSummary>; updateSettings(p: { hardStop?: boolean; allowPaidThisMonth?: boolean }): Promise<UsageSummary> }`
  - `class CapReachedError extends Error { usage: UsageSummary; chars: number }`
  - `interface UsageSummary { month; limit; usedChars; okChars; uncertainChars; pendingChars; remaining; percent; state; syntheses; failures; cacheHits; chars: { en; ja }; resetsAt: string; hardStop: boolean; allowPaid: boolean }`

- [ ] **Step 1: Failing tests** (emulator for the transaction ones):
  - `reserve writes a pending entry and adds pendingChars`
  - `settle moves pending to ok` (and to `uncertain` / `rejected`; status `partial` when both ok and failed > 0)
  - `counts pending chars as used`
  - `admits only reservations that fit under the cap`: limit 10,000, used 6,000, two parallel reserves of 3,000 ⇒ one resolves and one throws `CapReachedError`
  - `lets a reservation through when hardStop is off or allowPaidMonth is this month`; `allowPaidMonth` from last month does not count
  - `settles into the reservation month` (fake `now` crosses the month between reserve and settle)
  - `starts a new month at zero`
  - `recordCacheHit increments cacheHits only`
- [ ] **Step 2:** Run `npm run test:emulator` (root) and `cd backend && npx vitest run src/services/ttsUsageStore.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. `reserve` = `db.runTransaction`: read the monthly and settings docs, then check `hardStop && allowPaidMonth !== month && usedChars + chars > limit` ⇒ throw. Otherwise create the entry and `increment(pendingChars, chars)`. `settle` = a batch: update the entry, and on the entry's month doc `increment(pendingChars, -chars)`, `okChars`, `uncertainChars`, `rejectedChars`, `chars.<lang>` (ok + uncertain), `syntheses`, `failures` (when status ≠ ok).
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat: record TTS usage per synthesis and per month`.

### Task 12: Count every synthesis in the generator

**Files:** Modify `backend/src/services/tts.ts`, `tts.test.ts` (Task 4), `backend/src/services/audioGeneration.ts`, `audioGeneration.test.ts` (Task 6).

**Interfaces:**
- Changes Task 4: `synthesize` resolves `{ mp3, durationSec, chars }`. `SynthesisError` gains `sent: { okChars: number; uncertainChars: number; rejectedChars: number }` and `code: string`. Chunks not yet started when a chunk fails are not sent and not counted; chunks already in flight are counted by their own outcome.
- Changes Task 6: `createAudioGenerator({ synthesizer, store, usage })`. `getOrCreate` throws `CapReachedError` before any TTS call.
- Classification by gRPC code: `3 INVALID_ARGUMENT, 7 PERMISSION_DENIED, 8 RESOURCE_EXHAUSTED, 9 FAILED_PRECONDITION, 16 UNAUTHENTICATED` ⇒ rejected. `2 UNKNOWN, 4 DEADLINE_EXCEEDED, 13 INTERNAL, 14 UNAVAILABLE`, the local 90 s timeout and anything else ⇒ uncertain.

- [ ] **Step 1: Failing tests:**
  - `reserves the billable chars of all chunks before the first call`
  - `settles ok with the sum of the chunk chars`
  - `counts a timed-out chunk as uncertain and stops sending`
  - `counts an INVALID_ARGUMENT chunk as rejected`
  - `partial failure counts the sent chunks only` (chunk 1 ok, chunk 2 `UNAVAILABLE`, chunk 3 not sent)
  - `does not call the synthesizer when the cap is reached`
  - `a cache hit records a hit and no chars`
  - `a joined in-flight call reserves once`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `reserve` happens after the cache check and inside the in-flight join, so a join never reserves twice. `settle` runs in `finally`, and a settle failure is logged but does not fail the request (the chars stay pending, which over-counts).
- [ ] **Step 4:** Run the backend suite, lint and tsc. Expected: PASS.
- [ ] **Step 5:** Commit `feat: count and cap TTS characters per synthesis`.

### Task 13: Usage API

**Files:** Create `backend/src/routes/ttsUsage.ts`, `ttsUsage.test.ts`. Modify `backend/src/routes/bookmarks.ts`, `bookmarks.test.ts`, `backend/src/app.ts`.

**Interfaces:**
- `GET /api/tts/usage` → `200 UsageSummary`; `503` when audio is disabled.
- `PUT /api/tts/settings` body `{ hardStop?: boolean, allowPaidThisMonth?: boolean }` → `200 UsageSummary`; `400` on any other key or a non-boolean.
- `POST /api/bookmarks/:id/audio` → the 200 body gains `usage: UsageSummary`. New status `409 { code: 'free_tier_cap', chars: number, estimateJpy: number, usage: UsageSummary }`. `estimateJpy = round(chars × 30 / 1e6 × 162)`.

- [ ] **Step 1: Failing tests:** the status codes and bodies above, auth required (same middleware as `/api/bookmarks`), `allowPaidThisMonth: true` stores the current PT month, and `false` clears it.
- [ ] **Step 2–4:** Run → FAIL, implement, run → PASS, lint and tsc are clean.
- [ ] **Step 5:** Commit `feat: expose TTS usage and cap settings`.

### Task 14: Usage UI

**Files:** Create `frontend/src/usage/UsageContext.tsx`, `UsageContext.test.tsx`, `frontend/src/components/UsageChip.tsx`, `UsageSheet.tsx`, `UsageBanner.tsx`, `CapDialog.tsx` and their tests. Modify `frontend/src/api.ts` (`getTtsUsage`, `updateTtsSettings`, the `createAudio` result and the `free_tier_cap` error type), `frontend/src/App.tsx` (`<UsageProvider>` inside `<PlayerProvider>`), `frontend/src/pages/BookmarksPage.tsx` (chip left of Sign out, banner under the header), `frontend/src/player/PlayerContext.tsx` (handle 409).

**Interfaces:**
- `useUsage(): { usage: UsageSummary | null; refresh(): Promise<void>; apply(u: UsageSummary): void; setHardStop(on: boolean): Promise<void>; allowPaidThisMonth(): Promise<void> }`

- [ ] **Step 1: Failing tests:**
  - the chip shows `41%` with the accessible name `Read-aloud usage 41 percent`; its class is neutral below 80, amber at 80–99 and red at ≥ 100
  - the chip is hidden when `GET /api/tts/usage` answers 503
  - the banner renders only when `state !== 'ok'`, with the remaining summaries `≈ floor(remaining / 3,490)`
  - the sheet shows `412,380 / 1,000,000 chars`, the remaining chars, syntheses by language, failed/uncertain chars, cache hits and the reset time (`Jan 1, 17:00 JST (00:00 PT)` for `Asia/Tokyo`)
  - toggling "Stop new audio at the free limit" calls `PUT /api/tts/settings`
  - `apply` is called with the `usage` of each audio response, so the meter moves without an extra GET
  - `stops the queue on free_tier_cap`: the prefetch gets 409 ⇒ the current item finishes, the queue ends with no retry, and `CapDialog` opens (immediately if `document.visibilityState === 'visible'`, else on the next `visibilitychange`)
  - CapDialog "Allow paid audio until Jan 1" ⇒ PUT, then retry `createAudio` once. "Play saved audio only" ⇒ close, and the queue skips items without saved audio
- [ ] **Step 2:** Run `cd frontend && npx vitest run src/usage src/components/Usage* src/components/CapDialog.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement. The sheet is a bottom sheet below 640 px and a popover anchored to the chip above it (Tailwind `sm:`). Focus is trapped while it is open, and Esc closes it.
- [ ] **Step 4:** Run the frontend suite, lint and tsc. Expected: PASS.
- [ ] **Step 5:** Commit `feat: show the read-aloud free-tier meter`.

### Task 15: e2e and budget alert docs

**Files:** Create `e2e/tests/tts-usage.spec.ts`. Modify `README.md` ("Read aloud" section).

- [ ] **Step 1:** e2e: seed `ttsUsageMonthly/<current PT month>` with `okChars: 850000` ⇒ amber `85%` chip and banner; open the chip ⇒ `850,000 / 1,000,000`. Seed `1000000` and an unread bookmark without audio ⇒ Play unread ⇒ the cap dialog shows and the fake synthesizer was not called.
- [ ] **Step 2:** Run `cd e2e && npm test`. Expected: PASS.
- [ ] **Step 3:** README: the user-run budget alert. In the console, Billing → Budgets & alerts → a budget scoped to service "Cloud Text-to-Speech API" (the service id is *unverified*; pick it from the list), amount ¥100, thresholds 50 % / 100 % on actual spend, email to billing admins. This also catches Chirp 3 HD use in other projects on the same billing account. Add a monthly check: Billing → Reports, group by SKU, "Count of characters for Chirp3-HD voices" (SKU id `F977-2280-6F1B` per Google's SKU list, *unverified*).
- [ ] **Step 4:** Commit `test: cover the TTS usage meter; document the budget alert`.

---

## Out of scope

- Reading full article text (needs Readability-style extraction, an `articleTexts/{id}` collection with ≤ 200k chars ≈ 600 KB JA < 1 MiB, and a backfill that refetches pages that may be gone or paywalled). Plan A+ later.
- Cross-device resume, playlists, offline download, a service worker or a `standalone` PWA display mode, sleep timer, word highlighting, MCP tool for audio, reading chat answers.
- Changing the summary prompt to sound better when spoken.
- Automated reconciliation with Google's numbers (BigQuery billing export, Cloud Monitoring). See D13. A usage history chart for past months: the monthly docs keep the data, but only the current month is shown.

## Sources

Every price and fact here is **from a search result, checked 2026-12-18** (WebSearch only; the result URL is cited). Facts that search did not confirm are marked *unverified*.

| Fact | Result URL |
|---|---|
| Gemini 3.8 Flash TTS: audio out $9 → **$18 / 1M tokens from 2027-01-01**, text in $0.50 → $1.00; batch $4.50 → $9 | https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash-tts , https://ai.google.dev/gemini-api/docs/pricing |
| Gemini 3.8 Flash-Lite TTS: $6 → **$12 / 1M audio tokens** from 2027-01-01 | https://www.neomanex.com/news/gemini-3-8-flash-tts-flash-lite-tts-api-pricing , https://www.eesel.ai/blog/gemini-3-8-flash-tts-pricing |
| 25 audio tokens = 1 s of audio (forum: $0.027/min from 2027) | https://www.eesel.ai/blog/gemini-3-8-flash-tts-pricing , https://discuss.ai.google.dev/t/gemini-tts-in-ai-studio-playground-not-api-free-tier-limits-and-paid-tier-cost/208092 |
| Gemini 3.8 TTS limits: 8,192 input / 16,384 output tokens; unary returns WAV by default (sample rate *unverified*) | https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash-tts.md.txt |
| Gemini-TTS via Cloud TTS: MP3/OGG_OPUS for unary, output cut at ≈ 655 s | https://docs.cloud.google.com/text-to-speech/docs/gemini-tts |
| Chirp 3 HD **$30 / 1M chars**, Neural2 **$16 / 1M**, first 1M chars/month free each | https://texttolab.com/blog/google-cloud-tts-pricing , https://www.developersdigest.tech/models/speech/google-cloud , https://diyai.io/ai-tools/audio-generation/google-cloud-text-to-speech-pricing/ |
| Chirp 3 HD has ja-JP, MP3 for unary (not streaming), GA in asia-northeast1 | https://docs.cloud.google.com/text-to-speech/docs/chirp3-hd |
| Cloud TTS **5,000 bytes per request** (content limit can't be raised) | https://docs.cloud.google.com/text-to-speech/quotas |
| GCS Standard asia-northeast1 ≈ $0.023 / GB-month (extract partly garbled); internet egress price *unverified* | https://cloud.google.com/storage/docs/pricing?hl=zh-cn |
| V4 signed URLs from Cloud Run need `roles/iam.serviceAccountTokenCreator` (signBlob) | https://docs.cloud.google.com/storage/docs/access-control/signing-urls-with-helpers , https://github.com/salrashid123/gcs_signedurl |
| Firestore document max 1 MiB | https://firebase.google.com/docs/firestore/usage , https://docs.cloud.google.com/firestore/quotas |
| iOS: AudioContext is suspended on lock (use a plain `<audio>`); register Media Session handlers after playback starts; natural `ended` can close the session; paused >30 s from lock screen can stop working (all anecdotal) | https://dev.to/amsyeung/getting-my-iphone-music-app-to-keep-playing-on-the-lock-screen-91f , https://developer.apple.com/forums/thread/762582 , https://github.com/jeffvli/feishin/issues/2769 , https://github.com/kenrick95/nikku/issues/62 |
| USD/JPY ≈ 161.8 (2026-12-15) → **¥162 / $** used | https://www.poundsterlinglive.com/data/currencies/usd-pairs/USDJPY-exchange-rate/history/2026 , https://mufgresearch.com/fx/jpy-weekly-14-december-2026/ |

### Usage-meter sources (WebSearch only, checked 2026-12-19)

| Fact | Status | Result URL |
|---|---|---|
| All characters in the input are counted, **including spaces and newlines**. SSML tags count, except `<mark>` | confirmed (Google pricing page) | https://cloud.google.com/text-to-speech/pricing |
| Japanese: multi-byte in UTF-8 but **charged as one character, not per byte**. The note sits under WaveNet/Standard, and Chirp 3 HD is assumed to follow the general rule | confirmed for the general rule; *unverified* that Chirp 3 HD has no exception | https://cloud.google.com/text-to-speech/pricing?hl=ja , https://cloud.google.com/text-to-speech/pricing |
| Code points vs UTF-16 units for astral characters (emoji) | *unverified*; made irrelevant by stripping astral characters (D8) | none found |
| Whether failed or timed-out requests are billed | *unverified* (no source found); counted conservatively (D9) | none found |
| Chirp 3 HD: first 1M chars/month free, then $30 / 1M | confirmed | https://cloud.google.com/text-to-speech/pricing |
| Free-tier limits are **per billing account, across all linked projects**, monthly, no rollover | confirmed (general Free Tier rule) | https://docs.cloud.google.com/free/docs/free-cloud-features |
| Free allowance is per voice family / SKU (Chirp 3 HD has its own 1M) | third-party report only | https://dev.to/just_a_side_project/i-checked-googles-own-billing-console-so-you-dont-have-to-the-real-text-to-speech-free-tier-2l0m |
| Month boundary: Cloud Billing budget periods start 00:00 PT. The invoice month's time zone is *unverified* | partly confirmed | https://docs.cloud.google.com/free/docs/free-cloud-features , https://docs.cloud.google.com/billing/docs |
| Users report billing counts that differ from their own counts (one thread: 2.3M billed vs 1.6M counted, unresolved) | anecdotal | https://www.googlecloudcommunity.com/gc/AI-ML/billing-report-count-of-characters-is-wrong/m-p/735681 |
| Billing → Reports grouped by SKU shows TTS characters. SKU "Count of characters for Chirp3-HD voices" `F977-2280-6F1B` | SKU id *unverified* against a live export | https://discuss.google.dev/t/how-can-i-check-my-google-cloud-text-to-speech-quota-usage-and-where-can-i-view-it/253984 , https://cloud.google.com/skus/sku-groups/ai-platform-apis |
| A Cloud Monitoring metric for TTS characters | not found | https://discuss.google.dev/t/text-to-speech-usage-number-of-synthesized-characters/125824 |

*Unverified, to be measured in Task 1:* synthesis latency, the MP3 bitrate Cloud TTS returns, and the TTS per-minute quotas (expected far above this app's ~1 request/min).
