# Translate on Save Implementation Plan (rev. 2: no manual translate button)

> **For agentic workers:** Execute inline with superpowers:executing-plans (no subagents for this task). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Right after an English summary is stored, the server makes its Japanese translation with the existing translator and stores it. The bookmark page drops the manual Translate button and offers only a Show Japanese / Show English toggle when a stored translation exists.

**Architecture:** After `updateSummary` / `saveVideoSummary` succeeds, the summary pipeline calls `translateSummary(id, summary)` without awaiting it. That function retries once, then writes through a Firestore transaction that stores the translation only if `summary` still matches. `POST /:id/translation` and the manual UI path are removed.

**Tech Stack:** Node 26 / Express / TypeScript / Firestore (firebase-admin) / @google/genai / Vitest / React 18 / Testing Library / Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-translate-on-save-design.md` (revision 2)

## Global Constraints

- Do not modify `summarizer.ts` or `shortSummarizer.ts`, or the prompt and model in `translator.ts`.
- Field name: `summaryTranslation` (string). It is cleared by `updateSummary` and `saveVideoSummary`.
- Gate: `isTranslatorConfigured() && textLanguage(summary) === 'en'`.
- `POST /summary` response, list response, `find_bookmarks` and `open_bookmark` are unchanged (no `summaryTranslation`).
- The page opens in English. The toggle is shown only when `summaryTranslation` exists. There is no button that creates a translation.
- No code comments, no lint or type suppressions, English commits, no push until approved.

## Review Focus

- A regenerate that lands while a translation is in flight: the stale translation is not stored. Task 1 emulator test.
- A bookmark deleted while a translation is in flight: it is not recreated. Task 1 emulator test.
- The translation fails twice: summary and labels are unaffected, nothing is stored, no unhandled rejection. Task 3.
- A Japanese summary: no translate call. Task 3.
- After Regenerate, the old Japanese is never shown with the new English. Task 5.

---

### Task 1: Firestore field and conditional store

**Files:** modify `backend/src/services/firestore.ts`. Tests in `firestore.emulator.test.ts` and `firestore.test.ts`.

**Produces:** `BookmarkDoc.summaryTranslation?: string`; `storeSummaryTranslation(id: string, source: string, translation: string): Promise<boolean>`.

- [ ] **Step 1: Write the failing emulator tests:**
  - `storeSummaryTranslation stores the translation for the current summary`: returns `true` and `getBookmark` gives `summaryTranslation: 'J'`.
  - `storeSummaryTranslation does not store against a newer summary`: returns `false` and the field is absent.
  - `storeSummaryTranslation does not recreate a deleted bookmark`: returns `false` and the raw document is `undefined`.
  - `updateSummary clears summaryTranslation`; `saveVideoSummary clears summaryTranslation`.
  - Unit tests: the update payloads in `firestore.test.ts` include `summaryTranslation: 'DELETE_SENTINEL'`.
- [ ] **Step 2: Run** `npm run test:emulator` at the root and `cd backend && npm test`. Expected: the new tests FAIL. If port 8081 is held by the user's emulator, don't stop it; record that the emulator tests are left to CI.
- [ ] **Step 3: Implement.** Use `runTransaction`: get the document, and if it exists with `summary === source`, update `{ summaryTranslation }`. Add the delete sentinel to both writers. Read the field in `toBookmark` when it is a string.
- [ ] **Step 4: Run** both. Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): store a summary's Japanese translation conditionally`.

### Task 2: Backend `textLanguage`

**Files:** create `backend/src/services/textLanguage.ts` and `.test.ts`.

**Produces:** `textLanguage(text: string): 'ja' | 'en'`, the same rule as `frontend/src/textLanguage.ts`.

- [ ] **Step 1: Write the failing tests:** English paragraph → `'en'`; Japanese sentence → `'ja'`; English with one Japanese word → `'en'`; `''` → `'en'`.
- [ ] **Step 2: Run** `npx vitest run src/services/textLanguage.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** it as a copy of the frontend function.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): add summary language heuristic`.

### Task 3: `translateSummary`, wired into the summary pipeline

**Files:** create `backend/src/services/summaryTranslation.ts` and `.test.ts`; modify `summaryGeneration.ts` and `summaryGeneration.test.ts`.

**Produces:** `translateSummary(id: string, source: string): Promise<void>`. It never rejects.

- [ ] **Step 1: Write the failing `summaryTranslation` tests** (mock `./translator` and `./firestore`):
  - `stores the translation against its source`: `storeSummaryTranslation('1', 'S', 'J')`.
  - `retries the translation once after a failure`: two `translate` calls, then stored.
  - `gives up after a second failure without storing or rejecting`: resolves, store not called, error logged.
  - `logs a failed store without rejecting`.
- [ ] **Step 2: Write the failing generator tests** (mock `./summaryTranslation`):
  - `translates an English article summary after storing it`: called with `(id, summary)` after `updateSummary`.
  - `does not translate a Japanese summary`.
  - `does not translate when the translator is not configured`.
  - `does not translate when storing the summary fails`.
  - `does not wait for the translation`: `translateSummary` returns a never-settling promise and `start` still resolves.
  - `translates an English video summary after saving it` and `translates an English transcript re-summary` (the Q4 recommendation; drop these two if Q4 is declined).
- [ ] **Step 3: Run** `npx vitest run src/services/summaryTranslation.test.ts src/services/summaryGeneration.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.** Add one helper in `summaryGeneration.ts`, `startTranslation(id, summary)`, applying the gate and calling `void translateSummary(id, summary)`. Call it after each successful summary write: article, video and transcript.
- [ ] **Step 5: Run** `cd backend && npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(backend): translate English summaries after saving them`.

### Task 4: Remove `POST /translation`; keep the field out of the list and MCP

**Files:** modify `backend/src/routes/bookmarks.ts`, `bookmarks.test.ts`, `backend/src/mcp/server.ts`, `server.test.ts`.

- [ ] **Step 1: Write the failing tests.** Replace the `POST /api/bookmarks/:id/translation` describe with `POST /api/bookmarks/:id/translation is gone` (expects 404). Add `GET /api/bookmarks omits summaryTranslation`, `GET /api/bookmarks/:id includes summaryTranslation`, and in `server.test.ts` `open_bookmark omits summaryTranslation`.
- [ ] **Step 2: Run** `npx vitest run src/routes src/mcp`. Expected: FAIL.
- [ ] **Step 3: Implement.** Delete the route and its translator imports. Strip the field in the list mapping and in `open_bookmark`.
- [ ] **Step 4: Run** `cd backend && npm test && npm run lint && npx tsc --noEmit`. Expected: PASS (no unused imports).
- [ ] **Step 5: Commit** `feat(backend): drop the on-demand translation endpoint`.

### Task 5: Bookmark page: toggle only

**Files:** modify `frontend/src/api.ts` (add `summaryTranslation?: string`, remove `translateSummary`), `frontend/src/pages/BookmarkPage.tsx`, `BookmarkPage.test.tsx`, `frontend/src/api.test.ts`.

- [ ] **Step 1: Write the failing tests.** Replace the manual-translate tests with:
  - `opens in English with Show Japanese when a translation is stored`.
  - `toggles to the stored Japanese and back`: `Show Japanese` → Japanese visible and the button reads `Show English`, and the reverse.
  - `offers no translation button without a stored translation`: no button named `/Japanese|Translate/` for an English summary.
  - `regenerating hides the old translation`: after `generateSummary` resolves with a new summary, no toggle, and the old Japanese is absent.
  - `picks up a translation stored after the summary it watched being generated`: the poll returns `summaryTranslation` and the toggle appears.
  - `does not poll for a translation when it loads with a summary and no translation`: `getBookmark` is called once over the poll window.
- [ ] **Step 2: Run** `npx vitest run src/pages/BookmarkPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Remove `handleTranslate`, `isTranslating`, `failedTranslationOf` and the `translation` state. Keep `showTranslation`, reset it when the summary changes, and display `bookmark.summaryTranslation` when it is on. After Regenerate, set the bookmark without `summaryTranslation`. Add a `watchedSummary` state, set when a summary arrives by poll or Regenerate. The poll's "done" condition also requires `summaryTranslation` when `summary === watchedSummary && textLanguage(summary) === 'en'`.
- [ ] **Step 4: Run** `cd frontend && npm test && npm run lint && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): replace the translate button with a stored-translation toggle`.

### Task 6: E2E and README

- [ ] Rewrite `e2e/tests/translation.spec.ts`: a seeded `summaryTranslation` shows `Show Japanese` and toggles; an English summary without one shows no translation button; a Japanese summary shows none.
- [ ] Run `cd e2e && npm test` only if ports 8081 and 9099 are free (`lsof -i :8081`). Never stop the user's process; otherwise leave e2e to CI and say so.
- [ ] README: rewrite "Translating a summary" (automatic, stored, cleared and redone on regenerate, toggle only, Regenerate to get one for older bookmarks). Remove the endpoint paragraph. Update the `GEMINI_API_KEY` row if it needs it.
- [ ] Commit `docs: describe translations made on save`.

### Task 7: Full verification and PR (after approval to push)

- [ ] Backend and frontend: `npm run lint && npm run format:check && npm test`, plus a typecheck (`npx tsc --noEmit` / `npm run build`). Root: `npm run test:emulator` (or note that port 8081 is held).
- [ ] Self-review the whole branch (no subagents) against this plan's Review Focus.
- [ ] `git push -u origin feat/translate-on-save`, then `gh pr create --base main` (English; body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`). Never merge or comment.
