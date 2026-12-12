# Translate on save — design

Revision 2 (2026-12-12): the user removed the manual **Translate to Japanese** button. Translations
are made only automatically, and the page keeps only a show/hide toggle for a stored translation.

## Intent

When an English article is saved, its Japanese translation is made and stored then, so the owner can
flip to Japanese the moment they open the bookmark. The page still opens in English. There is no
longer any way to ask for a translation by hand.

## How it works today (what this builds on)

- **Save:** `POST /api/bookmarks` (`saveBookmark`) stores url, title and favicon and returns `201`.
  Then the client starts the summary: the list page calls `POST /:id/summary`, MCP `save_link` calls
  `runSummary`. Both run `createSummaryGenerator().start` → `generateArticleSummary` on Cloud Run,
  inside that request. It fetches the article, then `summarize` → `summarizeShort` →
  `db.updateSummary` (which clears `labels`) → `generateLabels`. Cloud Run runs with
  `--timeout 600 --no-cpu-throttling --min-instances 0 --max-instances 2`. There is no job queue.
- **Translation:** `POST /:id/translation` calls `translate(bookmark.summary)`, a
  `gemini-3.8-flash` call with thinking LOW, a 30 s timeout and a 16 384-token cap, which fails on
  `MAX_TOKENS`. It translates the **stored detailed summary**, not the article, and stores nothing on
  purpose, so a regenerated summary can't sit next to a stale translation.
- **UI:** `BookmarkPage` shows **Translate to Japanese** when `textLanguage(summary) === 'en'`,
  holds the result in React state, and offers **Show English** / **Show Japanese**.
- **Language:** nothing stored. The summarizer writes English and Japanese articles in their own
  language and everything else in English. `shortSummarizer.ts` is being changed on the unrelated
  `fix/short-summary-language` branch, so this work does not touch it.

## Decisions already made by the user

- The summary, short summary and their language stay exactly as they are.
- The default display is English. The translation is ready when the page is opened.
- Translate whatever summary would have shown the button: `textLanguage(summary) === 'en'`, with
  no extra classifier call. A French article with an English summary therefore gets one.
- No backfill of existing bookmarks as part of this work.
- Regenerating an English summary translates it again automatically.
- (Rev. 2) No button that creates a translation. Only the show/hide toggle, shown when a stored
  translation exists.

## Goals, non-goals, anti-goals

- Goal: an English summary written by the summary pipeline gets its Japanese translation stored on
  the server shortly after, for saves from the app and from Muse alike.
- Goal: the page opens in English, and the toggle switches instantly with no Gemini call.
- Non-goal: changing summarizer, short summarizer or translator prompts and models.
- Anti-goal: saving or summarizing becomes slower, or fails, because of translation.
- Anti-goal: a translation shown next to a summary it wasn't made from.

## Approaches (unchanged choice)

1. Inline and awaited in the summary pipeline: slows `POST /summary` and Muse's 45 s wait.
2. **Started from the pipeline, not awaited, stored with a conditional write (chosen).** Summary
   and labels return as fast as today.
3. Client-triggered after the summary: misses Muse saves and depends on the tab staying open.

## Design

**Storage.** An optional bookmark field `summaryTranslation: string`.
- `updateSummary` and `saveVideoSummary` delete it, as they delete `labels`.
- `db.storeSummaryTranslation(id, source, translation): Promise<boolean>` runs a transaction and
  writes only if the document exists and `summary === source`. It never stores against a newer
  summary and never recreates a deleted bookmark.
- `GET /:id` returns the field. `GET /` (list), `find_bookmarks` and `open_bookmark` leave it out.

**Language gate.** `backend/src/services/textLanguage.ts` is a copy of the frontend heuristic.

**Translation step.** `services/summaryTranslation.ts` exports
`translateSummary(id: string, source: string): Promise<void>`. It calls `translate(source)`,
retrying once on failure, then `storeSummaryTranslation`. It never rejects; failures are logged.
After `updateSummary` succeeds, the summary pipeline calls it without awaiting, when
`isTranslatorConfigured() && textLanguage(summary) === 'en'`. This applies to article summaries
and to video summaries (see Q4). Because there is no join from a manual request any more, the
revision-1 in-memory runner is dropped. The summary generator already dedupes summary runs per
bookmark, and the conditional write handles any overlap.

**`POST /:id/translation` is removed** (see Q3), along with `api.translateSummary` and its tests.
`translator.ts` stays as the engine.

**UI (`BookmarkPage`).**
- Removed: **Translate to Japanese**, `Translating…`, the "Couldn't translate the summary." error,
  `handleTranslate`, and the `source`/labels adoption logic that only served the manual call.
- Shown: one toggle button, only when `bookmark.summaryTranslation` exists. It reads
  **Show Japanese** / **Show English**, starts on English, and is placed where the old button was.
- After **Regenerate** the page drops its local `summaryTranslation`, because the new summary has
  none yet.
- Pending state: nothing extra is shown. The toggle appears once the translation is stored. So the
  page notices it, the existing bounded poll (same interval and attempt cap) keeps running while the
  bookmark has an English summary **that this page just watched being generated** (the summary
  arrived by poll or by Regenerate) and no translation yet. A bookmark that loaded with an English
  summary and no translation (older bookmarks, failed runs) does not poll.

**Failure and size.** One retry, then the failure is logged and nothing is stored, so there is no
toggle. The only way to try again is **Regenerate** (see Q2). The input is the summary, so huge
articles don't matter.

**Docs.** The README "Translating a summary" section is rewritten. The endpoint documentation is
removed.

## Implications of revision 2 and recommendations

1. **Existing English bookmarks without a translation** no longer have any way to get Japanese
   except **Regenerate**, which also replaces their summary and labels. *Recommend:* accept this,
   and document "Regenerate to get a translation". If the user wants all of them translated, that
   is a separate one-off backfill job they run explicitly: it writes production data and costs about
   $0.01–0.02 per bookmark.
2. **A failed automatic translation has no manual retry.** *Recommend:* one automatic retry inside
   `translateSummary` (cheap, covers transient errors), then Regenerate as the fallback. No error
   is shown in the UI. The page simply has no toggle, the same as for an older bookmark.
3. **`POST /translation`.** No caller remains. Keeping it would leave an unused paid endpoint, and a
   second way to create translations, which the user removed. *Recommend:* delete it, its frontend
   API function and its tests.
4. **YouTube summaries** used to keep the manual button. With the button gone they would lose
   Japanese entirely. *Recommend:* translate English video summaries automatically too
   (`generateVideoSummary` and `summarizeTranscript`), with the same gate and the same storage.
   This adds about one translation call per English video summarized. The alternative is that videos
   get no Japanese at all.
5. **Muse/MCP.** `save_link` and `summarize_bookmark` already go through the summary generator, so
   they trigger the translation too. MCP output is unchanged and the translation is not exposed.
   *Recommend:* leave MCP as is. Exposing Japanese in `open_bookmark` would be a separate request.
6. **Japanese articles** never had a button and still get nothing. **Article chat** is unaffected.

## Cost and latency

- **Latency:** unchanged for saving, summarizing, labels and Muse.
- **Cost:** one `gemini-3.8-flash` call per English summary written (save or regenerate; plus
  videos if Q4 is accepted). A failed call costs up to two. The estimate is about 1–2 k input and
  2–4 k output tokens, roughly $0.01–0.02 at third-party-reported introductory rates of
  $0.75 / $3.75 per million tokens, which reportedly double on 2027-01-01. These rates have not been
  checked against Google's pricing page.
- **Saved:** no more on-demand calls from button presses.

## Left to the builder

Internal helper names, the test layout, and the exact transaction code.
