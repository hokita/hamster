# Translate on Save Implementation Plan

> **For agentic workers:** Execute inline with superpowers:executing-plans (no subagents for this task). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After an English article's summary is stored, the server makes its Japanese translation with the existing translator and stores it. The bookmark page opens in English, and its toggle shows the Japanese instantly.

**Architecture:** `generateArticleSummary` starts a translation run once `updateSummary` succeeds, without waiting for it. A shared in-memory runner deduplicates runs per bookmark and summary, then stores the result with a conditional Firestore write (only if `summary` still matches). `POST /:id/translation` serves the stored copy, or joins the run in flight, or starts a run.

**Tech Stack:** Node 26 / Express / TypeScript / Firestore (firebase-admin) / @google/genai / Vitest / React 18 / Testing Library / Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-translate-on-save-design.md`

## Global Constraints

- Do not modify `backend/src/services/summarizer.ts` or `backend/src/services/shortSummarizer.ts`, or the prompt or model in `translator.ts`.
- New Firestore field name: `summaryTranslation` (string). It is cleared by `updateSummary` and `saveVideoSummary`.
- Auto-translate only article summaries where `textLanguage(summary) === 'en'` and `isTranslatorConfigured()`.
- The summary, short summary, labels, `POST /summary` response and MCP output are unchanged. `GET /api/bookmarks` (list), `find_bookmarks` and `open_bookmark` do not include `summaryTranslation`.
- The page opens in English: `showTranslation` starts `false`.
- No code comments. No lint or type suppressions. Commits in English.

## Review Focus

- A regenerate that lands while a translation is in flight: the old translation must not be stored against the new summary. Task 1 has an emulator test, and Task 3 has a runner test.
- The bookmark is deleted while a translation is in flight: the conditional write must not recreate the document. Task 1 has an emulator test.
- The user presses Translate while the automatic run is in flight: Gemini must be called once. Task 4 has a route test.
- The translation fails or times out: the summary and labels still return, nothing is stored, and the button still works. Tasks 3 and 4.
- A Japanese summary (a Japanese article): no translate call. Task 3.

---

### Task 1: Firestore field and conditional store

**Files:**
- Modify: `backend/src/services/firestore.ts`
- Test: `backend/src/services/firestore.emulator.test.ts`, `backend/src/services/firestore.test.ts`

**Interfaces:**
- Produces: `BookmarkDoc.summaryTranslation?: string`;
  `storeSummaryTranslation(id: string, source: string, translation: string): Promise<boolean>`.
  It returns `true` when stored, and `false` when the document is gone or its summary is no longer `source`.

- [ ] **Step 1: Write the failing emulator tests** in `firestore.emulator.test.ts`:
  - `storeSummaryTranslation stores the translation for the current summary`: seed a bookmark with `summary: 'S'`, call it with `('S', 'J')`, and expect `true` and `getBookmark(id).summaryTranslation === 'J'`.
  - `storeSummaryTranslation does not store against a newer summary`: seed `summary: 'new'`, call it with `('old', 'J')`, and expect `false` and no `summaryTranslation`.
  - `storeSummaryTranslation does not recreate a deleted bookmark`: delete it, call the function, and expect `false` and that `getBookmark` returns `null`.
  - `updateSummary clears summaryTranslation`, and the same for `saveVideoSummary`.
- [ ] **Step 2: Run** `npm ci && npm run test:emulator` from the repo root. It needs Java. If port 8081 is held by the user's emulator, do not stop it: record that the emulator tests are left to CI. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Use `db.runTransaction`: `tx.get(ref)`, and if the document exists with `summary === source`, run `tx.update(ref, { summaryTranslation })`. Add `summaryTranslation: FieldValue.delete()` to both summary writers. Read the field in `toBookmark` when it is a string. Update the unit expectations in `firestore.test.ts` that assert the exact update payloads.
- [ ] **Step 4: Run** the emulator tests and `cd backend && npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): store a summary's Japanese translation conditionally`.

### Task 2: Backend `textLanguage`

**Files:**
- Create: `backend/src/services/textLanguage.ts`, `backend/src/services/textLanguage.test.ts`

**Interfaces:**
- Produces: `textLanguage(text: string): 'ja' | 'en'`, with the same rule as `frontend/src/textLanguage.ts` (Japanese script share ≥ 0.2 → `'ja'`, empty → `'en'`).

- [ ] **Step 1: Write the failing tests:** an English paragraph → `'en'`; `'この記事は…'` → `'ja'`; English with one Japanese word → `'en'`; `''` → `'en'`.
- [ ] **Step 2: Run** `cd backend && npx vitest run src/services/textLanguage.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** it by copying the frontend function.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): add summary language heuristic`.

### Task 3: Translation runner, wired into article summaries

**Files:**
- Create: `backend/src/services/summaryTranslation.ts`, `backend/src/services/summaryTranslation.test.ts`
- Modify: `backend/src/services/summaryGeneration.ts`, `backend/src/services/summaryGeneration.test.ts`, `backend/src/app.ts`

**Interfaces:**
- Consumes: `translate`, `isTranslatorConfigured` (translator.ts), `storeSummaryTranslation` (Task 1), `textLanguage` (Task 2).
- Produces:
  ```ts
  export interface TranslationRunner {
    start(id: string, source: string): Promise<string>
    join(id: string, source: string): Promise<string> | undefined
  }
  export function createTranslationRunner(): TranslationRunner
  export function createSummaryGenerator(deps?: { translations?: TranslationRunner }): SummaryGenerator
  ```
  `start` returns the translation, and rejects if `translate` rejects. A failed store is logged and the translation is still returned. Calls with the same `id` and `source` share one promise until it settles. The map is keyed by `id` and keeps the entry only while it has the same `source`.

- [ ] **Step 1: Write the failing runner tests** (mock `./translator` and `./firestore`):
  - `start translates the source and stores it against that source`: expect `storeSummaryTranslation('1', 'S', 'J')`, and the promise resolves to `'J'`.
  - `two starts for the same id and source share one translate call`.
  - `join returns the run in flight for the same source and undefined for a different source or after it settles`.
  - `a translate failure rejects and stores nothing`.
  - `a store failure is logged and the translation is still returned`.
- [ ] **Step 2: Write the failing generator tests** in `summaryGeneration.test.ts`, passing a fake runner `{ start: vi.fn().mockResolvedValue('J'), join: vi.fn() }`:
  - `starts a translation of an English article summary after storing it`: expect `start('1', summary)` to be called after `updateSummary`.
  - `does not translate a Japanese summary`.
  - `does not translate when the translator is not configured`.
  - `does not translate when storing the summary fails`.
  - `returns summary and labels without waiting for the translation`: the runner's `start` returns a never-settling promise, and `start(bookmark)` still resolves.
  - `a rejected translation does not fail the generation`: the runner's start rejects; expect resolution and no unhandled rejection.
  - `does not translate video summaries`: the transcript path.
- [ ] **Step 3: Run** `cd backend && npx vitest run src/services/summaryTranslation.test.ts src/services/summaryGeneration.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.** In `generateArticleSummary(bookmark, translations)`, after a successful `updateSummary`: `if (isTranslatorConfigured() && textLanguage(summary) === 'en') translations.start(bookmark.id, summary).catch((error) => console.error(...))`. Do not await it. The default `translations` is `createTranslationRunner()`. In `app.ts`, create one runner, pass it to `createSummaryGenerator({ translations })` and to `createBookmarksRouter({ summaries, translations })`.
- [ ] **Step 5: Run** `cd backend && npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(backend): translate English article summaries after saving them`.

### Task 4: Translation endpoint reuses the stored copy or the run in flight; list hides the field

**Files:**
- Modify: `backend/src/routes/bookmarks.ts`, `backend/src/routes/bookmarks.test.ts`, `backend/src/services/bookmarkSearch.ts` (only if `toListItem` spreads the document), `backend/src/mcp/server.ts` (`open_bookmark`), `backend/src/mcp/server.test.ts`

**Interfaces:**
- Consumes: `TranslationRunner` (Task 3); `createBookmarksRouter({ summaries?, translations? })`.

- [ ] **Step 1: Write the failing route tests.** Replace `does not store the translation` with:
  - `returns the stored translation without calling Gemini`: the bookmark has `summaryTranslation: 'J'`; expect `{ translation: 'J', source: summary }` and that `translate` is not called.
  - `joins the translation in flight instead of starting another`: the runner's `join` returns a promise; expect the response to use its value and `start` not to be called.
  - `starts a run when nothing is stored or in flight`: expect `start('1', summary)`.
  - The existing 404, 409, 503 and 502 tests still pass through the runner (a rejected `start` gives 502).
  - `GET /api/bookmarks omits summaryTranslation`; `GET /api/bookmarks/:id includes it`.
  - In `server.test.ts`: `open_bookmark omits summaryTranslation`.
- [ ] **Step 2: Run** `cd backend && npx vitest run src/routes src/mcp`. Expected: FAIL.
- [ ] **Step 3: Implement.** The order is: stored → `join` → `start`. Keep the 503 check before `join` and `start`. Strip the field in the list mapping and in `open_bookmark`.
- [ ] **Step 4: Run** `cd backend && npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): serve stored or in-flight translations`.

### Task 5: Bookmark page uses the stored translation

**Files:**
- Modify: `frontend/src/api.ts`, `frontend/src/pages/BookmarkPage.tsx`, `frontend/src/pages/BookmarkPage.test.tsx`

**Interfaces:**
- Consumes: `Bookmark.summaryTranslation?: string` from `GET /api/bookmarks/:id`.

- [ ] **Step 1: Write the failing tests:**
  - `opens in English with Show Japanese when a translation is stored`: the English summary is visible, and the button is named `Show Japanese`.
  - `shows the stored translation without calling translateSummary`: click it; the Japanese is visible, `api.translateSummary` is not called, and the button now reads `Show English`.
  - `ignores a stored translation when the summary is Japanese`: no button.
  - `regenerating drops the stored translation`: after `generateSummary` resolves with a new summary, the button reads `Translate to Japanese`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/pages/BookmarkPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** When the bookmark loads, or a poll adopts a bookmark, with `summaryTranslation`, set `translation` to `{ source: summary, text: summaryTranslation }` unless a translation for that source is already held. Leave `showTranslation` as it is. The existing `source === bookmark.summary` pairing already hides it after a regenerate.
- [ ] **Step 4: Run** `cd frontend && npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): show a stored Japanese translation without a new request`.

### Task 6: E2E and docs

**Files:**
- Modify: `e2e/tests/translation.spec.ts`, `README.md`

- [ ] **Step 1: Add the e2e test** `offers the stored translation instantly`: seed `summaryTranslation` together with an English summary. The page shows English and `Show Japanese`; a click shows the Japanese. Gemini is unset in e2e, so this proves that no call is needed.
- [ ] **Step 2: Run** `cd e2e && npm test` only if ports 8081 and 9099 are free (check with `lsof -i :8081`). Never stop the user's emulator process; if it is held, leave e2e to CI and say so.
- [ ] **Step 3: Update the README.** In "Translating a summary", replace "Nothing is stored…" with: the translation is stored, made automatically for English article summaries right after summarizing, cleared and redone on regenerate, and pressing the button reuses it. Update the endpoint description: stored → in-flight → new. Mention the extra Gemini call per English article in "Summaries".
- [ ] **Step 4: Commit** `docs: describe translations made on save`.

### Task 7: Full verification and PR

- [ ] For backend and frontend, each: `npm run lint && npm run format:check && npx tsc --noEmit` (frontend: `npm run build`) `&& npm test`. Expected: all clean.
- [ ] From the repo root: `npm run test:emulator` (or record port 8081 held → CI).
- [ ] `git push -u origin feat/translate-on-save`, then `gh pr create --base main` with an English title and body, and the body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Do not merge and do not comment.
