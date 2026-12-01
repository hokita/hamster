# firebase-admin 14 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `backend`'s `firebase-admin` from `^12.0.0` (locked 12.7.0) to `^14.5.1`, so that uuid GHSA-w5hq-g745-h8pq leaves hamster's production dependencies, without changing any backend behaviour.

**Architecture:** The existing backend unit tests mock `firebase-admin` entirely (`vi.mock('firebase-admin/firestore')`, `vi.mock('firebase-admin/auth')`), so they cannot see an SDK change. Before the bump, add a small characterization suite (`*.emulator.test.ts`) that runs the real `firebase-admin` against the Firestore and Auth emulators. It pins what every call site does today on 12.7.0. Then bump the dependency and require the same suite, the unit tests, e2e, lint, typecheck, build, audits and the image build to stay green.

**Tech Stack:** Node 26.13.1 (Volta, CI, `node:26.13.1-alpine` image), TypeScript 5 (`module: commonjs`, node10 resolution), vitest 4, supertest, firebase-tools 15.37.0 (root and e2e devDependency), Java 21 for the emulators, Cloud Run.

**Spec:** the task brief of 2026-12-01 and `/tmp/audit-survey/REPORT.md` (hamster section and §D). The user chose the firebase-admin 14 upgrade over a uuid override.

## Global Constraints

- Target: `"firebase-admin": "^14.5.1"` in `backend/package.json` (latest on npm, 2026-12-01).
- Only `backend/package.json` and `backend/package-lock.json` change for the bump itself. No overrides.
- Emulator project ID: `demo-hamster-it` (a `demo-` ID never reaches a real project). Add no real project IDs, emails or secrets anywhere.
- Write no code comments. Never disable a lint or type rule.
- No global installs and no Mac changes. `npm ci` inside the worktree is fine. Do not run `npx playwright install` locally (it writes to `~/Library/Caches`); e2e runs in CI unless the user says otherwise.
- No GCP/Firebase config changes. Never merge, never post GitHub comments. English commits.
- Don't kill processes. If an emulator is left running on 8081/9099, report its pid.

## Findings (verified 2026-12-01 on `24bcc70` = origin/main)

The branch was 5 commits behind origin/main (Node 26 move #48, backend deps #47), so it was fast-forwarded to `24bcc70` before writing this plan.

**Call sites.** Only three modules use firebase-admin. There is no Storage, Messaging, Database, Remote Config, Instance ID or legacy `admin.*` namespace use. There are no Cloud Functions and no `firebase-functions`.

| File | API | Notes |
|---|---|---|
| `backend/src/config/firebase.ts:1-5` | `initializeApp({ projectId })` from `firebase-admin/app` | ADC credentials on Cloud Run |
| `backend/src/middleware/auth.ts:24` | `getAuth().verifyIdToken(token)`, reads `email`, `email_verified` | |
| `backend/src/services/firestore.ts` | `getFirestore`, `collection().add/doc/get/update/orderBy/select`, `batch()` set/update/delete/commit, `runTransaction` get/set, `Timestamp.now/fromMillis/toDate/toMillis`, `FieldValue.delete()` | `setReadState` and `setVideoSummaryState` depend on a missing-doc `update` throwing `error.code === 5` (`NOT_FOUND`) |

**Breaking changes and what they mean here** (official release notes: firebase.google.com/support/release-notes/admin/node, GitHub releases v13.0.0 and v14.0.0, and the `handwritten/firestore/CHANGELOG.md` in googleapis/google-cloud-node):

| Version | Change | Impact on hamster |
|---|---|---|
| 13.0.0 | Dropped Node 14/16 | none (Node 26) |
| 13.0.0 | Credentials migrated to google-auth-library; quota project set only for ADC human accounts | Cloud Run uses ADC from the metadata server. It is expected to work, but **only production can prove it** (see Risks) |
| 13.0.0 | Removed legacy FCM send APIs; Remote Config hashing change; database-compat v2 | not used |
| 13.5.0 | `initializeApp()` idempotent; throws on same-name re-init with a different config | called once in `index.ts`; no change |
| 13.10.0 | uuid removed, node-forge replaced by built-in crypto | this is the fix |
| 14.0.0 | Dropped Node 18/20 (needs ≥22) | none |
| 14.0.0 | Legacy namespace (`import admin from 'firebase-admin'`) removed | not used; only `firebase-admin/app`, `/auth`, `/firestore` |
| 14.0.0 | Auth caches the emulator host at instance construction instead of per request | e2e and emulator tests set `FIREBASE_AUTH_EMULATOR_HOST` before process start; no change |
| 14.0.0 | SDK-wide error handling revamped (new error types/codes) | `auth.ts` catches everything → 401. Firestore `code === 5` is pinned by a test |
| 14.0.0 | `@google-cloud/firestore` → v8 (WithFieldData typing, Node 18) | typecheck covers it |
| 14.4.0 | `@google-cloud/firestore` → v9 (min Node 22; wrapper decoupled from embedded GAPIC clients) | internal; behaviour pinned by emulator tests |
| 14.4.0 | `@google-cloud/storage` → v8.1 | optional dependency, still installed by `npm ci --omit=dev`; unused |

The Firestore 8.x/9.x changelogs list nothing for Timestamp, FieldValue.delete, WriteBatch, transactions, select, orderBy or error codes. Not listed is not the same as unchanged, which is why Tasks 1–2 pin them.

**Dependencies** (dry run on a copy of the backend manifest and lockfile in the scratchpad, `npm install --package-lock-only firebase-admin@^14.5.1`):
- firebase-admin 14.5.1: `engines.node >=22`; no peer deps. It pulls `@google-cloud/firestore` 9.4.1 (`engines >=22`), `@google-cloud/storage` 8.4.0, google-auth-library 11.3.4, google-gax 6.17.0, gaxios 7/8.
- **No `uuid` remains in the backend tree.** `npm audit --omit=dev` goes from 8 moderate to **0**.
- `npm audit` (all deps) still reports **1 critical: cross-spawn 7.0.6 (dev, via eslint / @modelcontextprotocol/client)**. This finding is already there and has nothing to do with the bump. The nightly `Audit dev (backend)` job fails on it at `--audit-level=high` with or without this change.
- firebase-admin 14 still ships `typesVersions` for `app`, `auth`, `firestore`, so the backend's node10 module resolution keeps working.

**Tests and emulators.** Backend unit tests are fully mocked. The only real-SDK coverage today is e2e (Playwright + Auth/Firestore emulators + real backend), which runs in CI's `E2E` job. Locally there are Java 21, Docker and Volta Node 26.13.1. Playwright browsers are not installed.

**Deploy.** Merging to main triggers `backend.yml`, which deploys to Cloud Run on its own: lint, test, build, docker build, then `gcloud run deploy`. The image is Node 26.13.1, so the engine requirement is met. CI's `Image scan (backend)` builds the image, checks `/health` (which never touches Firestore) and runs Trivy HIGH/CRITICAL.

## Review Focus

1. Updating a missing bookmark must still return `false` / be a no-op. This depends on the SDK still exposing numeric `code === 5`. Pinned in Task 1.
2. `FieldValue.delete()` inside `update` and `batch.update` must remove `shortSummary` / `labels` / `videoSummaryState`, not store a sentinel. Pinned in Task 1.
3. Stored `createdAt` / `startedAt` must still read back as Firestore `Timestamp`s (with `toDate`/`toMillis`), not `Date` or `Temporal.Instant`. Otherwise `toBookmark` silently drops every bookmark. Pinned in Task 1.
4. A forged or unverified ID token must still be rejected with 401 under the revamped error handling. Pinned in Task 2.
5. ADC credentials on Cloud Run (13.0.0 google-auth-library migration). No local test can pin this. Covered by the post-deploy check in Task 5.

---

### Task 0: Baseline

**Files:** none

- [ ] **Step 1:** Confirm the branch is `chore/firebase-admin-14` at origin/main plus the plan commit: `git log --oneline -2`.
- [ ] **Step 2:** `npm ci` in the repo root (firebase-tools for the emulators) and in `backend`.
- [ ] **Step 3:** In `backend`: `npm run lint && npx tsc --noEmit && npm test && npm run build`. Expected: all pass. Record the test count.
- [ ] **Step 4:** In `backend`: `npm ls firebase-admin uuid`. Expected: firebase-admin 12.7.0, uuid 10.0.0 under it.

### Task 1: Emulator harness and Firestore characterization tests (on 12.7.0)

**Files:**
- Create: `backend/vitest.emulator.config.mts`
- Create: `backend/src/testing/emulator.ts`
- Create: `backend/src/services/firestore.emulator.test.ts`
- Modify: `backend/vitest.config.mts` (exclude `src/**/*.emulator.test.ts`)
- Modify: `backend/tsconfig.json` (`exclude` adds `src/testing/**`)
- Modify: `backend/package.json` (script `"test:emulator": "vitest run --config vitest.emulator.config.mts"`)
- Modify: root `package.json` (script `"test:emulator": "firebase emulators:exec --project demo-hamster-it --only auth,firestore \"npm --prefix backend run test:emulator\""`)

**Interfaces:**
- Produces in `src/testing/emulator.ts`:
  - `requireEmulators(): { projectId: string; firestoreHost: string; authHost: string }`. It throws unless `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` are set and `FIREBASE_PROJECT_ID` starts with `demo-`. This guard is what keeps the suite from ever touching a real project.
  - `clearFirestore(): Promise<void>`: `DELETE http://{firestoreHost}/emulator/v1/projects/{projectId}/databases/(default)/documents`
  - `clearAuth(): Promise<void>`: `DELETE http://{authHost}/emulator/v1/projects/{projectId}/accounts`
  - `ensureApp(): void`: calls `initFirebase()` once per test file (`getApps().length === 0`)
- `vitest.emulator.config.mts`: `include: ['src/**/*.emulator.test.ts']`, `fileParallelism: false`, `env: { FIREBASE_PROJECT_ID: 'demo-hamster-it' }`, `testTimeout: 20000`.

- [ ] **Step 1: Write the tests.** `firestore.emulator.test.ts` calls `requireEmulators()` and `ensureApp()` in `beforeAll` and `clearFirestore()` in `beforeEach`. It uses the real module `./firestore` (no `vi.mock`) and reads raw documents back with `getFirestore()`:
  - `createBookmark stores a Timestamp and returns its ISO string`: the returned `createdAt` matches `/^\d{4}-\d{2}-\d{2}T.*Z$/`. The raw doc's `createdAt` is `instanceof Timestamp`, and `toDate().toISOString()` equals the returned value. `isRead === false`. No `faviconUrl` key when called with `null`.
  - `getBookmark returns null for a missing id and the mapped doc for an existing one` (deep-equals the value `createBookmark` returned).
  - `updateSummary without shortSummary deletes shortSummary and labels`: seed with `shortSummary` and `labels`, then raw doc `'shortSummary' in data === false` and `'labels' in data === false`, and `summary` is set.
  - `setReadState returns true for an existing doc and false for a missing doc`
  - `setReadState rethrows non-NOT_FOUND errors` stays in the unit tests (already covered there); do not duplicate it.
  - `setVideoSummaryState resolves for a missing doc and stores updatedAt as a Timestamp for an existing doc`; `getBookmark` then returns `videoSummaryState.updatedAt` as an ISO string.
  - `listAllLabels counts labels across docs using select`: three docs with overlapping labels, result `['a','b','c']` sorted.
  - `deleteBookmark removes the bookmark and its transcript in one batch`
  - `saveVideoSummary writes the transcript and clears labels, shortSummary and videoSummaryState`. `getTranscript(id)` returns the transcript. `getTranscript('missing')` returns `null`.
  - `listBookmarks orders by createdAt descending and skips malformed docs`: two docs with explicit `Timestamp.fromMillis(1000)` / `fromMillis(2000)` plus one raw doc with no `title`. Expect ids `[newer, older]`.
  - `takeSummarySlot allows up to the limit and then returns retryAfterSeconds`: with `{ limit: 2, windowMs: 60000 }`, calls 1–2 give `{ ok: true }`, call 3 gives `ok: false` and `retryAfterSeconds` in `1..60`. The raw `usage/mcpSummaries.startedAt` holds 2 `Timestamp`s.
- [ ] **Step 2: Red.** Run `npm --prefix backend run test:emulator` **without** emulators. Expected: every file fails in `requireEmulators()`. This shows the suite can't run against anything but the emulators.
- [ ] **Step 3: Green on 12.7.0.** From the repo root, run `npm run test:emulator`. Expected: all Firestore tests pass. If one fails, it's a wrong assumption about current behaviour: fix the test, never `firestore.ts`.
- [ ] **Step 4:** `npm test` in backend still passes with the same count as Task 0 (emulator files are excluded). `npm run lint` and `npx tsc --noEmit` pass, and `npm run build` doesn't emit `dist/testing`.
- [ ] **Step 5: Commit** `test: pin Firestore call sites against the emulator`.

### Task 2: Auth and app characterization tests (on 12.7.0)

**Files:**
- Create: `backend/src/middleware/auth.emulator.test.ts`

**Interfaces:**
- Consumes: `requireEmulators`, `clearAuth`, `ensureApp` from Task 1.
- Uses the emulator REST API with `key=fake-api-key`, as `e2e/global-setup.ts` does: `accounts:signUp`, then `accounts:update` with `Authorization: Bearer owner` and `emailVerified: true`, then `accounts:signInWithPassword` for a fresh `idToken`. The test emails are `@example.com` addresses, set through `process.env.ALLOWED_EMAILS` in the test.

- [ ] **Step 1: Write the tests.** Mount `authMiddleware` on a throwaway express app whose handler returns 200, and drive it with supertest:
  - `accepts a verified, allowed user's ID token` → 200
  - `rejects a verified user whose email is not allowed` → 401 `{ error: 'Unauthorized' }`
  - `rejects an unverified allowed user` → 401 `{ error: 'Unauthorized' }`
  - `rejects a tampered token` (flip one character in the payload segment) → 401 `{ error: 'Invalid token' }`
  - `initFirebase uses FIREBASE_PROJECT_ID`: `getApp().options.projectId === 'demo-hamster-it'`
- [ ] **Step 2: Red.** Same as Task 1 Step 2: without emulators, the file fails in `requireEmulators()`.
- [ ] **Step 3: Green on 12.7.0.** `npm run test:emulator` from the root. Expected: all Firestore and Auth tests pass.
- [ ] **Step 4: Commit** `test: pin ID token verification against the Auth emulator`.

### Task 3: Run the emulator suite in CI (only if the user approves; see Decisions)

**Files:**
- Modify: `.github/workflows/ci.yml`. Add a job `backend-emulator` ("Backend (emulator)") that copies the `e2e` job's pinned `actions/checkout`, `actions/setup-java` (temurin 21) and `actions/setup-node` (`'26.13.1'`) SHAs exactly, runs `npm ci` in the root and in `backend`, then `npm run test:emulator`.

- [ ] **Step 1:** Add the job. Use only action SHAs already in the file, so `check_action_pins.py` passes.
- [ ] **Step 2:** Run locally: `node --test '.github/scripts/*.test.mjs'` passes. The pin checker runs in CI (it needs a PyYAML venv; don't install it locally).
- [ ] **Step 3: Commit** `ci: run backend emulator tests on pull requests`.

### Task 4: Bump firebase-admin to ^14.5.1

**Files:**
- Modify: `backend/package.json` (`"firebase-admin": "^14.5.1"`)
- Modify: `backend/package-lock.json`

- [ ] **Step 1:** In `backend`: `npm install firebase-admin@^14.5.1`. Then `git diff --stat` must show only `backend/package.json` and `backend/package-lock.json`.
- [ ] **Step 2:** `npm ls firebase-admin @google-cloud/firestore uuid`. Expected: 14.5.1, 9.4.x, and **no uuid**.
- [ ] **Step 3:** `npm run test:emulator` from the root. Expected: the same tests as Task 2 Step 3 pass unchanged. A failure here is a real behaviour change. Stop and report it; don't edit tests or `firestore.ts`/`auth.ts` to fit it.
- [ ] **Step 4:** In `backend`: `npm run lint && npx tsc --noEmit && npm test && npm run build`. All pass with the Task 0 test count.
- [ ] **Step 5: Commit** `fix(deps): upgrade firebase-admin to 14 (drops vulnerable uuid)`.

### Task 5: Full verification

**Files:** none

- [ ] **Step 1: Audits at the nightly's level.**
  - `cd backend && npm audit --omit=dev --audit-level=high`: exit 0, **0 vulnerabilities** (was 8 moderate).
  - `cd backend && npm audit --audit-level=high`: expected to **fail on cross-spawn 7.0.6 (critical, dev)**, which was already there. Report it as such unless the user chose to include the fix (see Decisions).
  - Root, frontend and e2e audits are unchanged by this PR. Run `npm audit --omit=dev --audit-level=high` in `frontend` to confirm the prod gate.
- [ ] **Step 2: Image, as CI does.** `docker build -t hamster-backend:local backend`. Then `docker run -d --name hamster-fa14 -p 8080:8080 -e PORT=8080 -e FIREBASE_PROJECT_ID=demo-hamster hamster-backend:local` and `curl -fsS --retry 10 --retry-all-errors --retry-delay 2 http://localhost:8080/health`. Then `docker stop hamster-fa14 && docker rm hamster-fa14` (this is our own container). Inside the image, `docker run --rm --entrypoint node hamster-backend:local -e "console.log(require('firebase-admin/package.json').version)"` prints `14.5.1`. Trivy runs in CI; don't pull it locally.
- [ ] **Step 3: e2e.** CI's `E2E` job runs the real backend on firebase-admin 14 against the emulators. Locally, only run `cd e2e && npm ci && npm test` if the user okays installing Playwright browsers.
- [ ] **Step 4: Scope check before reporting.** Confirm each layer: Node engine (≥22 vs 26.13.1 in Volta, CI and image), every call site (3 files), prod audit, dev audit (cross-spawn noted), image build and smoke, e2e. ADC on Cloud Run is the one layer that only the post-merge deploy proves.
- [ ] **Step 5: After the user approves.** Push and open a PR (feature branch, never main). The PR body lists the not-covered item: after merge, `backend.yml` auto-deploys. Then the user confirms in the deployed app that bookmarks list and a toggle of read state works (Firestore with ADC). Rollback is `git revert` of the bump commit, which redeploys.

## Decisions only the user can make

1. **Run the emulator suite in CI (Task 3)?** Recommended: it is the only real-SDK backend coverage outside e2e and it costs ~1 extra job. If not, the tests stay as a local `npm run test:emulator`.
2. **cross-spawn in `backend` (dev, critical, already there):** add `npm update cross-spawn` (7.0.6 → 7.1.2, in-range) to this PR, or leave it for a separate PR / Dependabot. Without it, `Audit dev (backend)` stays red after this PR.
3. **Local e2e:** allow `npx playwright install chromium` (writes browsers to `~/Library/Caches/ms-playwright`), or rely on CI's `E2E` job.
4. **Post-deploy check:** merge triggers an automatic Cloud Run deploy. Who checks production after merge, and is a `git revert` the agreed rollback?
