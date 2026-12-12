# Translate on save — design

## Intent

When an English article is saved, its Japanese translation should already be there when the owner
opens the bookmark, so they don't have to press **Translate to Japanese** and wait. The page still
opens in English. Only the timing of the existing translation changes, plus the stored copy that
makes it ready.

## How it works today (what this builds on)

- **Save:** `POST /api/bookmarks` (`saveBookmark`) stores url, title and favicon and returns `201`
  at once. Then the client starts the summary: the list page calls `POST /:id/summary`, MCP
  `save_link` calls `runSummary`. Both run `createSummaryGenerator().start` →
  `generateArticleSummary` on the Cloud Run backend, inside that request. It fetches the article,
  runs `summarize`, then `summarizeShort`, then `db.updateSummary` (which clears `labels`), then
  `generateLabels`. Cloud Run runs with `--timeout 600 --no-cpu-throttling --min-instances 0
  --max-instances 2`. Nothing uses a job queue.
- **Translation:** `POST /:id/translation` calls `translate(bookmark.summary)`, a
  `gemini-3.8-flash` call with thinking LOW, a 30 s timeout and a 16 384-token output cap, which
  fails on `MAX_TOKENS`. It translates the **stored detailed summary**, not the article. It answers
  `{ translation, source, labels? }`. **Nothing is stored**, and a backend test checks that
  ("does not store the translation"). The README says this is on purpose: a regenerated summary can
  never sit next to a stale Japanese version.
- **UI:** `BookmarkPage` shows the button only when `textLanguage(summary) === 'en'`. That is a
  frontend heuristic: Japanese script under 20 % of the text counts as English. It keeps
  `{ source, text }` in React state and pairs it with the shown summary by `source`. Labels read
  `Translate to Japanese` → `Translating…` → `Show English` / `Show Japanese`. Polling stops once
  the summary and labels are both there.
- **Language:** nothing about language is stored. The summarizer writes English and Japanese
  articles in their own language and **everything else in English**, so "the summary is English"
  means "English article, or an article that is neither English nor Japanese".
  `shortSummarizer` has a model-based classifier, but it lives in the file that the unrelated
  `fix/short-summary-language` branch is changing, so this work leaves it alone.

## Goals

- An English article's summary gets a Japanese translation made and stored right after the summary
  is stored, on the server, with no extra client step. This covers saves from the app and from
  Muse.
- Opening the bookmark still shows English. The toggle reads **Show Japanese** and switches
  instantly, with no Gemini call.
- No double translation: pressing the button while the automatic one is running, or after it is
  stored, never starts a second paid call.

## Non-goals and anti-goals

- No change to how summaries or short summaries are made, their language, or their models.
  `summarizer.ts` and `shortSummarizer.ts` are not touched.
- Summaries that are already Japanese are not translated.
- Saving and summarizing must not get slower or less reliable because of this. A translation
  failure must never fail or delay the summary or the labels.
- A stored translation must never be shown next to a summary it wasn't made from.

## Approaches

1. **Inline in the summary pipeline, awaited:** after `updateSummary`, translate in parallel with
   labels and return both. Simple and deterministic. But it makes `POST /summary` and Muse's 45 s
   `save_link` wait for the slowest of the two. A flash translation of a summary takes several
   seconds or more, so Muse would answer "Still summarizing" more often.
2. **Kicked off from the pipeline, not awaited, tracked in memory (recommended):** after
   `updateSummary` succeeds, start the translation without awaiting it. Register the run in an
   in-flight map, as the summary generator already does, and store the result with a conditional
   write. The summary and labels return exactly as fast as today. `POST /:id/translation` reuses
   it: it serves the stored copy, or joins the run in flight, or translates on demand as today.
   The risk is that Cloud Run kills an instance mid-run. That is unlikely with
   `--no-cpu-throttling` and an instance that just served a request. If it happens, nothing is
   stored and the button still works.
3. **Client-triggered:** after the summary resolves, the list page calls `POST /translation`.
   Rejected for three reasons: it doesn't cover Muse saves, it depends on the tab staying open,
   and the server would still need to store the result.

A real job queue (Cloud Tasks) is out of proportion for a one-user app with no queue today.

## Design (approach 2)

**Storage.** A new optional bookmark field `summaryTranslation: string`, the Japanese translation
of the current `summary`.
- `updateSummary` and `saveVideoSummary` delete it, the same way they delete `labels`. Regenerating
  therefore can never leave a stale translation behind.
- A new `db.storeSummaryTranslation(id, source, translation)` runs a transaction. It writes only if
  the document still exists and its `summary === source`. Otherwise it does nothing and returns
  `false`. This closes the race where a regenerate lands while a translation is in flight, and the
  write never recreates a deleted bookmark.
- `toBookmark` reads the field. `GET /:id` returns it. The list response (`GET /`), `find_bookmarks`
  and `open_bookmark` leave it out, so list payloads and Muse output don't change. That is my call.

**Language gate.** Move the existing `textLanguage` heuristic to the backend as
`services/textLanguage.ts`, a copy of the frontend file with its own tests. Auto-translate only
when `textLanguage(summary) === 'en'`. This is the same rule that shows the button today.

**Translation runs.** A small `createTranslationRunner()` (`services/summaryTranslation.ts`)
provides:
- `start(id, source)`: calls `translate(source)` and then `storeSummaryTranslation`. Concurrent
  calls for the same `id + source` share one promise.
- `join(id, source)`: returns the promise in flight, or `undefined`.

`generateArticleSummary` gets the runner through `createSummaryGenerator({ translations })` and,
after `updateSummary` succeeds, calls
`if (isTranslatorConfigured() && textLanguage(summary) === 'en') void translations.start(id, summary)`.
A failure is caught inside the runner and logged, and nothing is stored. The router and the MCP
server share one runner instance, created in `app.ts` alongside the summary generator. Scope is
articles only, as asked. Video and transcript summaries keep the button as today.

**Regenerate.** Regenerate goes through the same `generateArticleSummary`, so an English
regenerate translates again. That keeps "ready when you open it" true. It costs one translation per
regenerate.

**`POST /:id/translation`.**
1. If `summaryTranslation` is stored (it is always for the current summary), return it with no
   Gemini call.
2. Otherwise, if `translations.join(id, summary)` returns a run, await it.
3. Otherwise run `translations.start(id, summary)`, which also stores the result. Manual
   translations are therefore reused next time too. That is my call; see open question 3.

The response shape stays `{ translation, source, labels? }`.

**UI (`BookmarkPage`).** When the loaded bookmark has `summaryTranslation`, seed
`translation = { source: summary, text: summaryTranslation }` with `showTranslation = false`. The
page opens in English and the button reads **Show Japanese**. While the automatic run is still
going, the page looks exactly as today: **Translate to Japanese**. Pressing it joins the run
(`Translating…`) instead of paying twice. Polling is not extended to wait for the translation, to
avoid extra reads. A page opened mid-run picks the translation up on the next load. `api.ts` gains
`summaryTranslation?: string` on `Bookmark`. The list page doesn't change.

**Failure and size.** The translator's existing 30 s timeout and `MAX_TOKENS` guard apply. On
failure nothing is stored and the button behaves as today. It is the summary that gets translated,
not the article, so a huge article doesn't make the translation bigger: the summary is already
capped by the summarizer. A Firestore document stays far below 1 MiB.

**Docs.** The README sections "Translating a summary" and "Summaries" are updated: the translation
is now stored, made automatically for English summaries, and cleared on regenerate. The backend test
"does not store the translation" is replaced by tests for the new behaviour.

## Cost and latency

- **Latency:** saving, summarizing, labels and Muse's 45 s wait stay the same, because the
  translation is not awaited. The translation is usually ready a few seconds to tens of seconds
  after the summary.
- **Cost:** one extra `gemini-3.8-flash` call per English article saved or regenerated, where
  today it costs nothing unless the button is pressed. The estimate is about 1–2 k input tokens and
  about 2–4 k output tokens, thinking included. At published introductory rates ($0.75 / $3.75 per
  M) that is roughly $0.01–0.02 per article. Third-party sources say the rates double on
  2027-01-01. Check this against Google's pricing page.

## Open questions (theirs)

1. **"English article" versus "English summary".** A French or German article gets an English
   summary today and shows the button. The recommendation is to auto-translate whatever shows the
   button, which is cheap and consistent. Strict English-only would need an extra classifier call
   on the article text.
2. **Existing English bookmarks.** The recommendation is no backfill. They keep the on-demand
   button, and from now on the result is stored after the first press. A backfill would write
   production data and cost money per bookmark, so it would be a separate, explicit task.
3. **Storing manual translations** (step 3 above). This is recommended. The alternative keeps
   manual presses unstored, exactly as today.
4. **Regenerate re-translates** English summaries automatically. This is recommended.

## Left to the builder

Names of the internal helpers, the test layout, and the exact transaction code.
