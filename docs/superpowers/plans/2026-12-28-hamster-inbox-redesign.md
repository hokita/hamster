# hamster "Inbox with reading pane" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On desktop, the bookmark list and the selected summary sit side by side. On phones, each row carries one action and titles wrap. Every feature is kept, and audio stays one tap away on each row.

**Architecture:** Five PRs, merged in order, each revertable on its own. There are no API, Firestore or route changes. `/` and `/bookmarks/:id` stay. Step 4 renders `BookmarkPage` inside `BookmarksPage` from 1024px wide.

**Tech Stack:** React 18, react-router-dom 7, Tailwind 4, Font Awesome solid icons, Vitest + Testing Library, Playwright against the Firebase emulators.

**Spec:** the approved design page "hamster redesign: Inbox with reading pane" (approved 2026-12-28; local copy `redesign-hamster/index.html`). The page's plan was written against `22455c0`. This plan is rescoped against origin/main `a3a7d43` (decision by t16, 2026-12-28). See "Deviations from the page".

## Deviations from the page

PRs #80–#84 merged after the page's as-is capture and covered part of steps 1–2.

| Page says | This plan | Why |
|---|---|---|
| Step 1: one Button (primary, secondary, icon) | Add an `icon` variant to the existing `components/Button.tsx` (#84 already has primary, secondary, danger) | #84 already replaced the copied text-button class strings |
| Step 1: one radius, 8px | Keep #82's radii: `rounded-md` (6px) controls, `rounded-xl` (12px) dialogs and sheets, `rounded-full` pills | #82 chose two radii on purpose. 6px on a 400px sheet looked hard-edged. `e2e/tests/radius.spec.ts` pins them |
| Step 1: outline chips | No change | `components/ChipButton.tsx` (#84) already draws the pressed outline |
| Step 2: wrapping titles | No change | `line-clamp-2` since #81 (`BookmarkList.tsx:190`) |
| Step 2: heading "3 unread of 5 saved" | Keep #83's heading ("3 bookmarks" / "2 to read" / "1 read", `listHeading.ts`) | #83 chose "to read" so the heading does not repeat the filter label |
| Step 2: one play action per row | Also on desktop: #81 left four row icons from 640px (`BookmarkList.tsx:248,253`) | The page's rule is one action per row at every width |
| Step 3 phone mock: More in the top bar, Mark as read under the summary | One action bar on every width; on phones Mark as read and More wrap to a second row, left-aligned | One layout to test and maintain. Moving More to the top bar belongs with step 4's layout work |
| Step 3: no "Summary" heading in the mock | Kept as a visually hidden `h2` | Screen-reader heading navigation still lands on the summary |
| Step 3 mock: selected language segment filled dark | Outlined segment, the same `SegmentedControl` as step 2's filter | A filled segment would be a second filled control next to Listen; one component for both switches |
| Step 4 mock: a full-width top bar holding the URL field, the meter and the account menu | Not built; the add field, meter and Sign out stay in the list column, which uses container queries to take the phone layout at 400px | Not in the step list. A top bar is a separate layout change best judged on its own |
| Step 4 mock: selected row in light gray | Selected row in `amber-50` | Gray-500 row text on `gray-100` measured 4.39:1, below the 4.5:1 floor (`contrast.spec.ts`) |
| Step 4: one primary per view with Add bookmark in the list | Add bookmark is filled only while no bookmark is open; with one open, Listen (or Generate summary) is the view's filled button | Both columns share one view from 1024px (`primary-action.spec.ts`) |
| Step 4: "Back to list" | Kept the existing name "Back to bookmarks", shown only below 1024px | Same accessible name the specs and users already know |
| Step 5 mock: phone bar with back, play, forward and speed only | Kept Previous and Close (desktop) and Next (every width) | Every feature is kept; the phone already hid Previous and Close before this plan |
| Step 5: round Play/Pause exception in `radius.ts` | Kept | The button stays round (outlined), as in the mock, so it is not a 6px control |
| Step 5: unit test for the title wrap | e2e test at 390px (`read-aloud.spec.ts`) | jsdom does not lay out text, so only a browser can count lines |

## Global Constraints

- No API, Firestore, MCP or route changes. `/bookmarks/:id` keeps working in every step.
- Amber is the only accent. One filled button per view (`e2e/tests/primary-action.spec.ts`).
- Radii as above (`e2e/tests/radius.spec.ts`). At most 4 font sizes per screen (`e2e/tests/typography.spec.ts`). Text contrast ≥ 4.5:1 (`e2e/tests/contrast.spec.ts`).
- Read-aloud quota rules and the free-limit dialog (`CapDialog`) are unchanged.
- No code comments, no lint suppression, no type escapes. TDD: every behavior change starts with a failing unit or e2e test.
- Don't edit `frontend/src/speechText.ts`; open PR #87 owns it.
- Every PR: as-is and to-be screenshots at 1280×800 and 390×844 of each changed screen, taken with Playwright against the emulator build and fake data. Before pushing, run lint, `tsc`, unit, backend emulator tests, e2e, knip and build.

## Review Focus

1. **Keyboard and screen-reader names survive the row changes** (step 2). Row actions removed from the list must still be reachable on the bookmark page with the same accessible names.
2. **Touch targets.** Icon buttons are at least 40×40px at 390px, so rows and the player bar stay tappable (step 1, `e2e/tests/icon-buttons.spec.ts`).
3. **Selection change in the two-pane layout** (step 4). Selecting another row keeps the list's scroll position, moves focus to the pane heading and leaves the audio player playing.
4. **Resizing across 1024px** (step 4). A `/bookmarks/:id` URL renders the full page below 1024px and the pane at or above it, with no data refetch loop.
5. **Usage states without the banner** (step 2). The `ok`, `warn` and `over` states each stay visible in the top-bar meter, in text as well as color, at 390px.

---

## Step 1 (PR 1): icon variant on Button

Every icon-only `<button>` uses `<Button variant="icon">`. The variant is one 40×40px minimum target, 6px radius, gray-600 icon, gray-100 hover.

**Files:**
- Modify: `frontend/src/components/Button.tsx`
- Modify: `frontend/src/components/PlayerBar.tsx` (back, forward, previous, next, close; drop `ICON_BUTTON` at `:33`)
- Modify: `frontend/src/components/BookmarkList.tsx:225-234` (row Listen)
- Modify: `frontend/src/components/ReadToggleButton.tsx:44-57` (icon variant)
- Modify: `frontend/src/components/DeleteBookmarkButton.tsx:44-53` (icon variant)
- Modify: `frontend/src/components/UsageSheet.tsx:69-76` (Close usage)
- Create: `e2e/tests/icon-buttons.spec.ts`, `e2e/fixtures/iconButtons.ts`

**Not converted:** the round Play/Pause (step 5 restyles it), `UsageChip` (step 2 replaces it), the hard-stop switch, the Sign out text button, the Google sign-in button, and the row's "Open … in a new tab" link. The link is an `<a>`, and step 2 removes it from rows.

**Interfaces:**
- Produces: `Button` props become a union. `{ variant?: 'primary' | 'secondary' | 'danger'; size?: 'sm' | 'md' | 'lg' }` or `{ variant: 'icon'; 'aria-label': string }`. The icon variant takes no `size`. `className` stays layout-only (`hidden sm:flex`).

- [ ] **Step 1: Write the failing e2e test** `e2e/tests/icon-buttons.spec.ts`. Fixture `iconButtonsBelow(page, 40)` returns `{ name, width, height }` for each visible `button[aria-label]` whose text has no letters and is not `aria-pressed`, a switch, or the usage chip (`Read-aloud usage …`). Tests:
  - `list rows and the player give every icon button a 40px target` at 1280×800: seed two summarized bookmarks, Play unread, expect `[]`.
  - `the same on a phone` at 390×844: expect `[]`.
  - `the usage sheet close button is a 40px target`: seed usage 850,000, open the sheet, expect `[]`.
- [ ] **Step 2: Run it and watch it fail.** `cd e2e && npx playwright test tests/icon-buttons.spec.ts`. Expected: row Listen, Mark … as read and Delete at 32×32, player buttons 36px wide, Close usage 24×24.
- [ ] **Step 3: Add the `icon` variant to `Button`.** Icon size class: `h-10 min-w-10 gap-1 px-2 text-sm`; colors: `text-gray-600 hover:bg-gray-100 hover:text-gray-900`. Convert the seven call sites above. The read icon keeps `text-amber-700` on the icon, not the button.
- [ ] **Step 4: Run the spec, then unit, lint, tsc and the full e2e suite.** Expected: all pass. `radius`, `contrast`, `typography` and `focus` stay green.
- [ ] **Step 5: Screenshots** of the list, list with player, and usage sheet, as-is and to-be, desktop and phone. Commit test and code.

## Step 2 (PR 2): list rows and header

**Files:** `components/BookmarkList.tsx`, `pages/BookmarksPage.tsx`, `components/UsageChip.tsx` → meter, `components/UsageBanner.tsx` (delete with its test), a new `components/SegmentedControl.tsx`, and the e2e specs `phone-list`, `bookmarks`, `tts-usage`, `read-aloud`.

- [ ] **Rows: one action at every width.** Failing unit test in `BookmarkList.test.tsx`: `a row offers only Listen; read, open and delete live on the bookmark page`. Remove `ReadToggleButton`, the open link and `DeleteBookmarkButton` from rows. Remove the `icon` variants of `ReadToggleButton` and `DeleteBookmarkButton` once nothing uses them (knip). Move the e2e delete and mark-read flows in `bookmarks.spec.ts:52-148` to the bookmark page. `phone-list.spec.ts:34-43` expects only Listen.
- [ ] **Segmented filter.** Failing unit test: `the filter is one radio group with All, Unread and Read` (`role="radiogroup"`, `aria-checked`, arrow keys move the choice). `SegmentedControl<T extends string>({ label, options: { value: T; label: string }[], value: T, onChange(value: T) })` replaces the `ChipButton` group at `BookmarksPage.tsx:278-283`. The selected segment is white with a gray-900 outline on a gray-100 track, not the mock's dark fill: a dark fill would be a second filled button on the list (`primary-action.spec.ts`).
- [ ] **Meter replaces banner.** Failing unit test: `the top bar shows "Read-aloud 85% used" and opens the usage sheet`, plus `no usage banner above the add field`. The meter is a button with a bar and the text "Read-aloud 85% used" (only the bar and "85%" show on a phone, and the full text stays the accessible name). Colors: `ok` gray text with an amber bar, `warn` amber, `over` red. At the limit it reads "Read-aloud 100% used": the number says it in text, and "limit reached" doesn't fit next to the heading on a phone. It opens `UsageSheet`. Delete `UsageBanner`. `tts-usage.spec.ts:22` reads the meter text instead of `role=status`. `CapDialog` is unchanged.
- [ ] **Sign out** uses `Button` (secondary, sm) so the top bar has one button style.
- [ ] Screenshots of the list, desktop and phone, with the 850k-character seed and with usage `over`. Run all checks.

## Step 3 (PR 3): summary view

**Files:** `pages/BookmarkPage.tsx` (674 lines; split the action bar and summary section out first), `components/ListenControls.tsx`, a new `components/MoreMenu.tsx`, and the e2e specs `summary`, `translation`, `chat`.

**Decided (t16, 2026-12-28): merge** the summary-language toggle and the audio-language chips into one switch, as the page proposes. Trade-off: reading and listening can no longer differ in language, and switching during playback leaves the current audio playing.

- [x] **Refactor first, no behavior change:** `SummaryBody` and `summaryState` came out first; `SummaryActions`, `SummarySection`, `BookmarkHeader`, `bookmarkSync` and `useBookmarkDelete` followed. `BookmarkPage.tsx` is 394 lines.
- [x] **Action bar.** Failing test: `the summary view has Listen as its only filled button, then the language switch, Mark as read and More`. Listen becomes the one primary button. `ReadToggleButton variant="labeled"` stays.
- [x] **More menu.** Failing tests: `More opens a menu with Regenerate and Delete`; `Escape closes it and returns focus to More`; `Delete still asks to confirm`. `MoreMenu({ items: { label: string; onSelect(): void; disabled?: boolean }[] })`, using `role="menu"` and arrow-key navigation.
- [x] **Open the original article.** The hostname link stays visible in the header. It is the only open-in-new-tab path after step 2.
- [x] **Ask inline with a visible label.** Failing test: `the question field has a visible label`, in `ArticleChat.test.tsx`.
- [x] Screenshots of the summary view, desktop and phone, with and without a summary. Run all checks.

## Step 4 (PR 4): desktop two-pane

**Files:** `App.tsx` (routes), `pages/BookmarksPage.tsx`, `pages/BookmarkPage.tsx`, a new `useMediaQuery` hook (`frontend/src/useMediaQuery.ts`), and the e2e specs `bookmarks` and `summary` at both widths.

- [x] **Routing.** Failing unit tests: `at 1024px and wider /bookmarks/:id shows the list and the summary`; `below 1024px /bookmarks/:id shows only the summary`. From 1024px, `/bookmarks/:id` renders `BookmarksPage` with `BookmarkPage` in a pane: a 400px list column and a flexible pane. With no selection, the pane shows nothing selected plus the add field's hint, not an empty frame.
- [x] **Selection.** Failing tests: `selecting a row keeps the list scroll position`; `focus moves to the pane's heading`; `the playing audio keeps playing`; `the selected row has aria-current="page"`.
- [x] **Back link.** "Back to list" shows only below 1024px.
- [x] e2e: the bookmarks and summary specs run at 1280 and 390. Screenshots at both widths. Run all checks.

## Step 5 (PR 5): player bar

**Files:** `components/PlayerBar.tsx`, `components/PlayerBar.test.tsx`, `e2e/tests/read-aloud.spec.ts`.

- [x] Failing tests: `the now-playing title wraps to two lines`; `play/pause is outlined, so the screen keeps one filled button` (`primary-action.spec.ts` with the player open on the bookmark page); `speed is reachable on a phone`.
- [x] Same layout on desktop and phone. Remove the radius exception for the round Play/Pause from `e2e/fixtures/radius.ts` if it becomes a 6px button.
- [x] Player screenshots after Play unread, desktop and phone. Run all checks.

## Rollback

Each step is one PR with no data or API change: revert it. `/bookmarks/:id` keeps working throughout.
