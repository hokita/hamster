# hamster slop fixes Implementation Plan

**Status:** Approved 2026-12-29: core PRs, decisions as recommended; optional not approved

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the findings of the 2026-12-29 slop audit. Core PRs change no visible behaviour. Optional PRs change copy, layout or behaviour, and each one can be approved on its own.

**Architecture:** Each task below is one PR, branched from origin/main and merged on its own. Core PRs C1–C10 come first. C1 must land before C2 and C3, so the code they add is typechecked. Optional PRs O1–O11 touch separate components and can merge in any order once approved. There are no Firestore schema or route changes, except O3 (adds a `code` field to three summary error bodies) and O9 (drops `estimateJpy` from the 402 cap body).

**Tech Stack:** React 18, Vite 6, TypeScript 5, Tailwind 4, Vitest + Testing Library, Playwright against Firebase emulators (Java 25+), Node 26.15.1, Express 4, zod 4.6.7 (backend only).

**Spec:** the audit report `hamster-slop-audit.md`, 2026-12-29, on origin/main 28774e9. The plan is rebased on origin/main c2ab32b (#94 is backend-only and does not touch any file below except `backend/package.json`). The HTML plan page "hamster slop fixes plan" carries the as-is / to-be screenshots. The to-be images come from a throwaway prototype (`prototype.diff` in the audit scratchpad, never committed).

## Global Constraints

- TDD on every change: failing test first, then code (user rule).
- No source comments, no `eslint-disable` / `@ts-*` / `as unknown as`, no new type escapes (unslop-code).
- No new frontend runtime dependency (decision D2).
- Every UI PR keeps one filled primary button per view (`e2e/tests/primary-action.spec.ts`), radius tokens `rounded-md` / `rounded-full` / `rounded-xl` (`radius.spec.ts`), and ≤ 4 font sizes per screen (`typography.spec.ts`).
- Copy: sentence case; buttons name their action; error copy says what happened and what to do.
- Each UI PR attaches before/after screenshots at 1280 px and 390 px (unslop-ui).
- Gates per PR: `npm run lint`, `npx tsc --noEmit`, `npm run knip`, `npm test` in backend and frontend; `npm test` in e2e for UI PRs; `npm run format:check`.

## Review Focus

1. **Phone player height:** at 390 px, with a two-line title and an error status line, the two-row player bar must not cover the last list row or the chat box. The spacer must be at least the bar's height. Test in O1.
2. **Unknown failure code:** a summary failure code the frontend does not know (a future backend code) shows the generic message and offers **Try again**. Test in O3.
3. **Malformed API response:** a list response with a bookmark missing `isRead` or `title`, or a non-array body, shows the existing load error with **Retry**, not a crash and not a silently empty list. Test in C2.
4. **Legacy Firestore documents:** a bookmark doc with no `isRead`, non-string labels, or an unknown `videoSummaryState.code` reads exactly as today (`isRead: false`, non-strings dropped, state dropped). Test in C3a.
5. **Unbroken long title:** a title that is one 300-character token (a pasted URL) wraps inside the list column at 390 px with no horizontal scroll. Test in O5.

---

## Decisions (answer before the PR that needs them)

| # | Question | Recommendation | Why | Trade-off | Needed by |
|---|---|---|---|---|---|
| D1 | Delete the 9 implemented plans/specs in `docs/superpowers` (5,092 lines)? | Yes. Move the rationale that still applies into a README "Design decisions" section, and delete this plan too once its PRs merge | Stale facts (Node 24, "English summary") and private links mislead; git keeps history | Old reasoning is one `git log` away instead of one click | O11 |
| D2 | Frontend response parsing: hand-written guards or zod? | Hand-written guards in `frontend/src/apiParse.ts` | 5 response shapes; no new bundle dependency | Shapes are written twice (backend types, frontend guards) | C2 |
| D3 | How e2e signs in once the `VITE_E2E` branch leaves `LoginPage` | Drive the Auth emulator's sign-in popup from Playwright | No test code in the production bundle | About 1 s slower per test; depends on the emulator widget's DOM, which Firebase can change | C5 |
| D4 | What the usage sheet keeps | Used / limit, characters left, reset time, the stop switch, a one-line footnote | Those are the facts the user acts on; Cloud Billing is the official count | Loses the in-app syntheses / failures / cache-hit counts and the ¥ estimate (alternative: put them behind a "Details" disclosure) | O9 |
| D5 | Which failures still offer **Try again** | Hide it for `video_too_long` and `video_no_content`. Keep it for `video_unavailable` (a video can be made public), `video_live`, `video_length_unknown`, `summarizer_unavailable` and generic failures | Retry only where a second attempt can succeed | `video_unavailable` still shows a retry that usually fails | O3 |
| D6 | Phone player layout | Two rows: title + Close, then the controls (Previous included) | The prototype fits at 390 px with every control | The bar is about 40 px taller and covers more content (spacer `h-40` on phones) | O1 |
| D7 | Rename **Play unread (3)** to **Play 3 summaries**? | Yes | The heading says "6 to read"; the button counts only unread bookmarks that have a summary | 7 e2e specs, 1 unit test and the README change their selectors and copy | O5 |
| D8 | Mark failed videos in the list? | No; the row shows its date, and the page explains the failure | One fact per place | The list doesn't flag failures at a glance | O5 |
| D9 | Scope of the large-file splits | This plan splits `BookmarkPage` (C9) and `routes/bookmarks.ts` (C10) only. `player/engine.ts` and `metadataFetcher.ts` get their own plans | Those two need deeper reading than an audit gives | Two oversized modules stay for now | C9, C10 |
| D10 | A stored `labels` array that holds a non-string (C3a kept today's read, which drops the whole field) | **Decided 2026-12-29 by the user:** keep the string labels and drop only the non-string elements (`["a", 2]` reads `["a"]`); a `labels` value that is not an array is still dropped | Matches `listAllLabels`, which already counted only the string elements; one bad element no longer hides good labels | `[2]` reads as an empty list rather than no field; both render no chips | follow-up to C3a |

## Size

| Group | PRs | S | M | L |
|---|---|---|---|---|
| Core | C1–C10 (11 PRs, C3 is two) | 3 | 8 | 0 |
| Optional | O1–O11 | 9 | 2 | 0 |

S = under half a day, M = about a day; both are estimates, not measured.

---

## Core PRs (no visible behaviour change)

### Task C1: Typecheck tests and scripts in CI

Closes: audit C1, C4, C10 (87 hidden type errors, 8 `as unknown as` in tests, scripts outside lint/tsc, no `format:check` in CI).

**Files:**
- Create: `backend/tsconfig.test.json`, `frontend/tsconfig.test.json`, `backend/src/testing/fixtures.ts`, `frontend/src/testing/fixtures.ts`
- Modify: `.github/workflows/ci.yml` (Frontend and Backend jobs), `backend/package.json` (`lint`: `eslint src scripts`, new `typecheck:test`), `frontend/package.json` (new `typecheck:test`), the 7 failing test files
- Test: the type check itself is the test

**Interfaces:**
- Produces: `bookmarkDoc(overrides?: Partial<BookmarkDoc>): BookmarkDoc` (backend) and `bookmark(overrides?: Partial<Bookmark>): Bookmark` (frontend), with defaults `{ id: 'abc', url: 'https://example.com/', title: 'Example', isRead: false, createdAt: '2026-01-01T00:00:00.000Z' }`. C2, C3 and later tests use them.

- [ ] **Step 1:** Add `tsconfig.test.json` to each package. It extends `tsconfig.json`, sets `"noEmit": true` and `"types": ["vitest/globals", "node"]` (frontend adds `"@testing-library/jest-dom"`), and includes `src/**/*` (backend also `scripts/**/*`) with `exclude: []`. Add the script `"typecheck:test": "tsc -p tsconfig.test.json"`.
- [ ] **Step 2:** Run `npm run typecheck:test` in each package. Expected: FAIL, 45 errors in backend, 42 in frontend.
- [ ] **Step 3:** Fix the fixtures with the builders. Replace each `as unknown as` with a typed fake: `new Response(...)` in `articleFetcher.test.ts:35,46,130`; a typed `startedAt` read in `firestore.emulator.test.ts:210`; `mockResolvedValue('')` with the assertion adjusted in `routes/bookmarks.test.ts:1202`. Leave the C2-owned casts (`BookmarksPage.test.tsx:859,868`, `BookmarkList.test.tsx:87`) to C2.
- [ ] **Step 4:** Run `npm run typecheck:test && npm test` in both packages. Expected: 0 errors; 816 + 410 tests pass.
- [ ] **Step 5:** Add the `Type check tests` step (`npm run typecheck:test`) and the `Format` step (`npm run format:check`) to both CI jobs. Run `npx eslint scripts` in backend. Expected: clean.
- [ ] **Step 6:** Commit: `Typecheck tests and scripts in CI`.

Acceptance: CI shows the new steps green; `rg -n 'as unknown as' backend/src frontend/src` lists only the 3 C2-owned lines.

### Task C2: Parse API responses at the frontend boundary

Closes: audit C2 and the C2-owned casts from C4. Decision D2.

**Files:**
- Create: `frontend/src/apiParse.ts`, `frontend/src/apiParse.test.ts`
- Modify: `frontend/src/api.ts:80-136`, `frontend/src/pages/BookmarksPage.tsx:189`, `frontend/src/components/BookmarkList.tsx:133`, `frontend/src/pages/BookmarksPage.test.tsx:859,868`, `frontend/src/components/BookmarkList.test.tsx:87`

**Interfaces:**
- Produces: `class ResponseShapeError extends Error`; `parseBookmark(value: unknown): Bookmark`, `parseBookmarks(value: unknown): Bookmark[]`, `parseUsageSummary(value: unknown): UsageSummary`, `parseAudioResult(value: unknown): AudioResult`, `parseGenerated(value: unknown): { summary: string; shortSummary?: string; labels?: string[] }`, `parseAnswer(value: unknown): { answer: string }`. Each throws `ResponseShapeError` on a wrong shape.
- `request` becomes `request<T>(path, parse: (value: unknown) => T, options?)`; `requestVoid(path, options?)` serves the 204 endpoints and replaces `undefined as T`.

- [ ] **Step 1:** Write failing tests in `apiParse.test.ts`:
  - `parseBookmarks` accepts a valid list.
  - It throws `ResponseShapeError` for `{ oops: true }`, for an item missing `isRead`, and for `labels: [1]`.
  - It keeps optional fields (`shortSummary`, `summaryTranslation`, `videoId`, `videoSummaryState`) when they are present and well-typed.
  - `parseUsageSummary` rejects `state: 'bad'`.
- [ ] **Step 2:** Run `npx vitest run src/apiParse.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the parsers with plain `typeof` / `Array.isArray` guards. No dependency.
- [ ] **Step 4:** Change `BookmarksPage.test.tsx:859,868` to `fetch` returning `{ oops: true }` and assert the load error with **Retry** appears (Review Focus 3). Change `BookmarkList.test.tsx:87` to delete the `null` case.
- [ ] **Step 5:** Wire the parsers into `api.ts`, and delete both `Array.isArray(bookmarks)` guards. Run `npm test && npm run typecheck:test`. Expected: pass; `rg -n 'as unknown as|undefined as T' frontend/src` is empty.
- [ ] **Step 6:** Commit: `Parse API responses at the frontend boundary`.

### Task C3a: Validate Firestore documents with zod

Closes: audit C3 (Firestore half).

**Files:**
- Create: `backend/src/services/firestoreSchemas.ts`, `backend/src/services/firestoreSchemas.test.ts`
- Modify: `backend/src/services/firestore.ts:68-155,189,246,280,353`, `backend/src/services/ttsUsageStore.ts:139-158`

**Interfaces:**
- Produces: `bookmarkDocSchema`, `videoSummaryStateSchema`, `audioMetaSchema`, `monthlyDocSchema`, `settingsDocSchema` (zod). `toBookmark(id: string, data: unknown): BookmarkDoc` keeps its current signature.

- [ ] **Step 1:** Write failing tests that pin today's lenient reads (Review Focus 4): a missing `isRead` reads `false`; `labels: ['a', 2]` reads `['a']`; an unknown `videoSummaryState.code` drops the state; a malformed `audio.en` drops only `en`; a `monthly` doc with `okChars: 'x'` reads as `0`. Then run `npx vitest run src/services/firestoreSchemas.test.ts`. Expected: FAIL.
- [ ] **Step 2:** Implement the schemas with `.catch()` / `.optional()` so they keep the lenient reads. Replace the casts at `firestore.ts:69,73,78,84,106,113,146` and `ttsUsageStore.ts:139,140,157,158`.
- [ ] **Step 3:** Run `npm test && npm run test:emulator` (the root script; needs Java 25). Expected: pass. `rg -n ' as (MonthlyDoc|SettingsDoc|VideoSummaryCode|string\[\])' backend/src` is empty.
- [ ] **Step 4:** Commit: `Validate Firestore documents with zod`.

### Task C3b: Validate request bodies and external responses with zod

Closes: audit C3 (request and external half).

**Files:**
- Modify: `backend/src/routes/bookmarks.ts:69,119,180,288-301`, `backend/src/routes/ttsUsage.ts:14-20`, `backend/src/services/youtubeDataApi.ts:70-73`, `backend/src/services/youtubeOembed.ts:41`, `backend/src/services/videoSummarizer.ts:154`, `frontend/src/player/engine.ts:86` (uses `parseCapDetails` added to `apiParse.ts`), and the matching tests

- [ ] **Step 1:** Write failing route tests: `POST /api/bookmarks/:id/chat` with `messages: [{ role: 'system', text: 'x' }]` → 400; `PUT /api/tts/settings` with `{ hardStop: 'yes' }` → 400; `classify` given a Data API item without `contentDetails` → `unknown`, not a throw. Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 2:** Add zod schemas next to each handler and replace the casts.
- [ ] **Step 3:** Run backend `npm test` and frontend `npm test`. Expected: pass; `rg -n 'as ChatMessage|as VideoItem|as Partial<CapDetails>' backend/src frontend/src` is empty.
- [ ] **Step 4:** Commit: `Validate request bodies and external responses with zod`.

### Task C4: Remove duplicated frontend logic

Closes: audit C6, and the minimal C7 (the IP-range code leaves the list component).

**Files:**
- Create: `frontend/src/hostname.ts` (+ test), `frontend/src/faviconSource.ts` (+ test, moved from `BookmarkList.tsx:26-125`), `frontend/src/components/LoadingStatus.tsx`
- Modify: `frontend/src/components/BookmarkHeader.tsx:7-13`, `frontend/src/components/BookmarkList.tsx:18-125`, `frontend/src/pages/BookmarksPage.tsx:87-130,253-259`, `frontend/src/pages/BookmarkPage.tsx:253-261`

**Interfaces:**
- Produces: `hostnameOf(url: string): string | null`; `originFaviconOf(url: string): string | null`; `<LoadingStatus label: string />` (renders today's spinner markup with `role="status"` and `aria-label={label}`).

- [ ] **Step 1:** Move the favicon cases from `BookmarkList.test.tsx` into `faviconSource.test.ts` against `originFaviconOf` (localhost, 10.x, `[::1]`, `[::ffff:7f00:1]`, a public host). Add `hostname.test.ts` (valid URL, invalid string). Run them. Expected: FAIL, modules missing.
- [ ] **Step 2:** Move the code. Make `BookmarksPage`'s mount effect call the one `refresh()`, with cancellation through the existing `fetchId`. Use `LoadingStatus` in both pages.
- [ ] **Step 3:** Run `npm test && npm run typecheck:test`, and the e2e suite. Expected: all pass with no screenshot difference; `BookmarkList.tsx` is under 130 lines.
- [ ] **Step 4:** Commit: `Share hostname, favicon and loading helpers`.

### Task C5: Take the e2e sign-in branch out of the production bundle

Closes: audit C8. Decision D3.

**Files:**
- Modify: `frontend/src/pages/LoginPage.tsx:12-21`, `frontend/src/pages/LoginPage.test.tsx`, `frontend/.env.e2e` (drop `VITE_E2E*`), `frontend/src/vite-env.d.ts` if it declares them, `e2e/fixtures/auth.ts`, `e2e/global-setup.ts` (the user is no longer needed for password sign-in; keep `emailVerified` via the emulator widget's account)

- [ ] **Step 1:** Change `e2e/fixtures/auth.ts` `signIn(page)`: click **Sign in with Google**, `page.waitForEvent('popup')`, choose **Add new account** in the emulator widget, fill the email from `TEST_EMAIL`, submit, then wait for **Add bookmark**. Run `npx playwright test tests/bookmarks.spec.ts --project=desktop` against current main. Expected: PASS. The popup works even with the old branch present, so this step proves the new path first.
- [ ] **Step 2:** Write a failing unit test in `LoginPage.test.tsx`: with `VITE_E2E='true'` stubbed, clicking sign-in still calls `signInWithPopup`. Run it. Expected: FAIL.
- [ ] **Step 3:** Delete the branch. Run frontend `npm test` and the full e2e suite. Expected: pass; `rg -n VITE_E2E frontend e2e` is empty.
- [ ] **Step 4:** Commit: `Sign in through the Auth emulator popup in e2e`.

### Task C6: Replace timer flushes in tests

Closes: audit C9.

**Files:** `frontend/src/pages/BookmarksPage.test.tsx:190,213,303`, `backend/src/services/videoSummarizer.test.ts:341`, `backend/src/services/tts.test.ts:110`

- [ ] **Step 1:** Replace each `await new Promise((resolve) => setTimeout(resolve, 0|1))` with `await waitFor(() => expect(...))` on the state the test reads next (frontend), or with `vi.useFakeTimers()` + `await vi.runAllTimersAsync()` (backend).
- [ ] **Step 2:** Run each changed file 20 times: `for i in $(seq 20); do npx vitest run <file> || break; done`. Expected: 20 passes, no failure.
- [ ] **Step 3:** Commit: `Wait for state instead of flushing timers in tests`.

### Task C7: Accessible names that start with the visible label; reduced motion

Closes: audit UI "Label in name" and "Reduced motion". There is no visual change.

**Files:** `frontend/src/components/DeleteConfirmation.tsx:40,44`, `frontend/src/components/ReadToggleButton.tsx:32`, `frontend/src/components/UsageSheet.tsx:145,150`, `frontend/src/components/SummarySection.tsx:54`, and the 5 test files and `e2e/tests/bookmarks.spec.ts` / `phone-list.spec.ts` that select these names

- [ ] **Step 1:** Change the tests first to expect these names:
  - `Delete ${label}` for the confirm button.
  - `Cancel deleting ${label}` (unchanged).
  - `Mark as read: ${label}` / `Mark as unread: ${label}` for the read toggle.

  Run frontend `npm test`. Expected: FAIL.
- [ ] **Step 2:** Change the `aria-label`s, and add `motion-reduce:transition-none` to the three transitions.
- [ ] **Step 3:** Run frontend `npm test` and e2e. Expected: pass.
- [ ] **Step 4:** Commit: `Start accessible names with the visible label`.

### Task C8: Correct the README

Closes: audit D1–D7.

**Files:** `README.md`, `backend/.env.example`

- [ ] **Step 1:** Re-verify each fact against main before writing:
  - The **Mark as read** position: `BookmarkPage.tsx` renders `SummaryActions` before `SummarySection`.
  - The bullet count: `services/summarizer.ts` `structureRules` asks for "eight to twelve".
  - Tables are rendered: `SummaryBody.tsx`.
  - `YOUTUBE_API_KEY` and `YOUTUBE_SUMMARIES` (`youtube.ts`, `backend.yml`).
  - Java 25+ (run `firebase emulators:start` under Java 21 and quote the error).
- [ ] **Step 2:** Make the edits:
  - Rewrite "Marking as read" (button in the action bar).
  - Fix the bullet count and mention tables.
  - Add a "YouTube videos" section (public videos only, ≤ 60 min, transcript stored, failure messages).
  - Add the two env rows, "Java 25+", and one line defining Muse.
  - Reorder "Summaries" (page summary → short summary → labels → Medium fallback → translation cost), with **Regenerate** explained once.
  - Add `HAMSTER_MCP_TOKEN=`, `AUDIO_BUCKET=` and `TTS_FREE_CHARS=` to `.env.example`.
- [ ] **Step 3:** Run `npx prettier --check README.md`. Expected: clean.
- [ ] **Step 4:** Commit: `Bring the README up to date with the code`.

### Task C9: Extract summary generation and polling from BookmarkPage

Closes: audit C5 (BookmarkPage 312 lines; `handleGenerate` 63; poll effect 55). Decision D9.

**Files:**
- Create: `frontend/src/pages/useSummaryGeneration.ts`, `frontend/src/pages/useSummaryGeneration.test.tsx`
- Modify: `frontend/src/pages/BookmarkPage.tsx:43-250`

**Interfaces:**
- Produces: `useSummaryGeneration({ id, bookmark, setBookmark, adopt, fetchCounter, notifyChanged }): { isGenerating: boolean; generateFailed: boolean; generateFailureCode: string | undefined; watchedSummary: string | null; supersededSummary: string | null; generate(): Promise<void>; reset(): void }`. The polling effect lives inside the hook.

- [ ] **Step 1:** Write hook tests with `renderHook` that copy the current page-level behaviour cases from `BookmarkPage.test.tsx`:
  - Polling stops at 45 attempts, or 300 for a running video.
  - A failed regenerate keeps the old summary and sets `supersededSummary`.
  - `video_summary_running` adopts the running state.
  - Switching id mid-request calls `notifyChanged` and drops the result.

  Run them. Expected: FAIL, the hook is missing.
- [ ] **Step 2:** Move the state and effects into the hook. `BookmarkPage` keeps rendering only.
- [ ] **Step 3:** Run frontend `npm test` (all `BookmarkPage*.test.tsx` unchanged and passing) and e2e `summary`, `youtube`, `translation`. Expected: pass. The `BookmarkPage` function is under 120 lines, and no hook function is over 40.
- [ ] **Step 4:** Commit: `Move summary generation and polling into a hook`.

**Deviations, approved 2026-12-29:**
- `useSummaryGeneration` also takes `videoState` and `videoRunning`. Polling needs them, and so does the page's summary state, so the page derives them once and passes them in.
- A second hook, `frontend/src/pages/useBookmarkLoad.ts` (+ test), owns loading, retry and the stale-running timer, and returns `videoState` / `videoRunning`. Without it `BookmarkPage` stayed at 170 lines; with it the function is 129 lines, short of the 120 target, which was not forced.

### Task C10: One module per bookmark route

Closes: audit C5 (`createBookmarksRouter` 229 lines). Decision D9.

**Files:**
- Create: `backend/src/routes/bookmarks/{list,create,read,remove,readState,audio,summary,chat}.ts` and `backend/src/routes/bookmarks/index.ts`
- Modify: `backend/src/routes/bookmarks.ts` (becomes the re-export or is removed), `backend/src/app.ts` import

- [ ] **Step 1:** Do not change the tests. `routes/bookmarks.test.ts` and `bookmarksAudio.test.ts` are the safety net: run them and record that 100 % pass.
- [ ] **Step 2:** Move each handler with its helpers (`withVideoId`, `withoutTranslation`, `estimateJpy` until O9, `parseChatBody`) into its module, and compose them in `index.ts` with the same `createBookmarksRouter(deps)` signature.
- [ ] **Step 3:** Run backend `npm test`, `npm run knip`, and e2e. Expected: pass, and no function in `routes/bookmarks/` is over 40 lines.
- [ ] **Step 4:** Commit: `Split the bookmarks router into one module per route`.

---

## Optional PRs (visible changes; approve each on its own)

### Task O1: Close and Previous in the phone player

Closes: audit Top 1. Decision D6. Screens: phone-16.

**Files:** `frontend/src/components/PlayerBar.tsx:46-143`, `frontend/src/components/PlayerBar.test.tsx`, `e2e/tests/read-aloud.spec.ts`, `e2e/playwright.config.ts` (phone `testMatch` gains `read-aloud`), `README.md` (Tests section lists the phone specs)

- [ ] **Step 1:** Write the failing e2e test (phone project; add `read-aloud` to its `testMatch` in `e2e/playwright.config.ts`). Start **Listen**, then:
  - **Close player** and **Previous** are visible.
  - Clicking **Close player** removes the `Audio player` region.
  - The bar's height ≤ the spacer's height (Review Focus 1).

  Run `npx playwright test tests/read-aloud.spec.ts --project=phone`. Expected: FAIL, Close is hidden.
- [ ] **Step 2:** Implement the layout. Below `sm` the controls row wraps: title and **Close** on the first line, then the controls with `justify-between`. Remove `max-sm:hidden` from **Previous**. On desktop **Close** stays at the end of the row. The spacer is `h-40 sm:h-28`.
- [ ] **Step 3:** Run frontend `npm test` and e2e (both projects). Expected: pass.
- [ ] **Step 4:** Commit: `Show Close and Previous in the phone player`.

### Task O2: No disabled Generate button while a video summarizes

Closes: audit Top 2. Screens: phone-20.

**Files:** `frontend/src/pages/summaryState.ts:30-35`, `frontend/src/pages/BookmarkPage.test.tsx`, `e2e/tests/youtube.spec.ts`

- [ ] **Step 1:** Write the failing test: a bookmark with `videoSummaryState: { status: 'running' }` shows "Summarizing the video — this can take a few minutes." and no button named **Generate summary**. Run it. Expected: FAIL.
- [ ] **Step 2:** Set `VIDEO_RUNNING.offersButton` to `false`. Delete the now-dead `disabled={... emptyState.running}` branch in `SummarySection.tsx` if nothing else sets `running` with `offersButton`.
- [ ] **Step 3:** Run frontend `npm test` and e2e `youtube`. Expected: pass.
- [ ] **Step 4:** Commit: `Hide Generate summary while a video is summarizing`.

### Task O3: Honest summary failure states

Closes: audit Top 3 (summary part). Decision D5. Screens: phone-19, phone-21.

**Files:**
- Modify: `backend/src/services/summaryGeneration.ts:92-120` (add `code` to the `summarizer_unavailable`, `article_unreadable` and `storage_failed` bodies), its test, `frontend/src/videoSummaryMessages.ts` (rename to `summaryFailureMessages.ts`), `frontend/src/pages/summaryState.ts:39-50`, `frontend/src/components/SummarySection.tsx:28-47`, `frontend/src/pages/BookmarkPage.test.tsx`, `e2e/tests/summary.spec.ts`, `e2e/tests/youtube.spec.ts`

**Interfaces:**
- Produces: `summaryFailureMessage(code: string | undefined): string` and `canRetry(code: string | undefined): boolean` (false only for `video_too_long` and `video_no_content`).

- [ ] **Step 1:** Write failing tests:
  - Backend: a `SummarizerUnavailableError` yields body `{ error, code: 'summarizer_unavailable' }`.
  - Frontend: `summaryFailureMessage('summarizer_unavailable')` is "Summaries aren't set up on this server: GEMINI_API_KEY is missing. Add it and redeploy, then try again."
  - `summaryFailureMessage('article_unreadable')` is "Couldn't read the linked page. It may block automated readers or need a sign-in."
  - `summaryFailureMessage('storage_failed')` is "The summary was made but couldn't be saved. Try again."
  - `canRetry('video_no_content') === false`.
  - `summaryFailureMessage('new_code')` is the generic message and `canRetry('new_code') === true` (Review Focus 2).
  - The failed empty state renders with `role="alert"`, a triangle icon and `text-red-700`.

  Run them. Expected: FAIL.
- [ ] **Step 2:** Implement. Drop `faWandMagicSparkles` from the button (no icon; the spinner shows only while generating).
- [ ] **Step 3:** Run backend + frontend `npm test`, and e2e `summary`, `youtube`, `contrast`, `primary-action`. Expected: pass.
- [ ] **Step 4:** Commit: `Show why a summary failed and offer retry only where it can work`.

### Task O4: Add-bookmark error under the field, with its cause

Closes: audit Top 3 (add part). Screens: phone-08.

**Files:** `frontend/src/pages/BookmarksPage.tsx:142-153,230-237`, `frontend/src/components/BookmarkForm.tsx`, `frontend/src/pages/BookmarksPage.test.tsx`, `e2e/tests/bookmarks.spec.ts`

- [ ] **Step 1:** Write failing tests:
  - A 400 from `createBookmark` shows "Enter a link that starts with http:// or https://." directly under the URL field.
  - A 500 or network error shows "Couldn't save the link. Check your connection, then try again."
  - The page-level banner does not appear.
  - A successful add clears the message.

  Run them. Expected: FAIL.
- [ ] **Step 2:** Implement with `ActionError` under the form, keyed on `ApiError.status`.
- [ ] **Step 3:** Run frontend `npm test` and e2e `bookmarks`. Expected: pass.
- [ ] **Step 4:** Commit: `Show the add-bookmark error under the field`.

### Task O5: List rows say only what is true

Closes: audit Top 4, Top 5 (list part), R10 empty-library filter. Decisions D7, D8. Screens: phone-06, desktop-06, desktop-07, phone-03.

**Files:** `frontend/src/components/SummaryPreview.tsx`, `frontend/src/components/BookmarkList.tsx:183-200`, `frontend/src/pages/BookmarksPage.tsx:238-251`, `frontend/src/components/BookmarkList.test.tsx`, `frontend/src/pages/BookmarksPage.readAloud.test.tsx`, `e2e/tests/{radius,icon-buttons,read-aloud,tts-usage,contrast,two-pane,primary-action}.spec.ts` (button name), `e2e/tests/phone-list.spec.ts`, `README.md` (button name)

- [ ] **Step 1:** Write failing tests:
  - A row without `shortSummary` renders no placeholder text.
  - A row whose `videoSummaryState.status` is `'running'` (fresh per `isFreshRunning`) shows "Summarizing…" in its meta line.
  - The title element has no `line-clamp` class.
  - e2e phone: a 300-character unbroken title gives `document.documentElement.scrollWidth <= 390` (Review Focus 5).
  - The play-all button is named "Play 3 summaries", with singular "Play 1 summary".
  - After load with 0 bookmarks the filter radiogroup is absent, while during loading it is present (no layout shift).

  Run them. Expected: FAIL.
- [ ] **Step 2:** Implement, using `isFreshRunning` from `pages/bookmarkSync.ts` for the running check.
- [ ] **Step 3:** Run frontend `npm test` and the full e2e suite. Expected: pass.
- [ ] **Step 4:** Commit: `Drop list placeholders, wrap titles and name the play-all count`.

### Task O6: Bookmark header meta line and one label-chip style

Closes: audit Top 5 (page part), R20 label chips. Screens: phone-17.

**Files:** create `frontend/src/components/LabelChips.tsx` (+ test); modify `frontend/src/components/BookmarkHeader.tsx:30-53`, `frontend/src/components/BookmarkList.tsx:205-216`

**Interfaces:**
- Produces: `<LabelChips labels: string[] | undefined, className?: string />` with `data-testid="bookmark-labels"` and chip class `rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600`, `gap-1`. It renders nothing for an empty or missing list.

- [ ] **Step 1:** Write failing tests:
  - `LabelChips` renders nothing for `[]`.
  - Both list and header use the same chip class.
  - e2e phone, long-domain bookmark: the external-link icon's bounding box sits on the same line as the host's last text line, and "· 5h ago" follows on that line when it fits.

  Run them. Expected: FAIL.
- [ ] **Step 2:** Implement. Host and time become one inline text run (`break-all` on the host), and the labels sit beside it as a flex item.
- [ ] **Step 3:** Run frontend `npm test` and e2e `summary` (phone + desktop). Expected: pass.
- [ ] **Step 4:** Commit: `Keep the bookmark meta line together and share one label-chip style`.

### Task O7: Visible focus ring in the More menu

Closes: audit Top 6. Screens: desktop-29.

**Files:** `frontend/src/components/MoreMenu.tsx:92`, `e2e/tests/focus.spec.ts`

- [ ] **Step 1:** Write the failing e2e test: open **More actions** with the keyboard, press ArrowDown, and assert the focused menuitem has a non-`none` outline of ≥ 2 px (extend `tabStopsWithoutFocusIndicator` or add a direct check). Run it. Expected: FAIL.
- [ ] **Step 2:** Replace `focus:bg-gray-100 focus:outline-none` with `focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-700`.
- [ ] **Step 3:** Run e2e `focus`, `contrast`. Expected: pass.
- [ ] **Step 4:** Commit: `Show a focus ring on More menu items`.

### Task O8: Two-pane polish

Closes: audit R6 (both), R10 Back link in pane. Screens: desktop-22, desktop-11.

**Files:** `frontend/src/components/BookmarkLoadError.tsx`, `frontend/src/pages/BookmarkPage.tsx:265`, `frontend/src/components/BookmarkList.tsx:155-165`, `frontend/src/pages/Inbox.test.tsx`, `e2e/tests/two-pane.spec.ts`

- [ ] **Step 1:** Write failing tests:
  - At 1280 px, a missing bookmark's error banner has the same left x as a loaded bookmark's `h1`.
  - There is no **Back to bookmarks** link in the pane.
  - The selected row's highlight box (on the `li`) contains the ▶ button's box.

  Run them. Expected: FAIL.
- [ ] **Step 2:** Implement: an `inPane` prop on `BookmarkLoadError` (pane padding, no Back link), and `has-[[aria-current=page]]:bg-amber-50` on the `li` instead of the link's active class.
- [ ] **Step 3:** Run frontend `npm test` and e2e `two-pane`, `phone-list`. Expected: pass.
- [ ] **Step 4:** Commit: `Align the pane error and highlight the whole selected row`.

### Task O9: Usage sheet and cap dialog keep the facts that matter

Closes: audit Top 8, R19. Decision D4. Screens: phone-09, desktop-25, phone-28.

**Files:**
- Modify: `frontend/src/components/UsageSheet.tsx:74-160`, `frontend/src/components/CapDialog.tsx:39-47`, `frontend/src/usage/format.ts:1,44-46` (delete `summariesLeft`, `CHARS_PER_SUMMARY`), `frontend/src/api.ts` (`CapDetails` drops `estimateJpy`), `frontend/src/player/engine.ts:86`, `backend/src/routes/bookmarks.ts:36-41,164` (delete `estimateJpy`, `JPY_PER_USD`), and the tests `UsageMeter.test.tsx`, `CapDialog.test.tsx`, `format.test.ts`, `api.test.ts`, `PlayerContext.test.tsx`, `bookmarksAudio.test.ts`, `e2e/tests/tts-usage.spec.ts`, plus `README.md` (meter section)

- [ ] **Step 1:** Write failing tests:
  - The sheet shows the heading "Read-aloud in December", "120,000 / 1,000,000 free characters", the rows "Left" and "Resets", the switch, and the footnote "Counts this app only. Cloud Billing → Reports has the official figure."
  - It has no "Syntheses", "Chirp 3 HD", "80 % warning" or "≈".
  - With `limit: 500000` every number derives from 500,000.
  - The warn message reads "New audio stops at the limit unless you allow paid audio."
  - There is no drag-handle element.
  - The cap dialog reads "…sends **138 characters**, billed at $30 per 1M characters…", with no "¥".
  - The 402 body has no `estimateJpy`.

  Run them. Expected: FAIL.
- [ ] **Step 2:** Implement. Dialog titles use `text-base font-semibold` in both dialogs.
- [ ] **Step 3:** Run backend + frontend `npm test`, `npm run knip` (both), and e2e `tts-usage`, `read-aloud`, `typography`. Expected: pass.
- [ ] **Step 4:** Commit: `Trim the usage sheet and drop the yen estimate`.

### Task O10: Sign-in page and small visual leftovers

Closes: audit Top 3 (sign-in copy), R10/15 slogan, R20 login button, R8 login shadow, R11 backdrop blur, R14 "EN summary". Screens: desktop-01, phone-02, phone-16.

**Files:** `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/LoginPage.test.tsx`, `frontend/src/components/PlayerBar.tsx:25,50`, `frontend/src/components/PlayerBar.test.tsx`

- [ ] **Step 1:** Write failing tests:
  - The sign-in page has no "Your bookmarks, all in one place".
  - The sign-in button is the shared `Button` (class contains `rounded-md font-medium`).
  - On `auth/network-request-failed` the page shows "Couldn't reach Google sign-in. Check your connection, then try again." with the alert icon.
  - On `auth/popup-blocked` it shows "Allow pop-ups for this site, then sign in again."
  - On `auth/popup-closed-by-user` it shows nothing.
  - The player status reads "· English" / "· 日本語".
  - The player region has no `backdrop-blur` class.

  Run them. Expected: FAIL.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run frontend `npm test` and e2e `app-icon`, `read-aloud`, `contrast`. Expected: pass.
- [ ] **Step 4:** Commit: `Simplify the sign-in page and the player status line`.

### Task O11: Delete implemented plans and record design decisions

Closes: audit D8. Decision D1.

**Files:** delete `docs/superpowers/plans/2026-08-09-deploy-ci.md`, `…/2026-08-11-bookmark-summary-page.md`, `…/2026-11-17-youtube-summaries.md`, `…/2026-12-28-hamster-inbox-redesign.md`, `…/2026-12-29-genai-pin.md`, and the 4 files in `docs/superpowers/specs/`; modify `README.md` (new "Design decisions" section)

- [ ] **Step 1:** List the decisions still in force, each with a source line from the deleted specs:
  - Firestore is reached only through the backend.
  - Deploys authenticate through WIF, with no static keys.
  - The SSRF-safe fetch.
  - Summaries are generated inside a request because Cloud Run throttles CPU.
  - The cost caps: TTS free tier and the MCP limits.
- [ ] **Step 2:** Write them as a table (decision · why · trade-off) in the README, and delete the files.
- [ ] **Step 3:** Run `rg -n 'docs/superpowers' README.md .github`. Expected: no dangling links.
- [ ] **Step 4:** Commit: `Replace implemented plans with a design decisions section`.

---

## Order and dependencies

```
C1 ──► C2 ──► (O9 edits api.ts after C2)
  └──► C3a, C3b
C4 ──► O5, O6 (same files; rebase)
C5, C6, C7, C8, C9, C10: independent
O1–O4, O7, O8, O10, O11: independent of each other
O3 ──► rename lands before any other change to videoSummaryMessages.ts
```

The suggested merge order is C1, C2, C3a, C3b, C4–C8, then the approved optional PRs, with C9 and C10 last. C9 and C10 are pure moves, so they rebase cheaply over everything else.

## Risks

| Risk | Where | Mitigation |
|---|---|---|
| Strict parsing rejects a real production document that today renders | C2, C3a | C3a's schemas keep today's lenient reads (Review Focus 4). Before C2 ships, run the parser against a read-only export of production `GET /api/bookmarks` |
| The emulator popup DOM changes with a firebase-tools upgrade | C5 | Select by role/text ("Add new account"). Dependabot bumps run e2e |
| The two-row phone player covers content | O1 | Spacer test (Review Focus 1) |
| Removing usage rows hides a billing surprise | O9 | The README keeps the budget-alert setup; Cloud Billing → Reports is the official count |
| The renamed play-all button breaks 7 e2e specs | O5 | Change every selector in the same PR; CI e2e gates it |

## Out of scope

- Splitting `frontend/src/player/engine.ts` (515 lines) and `backend/src/services/metadataFetcher.ts` (425 lines; `scanForHeadEnd` 182): each gets its own plan (D9).
- Moving favicon resolution server-side: C4 only moves the code.
- Dark mode, and new features.
- Backend logging through a logger instead of `console.error`.
- Any production data change or deploy.
