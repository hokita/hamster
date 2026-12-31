# hamster

Personal bookmark manager — save a URL and title, see them in a list, read an
AI-generated summary of each saved page, mark off the ones you have read, and
delete the ones you're done with.

## Stack

| Layer    | Tech                                                                             |
| -------- | -------------------------------------------------------------------------------- |
| Frontend | React 18, Vite, TypeScript, Tailwind CSS v4, Firebase Auth                       |
| Backend  | Node.js 26, Express, TypeScript                                                  |
| Storage  | Firestore (via the backend only — the frontend never touches Firestore directly) |
| Hosting  | Firebase Hosting (frontend) + Cloud Run (backend) — see the deploy plan          |

## Project structure

```
hamster/
├── frontend/   # React app
├── backend/    # Express API
└── e2e/        # Playwright end-to-end tests
```

## Layout

From 1024px wide, the list stays in a 400px column and `/bookmarks/:id` opens in a pane beside it.
Selecting another row keeps the list where it was scrolled, moves focus to the bookmark's title and
leaves any audio playing; marking read, regenerating or deleting in the pane updates the list.
**Add bookmark** is the filled button only while no bookmark is open. Below 1024px the list and a
bookmark are separate pages, with **Back to bookmarks** between them. The same URL works at either
width, and resizing across 1024px switches layout in place.

## Marking as read

Each bookmark's page has a **Mark as read** button in its action bar, above the summary beside
**Listen** and the **More actions** (⋯) menu; list rows keep only the ▶ button, so titles have room
on a phone. Listening to a summary to the end also marks it read. A read bookmark's title dims and its row says "Read", so a
glance down the list picks out what is still waiting. The same button on the page undoes it: read
state is one click in either direction, so unlike deleting it asks nothing first.

Above the list, an All / Unread / Read control (one radio group; arrow keys move the choice)
narrows what is shown. It starts on All, so nothing
is hidden until you ask for it, and it applies to the list the page already holds — switching
costs no round trip, and a bookmark leaves the Unread view the moment it is marked, not a request
later. The choice is not persisted: a reload opens on All again. When a filter matches nothing,
the list says which filter is empty rather than offering the "paste a URL above" advice that
belongs to a genuinely empty library.

`PUT /api/bookmarks/:id/read` takes `{ "isRead": true }` or `false` — the state to store, not
"flip it", so a retried request after a dropped response cannot land the bookmark on the opposite
of what was asked for. It answers `204`, or `404` if the bookmark is gone: a flag recorded about
something that no longer exists is a failure, not a state that already holds. The page and the
list show the change immediately and put it back, with an error, if the write fails. Bookmarks saved before
this feature carry no stored flag and read as unread.

## Deleting

Each bookmark's own page has **Delete** in its **More actions** (⋯) menu. Deleting is permanent —
there is no trash and no undo — so it asks for confirmation first, inline under the action bar
(focus starts on **Cancel**), and then returns to the list.

`DELETE /api/bookmarks/:id` is idempotent: it answers `204` whether or not the bookmark was still
there, so a second delete (a stale list row, a retried request) is not an error. A summary
generation still running for a deleted bookmark fails its own write rather than recreating it.

## Summaries

Each bookmark has its own page at `/bookmarks/:id` showing a summary of the linked article,
generated with the Gemini API: an overview paragraph, a "Key points" section of eight to twelve
bullet points, and a closing takeaway. The model writes Markdown and the page renders a subset of
it: section headings, bullets, bold lead-ins and tables (used only when rows and columns read
better than bullets). Links and images are dropped (their text stays), because a summary is
written from an untrusted page and nothing in the prompt asks for a URL. English and Japanese
articles are summarized in their own language, headings included; anything else is summarized in
English. Summaries saved before Markdown rendering are plain text, which renders as it always did.

Generation runs automatically just after a bookmark is saved. If it fails, or the bookmark predates
summaries, the page offers a **Generate summary** button. Once a summary exists, **Regenerate** in
the **More actions** (⋯) menu makes a fresh summary, short summary, labels and translation; if it
fails, the existing summary is left as it was.

The article list shows a separate short summary: one complete sentence, stored as `shortSummary`,
that wraps naturally with no line limit or character cutoff. It is condensed from the detailed
summary, in the same language, by the lighter `gemini-3.5-flash-lite` model. A separate
language-classification call checks the language; a wrong-language answer is retried once under
the same timeout and never stored. Older bookmarks have no short summary until they are
regenerated. A short-summary failure never loses the detailed summary, and regenerating clears a
stale short summary when a fresh one could not be made.

Saving a bookmark also assigns it a handful of short topic labels, generated by
`gemini-3.5-flash-lite` from the same page content. Labels appear as chips in the list and on each
bookmark's page. They are best-effort: a labelling failure never blocks the summary.

When a Medium page cannot be fetched, the backend tries the author's public RSS feed and matches
the article by its ID. This fallback supplies the title and article text for summaries, labels and
article chat while keeping the original URL as the bookmark. It supports `author.medium.com` and
`medium.com/@author` article links. Feeds contain recent posts only and may omit full paywalled
content, so the fallback cannot recover every Medium article. Error pages such as Cloudflare blocks
are never used as titles.

An English summary costs one more Gemini call, for its Japanese translation (see
[Translating a summary](#translating-a-summary)); it does not delay the summary or the labels.

Detailed summaries, their translations, article chat and YouTube watching use `gemini-helium`.

Summarization needs `GEMINI_API_KEY`. Without it the app works normally and every bookmark page
shows its empty state.

## YouTube videos

With `YOUTUBE_SUMMARIES=on`, a saved YouTube link (`youtube.com`, `youtu.be`, `m.`, `music.` and
`youtube-nocookie.com` links) is summarized from the video itself rather than from its web page.
The backend first checks the video with the YouTube Data API (`YOUTUBE_API_KEY`), then has
`gemini-helium` watch the public video by its URL and return a transcript and a summary in the
same Markdown format as an article. This can take a few minutes (8-minute timeout for the whole
watch); the page says so while it runs. Helium can stop a verbatim transcript with finishReason
`RECITATION` (it did on a public TED talk in the 2027-01-01 comparison). The watch then asks Helium
once more, and after a second `RECITATION` asks `gemini-3.8-flash` instead; each stop is logged
with numbers only. The transcript is stored in Firestore (`transcripts/{bookmarkId}`, with the
`model` that produced it): article chat
and Muse's `open_bookmark` read it, and **Regenerate** summarizes from it without watching the
video again. With `YOUTUBE_SUMMARIES` unset, YouTube links are treated like any other page.

| Case                                                                    | What the page says                                                          |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Longer than 60 minutes                                                  | "This video is longer than 60 minutes, so it wasn't summarized."            |
| Private, unlisted, members-only, age-restricted or removed              | "Couldn't watch this video. Only public YouTube videos can be summarized …" |
| Live or upcoming stream                                                 | "This is a live or upcoming stream. Try again after it has ended."          |
| No speech or on-screen text                                             | "This video has no speech or on-screen text to summarize."                  |
| Length could not be checked (including when `YOUTUBE_API_KEY` is unset) | "Couldn't check this video's length. Try again later."                      |

## Translating a summary

An English summary gets a Japanese translation as soon as it is written: right after a bookmark's
summary is saved — from the app or through Muse — the backend sends it to the same Gemini model and
asks for Japanese that keeps the document's structure. Headings, bullets and bold survive, and
nothing is condensed on the way across. The translation is stored beside the summary, so it costs
nothing to show. YouTube video summaries are translated the same way. A summary that is already
Japanese is not translated.

The bookmark page still opens in English. When a translation is stored, an **English / 日本語**
switch sits in the action bar beside **Listen**. It changes the shown summary instantly, and
**Listen** reads the language that is shown, so reading and listening are always in the same
language. Switching while audio plays leaves that audio playing; **Listen** then starts the other
language. There is no button to ask for a translation: while one is being made the page simply has
no switch yet, and a page that watched its summary being generated picks the translation up once it
lands.

The stored translation always belongs to the summary beside it. Writing a summary clears the old
translation, and a translation is saved only if the summary it was made from is still the one
stored, so **Regenerate** never leaves a stale Japanese version behind — it makes a fresh
translation of the new summary instead.

A translation that fails is tried once more; if that fails too, nothing is stored and the page
shows no switch. **Regenerate** is the way to try again. Bookmarks summarized before this feature
have no translation either; regenerating an English one gives it one (and a fresh summary).

## Asking questions

Each bookmark's page has an "Ask about this article" box under the summary. You can ask about the
article or any other topic. The same Gemini model uses the fetched article as context for
article questions and general knowledge for questions beyond it, distinguishing article content
from additional explanations. Answers use the question's language when that is English or
Japanese, and English otherwise. If the article cannot be fetched, general questions still work;
the assistant explains that the page is unavailable when asked about its specific contents.
Follow-up questions see the earlier exchange. The conversation is not saved anywhere: it lives
on the page and is gone on navigation. The backend refetches the article for every question.
A failed question stays in the chat with a Retry button next to the error.

Like summaries, asking needs `GEMINI_API_KEY`; without it the box answers every question with
the failure state.

## Read aloud

Unread summaries can be listened to. **Play unread (n)** beside the filter plays every unread
bookmark that has a summary, newest first; the ▶ on a row starts the queue there, and **Listen** on
a bookmark's page reads that one summary in the language the page shows (Japanese uses the stored
translation of an English summary). The player stays at the bottom of the screen across pages and
keeps going with the phone locked, with play/pause, ±15/30 s, next and speed on the lock screen. When
an item ends it is marked read, and the next one starts. Its title wraps to two lines, and its round
play/pause button is outlined, so each screen keeps one filled button. From 1024px the bar spans the
window: the title sits over the list column and the controls start at the pane.

The backend turns the summary into plain text (headings end with "." or "。", bullets, bold and
tables are dropped), splits it into chunks of at most 1,500 bytes and sends them to Cloud
Text-to-Speech (Chirp 3 HD, voice Kore) at most 4 at a time, with a 90 s timeout and no automatic
retries. The MP3 goes to a private Cloud Storage bucket and the app streams it through a signed URL
that lasts an hour. Audio is made on first play and reused while the summary is unchanged; the next
item in the queue is made as soon as the current one starts playing. Regenerating a summary or
deleting a bookmark drops its audio, and the bucket deletes audio after 30 days.

### Free-tier usage meter

Chirp 3 HD is free for the first 1,000,000 characters a month (then $30 per 1M). Every request is
counted the way Google bills it: every character sent, spaces and line breaks included, a Japanese
character once. Before a synthesis the backend reserves its characters in Firestore
(`ttsUsageMonthly/{YYYY-MM}`, one `ttsUsage` entry per synthesis) and refuses it if the month would
go over the limit; afterwards it settles what was actually sent. Timeouts and server errors still
count, so the meter errs high. The month is the Pacific Time calendar month, like Cloud Billing.

The meter beside **Sign out** ("Read-aloud 85% used"; on a phone just the bar and the percent) shows
this month's share and opens the details. From 80 % it turns amber, at 100 % red; at 100 % new audio stops (saved audio still plays) until the month resets,
unless you tap **Allow paid audio until <reset>**. "Stop new audio at the free limit" in the
details turns the stop off for good. `TTS_FREE_CHARS` lowers the limit, for example when other
projects on the same billing account also use Chirp 3 HD.

The meter only sees this app. Set up a budget alert once so Google tells you about any other use:
Cloud console → **Billing → Budgets & alerts → Create budget**, scope it to the service
**Cloud Text-to-Speech API** (pick it from the list), amount ¥100, thresholds 50 % and 100 % of
actual spend, email to billing admins. Once a month, **Billing → Reports** grouped by SKU shows the
official count ("Count of characters for Chirp3-HD voices").

### One-time setup (Google Cloud)

Read-aloud uses Cloud Text-to-Speech (Chirp 3 HD) and a private Cloud Storage bucket. Run these
once in `hamster-52b093` (done on 2026-12-19). The Cloud Run service runs as the default compute
service account, which already has `roles/editor` on the project, so it can call the API.

```sh
PROJECT=hamster-52b093
SA=307699341719-compute@developer.gserviceaccount.com
gcloud services enable texttospeech.googleapis.com --project $PROJECT
gcloud storage buckets create gs://hamster-52b093-tts-audio --project $PROJECT \
  --location asia-northeast1 --uniform-bucket-level-access --public-access-prevention
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":30}}]}' > lifecycle.json
gcloud storage buckets update gs://hamster-52b093-tts-audio --lifecycle-file=lifecycle.json
gcloud storage buckets add-iam-policy-binding gs://hamster-52b093-tts-audio \
  --member=serviceAccount:$SA --role=roles/storage.objectAdmin
gcloud iam service-accounts add-iam-policy-binding $SA --project $PROJECT \
  --member=serviceAccount:$SA --role=roles/iam.serviceAccountTokenCreator
```

The bucket deletes audio after 30 days; a bookmark whose audio expired simply makes it again on
the next play. `roles/iam.serviceAccountTokenCreator` on itself lets the service account sign the
short-lived URLs the player streams from (`signBlob`). The deploy workflow sets
`AUDIO_BUCKET=hamster-52b093-tts-audio`; without it the backend turns read-aloud off.

## Muse (MCP)

Muse is the owner's AI agent; it reaches hamster as an MCP client.

The backend serves an MCP server (streamable HTTP, stateless) that Muse can use to find, read, save
and summarize bookmarks:

```
https://hamster-backend-ietnmc4quq-an.a.run.app/mcp
Authorization: Bearer <token>
```

It accepts only the token below, not a Firebase sign-in; a missing or wrong token gets `401`. The
REST API (`/api/bookmarks`) still accepts only the signed-in app, so the token opens nothing there.

| Tool                 | Arguments                                                                                                        | Notes                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `find_bookmarks`     | `query` (up to 200 chars), `label`, `unread` (`true` unread, `false` read), `limit` (1–50, default 20), `offset` | Read-only. Newest first; matches title, link, labels and summaries                                                                                |
| `open_bookmark`      | `id`                                                                                                             | Read-only. Full summary, labels, read state, and the transcript of a summarized YouTube video (cut at 100 000 characters)                         |
| `save_link`          | `url` (`http(s)://`, up to 2048 chars)                                                                           | Saves like the app, then summarizes and waits up to about 45 s. A link that is already saved is not added again; the existing bookmark comes back |
| `set_read`           | `id`, `isRead`                                                                                                   | Marks a bookmark read or unread                                                                                                                   |
| `summarize_bookmark` | `id`                                                                                                             | Replaces the summary and labels, like **Generate** in the app. Videos over 60 minutes can't be summarized                                         |

There is no chat, translate or delete tool.

**Limits:** MCP tool calls are limited to 60 an hour (counted in memory, per instance). Over the
limit, a tool call returns a tool error `Rate limit reached: try again in <N> seconds`. Protocol
requests (`initialize`, `tools/list`) aren't counted. Summaries started through Muse are limited to
10 an hour in total, shared by `summarize_bookmark` and `save_link`.

**Waiting:** `save_link` and `summarize_bookmark` wait about 45 s for the summary. If it isn't done
they answer "Still summarizing" (not an error); the run keeps going on the server, so check back
with `open_bookmark` in a few minutes.

**One-time setup**

```sh
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create hamster-mcp-token \
  --project hamster-52b093 --replication-policy automatic --data-file=-
gcloud secrets add-iam-policy-binding hamster-mcp-token --project hamster-52b093 \
  --member serviceAccount:307699341719-compute@developer.gserviceaccount.com \
  --role roles/secretmanager.secretAccessor
gh variable set HAMSTER_MCP_TOKEN_SECRET --repo hokita/hamster --body hamster-mcp-token
gh workflow run backend.yml --repo hokita/hamster --ref main   # redeploy
```

Until the repo variable `HAMSTER_MCP_TOKEN_SECRET` is set, deploys run without the token and `/mcp`
answers `401`.

**Muse setup:** add a custom connector with the URL above and the token as a Bearer header. Copy the
token without printing it:

```sh
gcloud secrets versions access latest --secret hamster-mcp-token --project hamster-52b093 | pbcopy
```

Check it: without a token the first request
answers `401`, with it the second answers `200`.

```sh
URL=https://hamster-backend-ietnmc4quq-an.a.run.app/mcp
BODY='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"check","version":"1"}}}'
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$URL" \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d "$BODY"
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$URL" -H "Authorization: Bearer $(gcloud secrets versions access latest --secret hamster-mcp-token --project hamster-52b093)" \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d "$BODY"
```

If the connector can't send a custom `Authorization` header, it can't connect — OAuth isn't
supported.

**Rotation:**

```sh
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add hamster-mcp-token --project hamster-52b093 --data-file=-
gh workflow run backend.yml --repo hokita/hamster --ref main   # redeploy to pick up the new version
```

Then copy the new token into Muse.

## Local development

**1. Start the Firebase emulators (Auth + Firestore; needs Java 25+, as firebase-tools refuses older Java)**

```sh
npm install
npm run emulators
```

**2. Backend** (in a second terminal)

```sh
cd backend
cp .env.example .env   # set ALLOWED_EMAILS to your Google account email
npm install
npm run dev             # starts on :8080
```

**3. Frontend** (in a third terminal)

```sh
cd frontend
cp .env.example .env
npm install
npm run dev              # starts on :5173
```

Open http://localhost:5173 and sign in — locally, sign-in goes through the Auth emulator's fake identity picker, so type the email listed in `ALLOWED_EMAILS` when prompted.

## Tests

```sh
(cd backend && npm test)
npm ci && npm run test:emulator
# backend against the real Firestore and Auth emulators (needs Java 25+)
(cd frontend && npm test)
(cd e2e && npm install && npx playwright install --with-deps chromium && npm test)
# e2e runs emulators + backend + frontend automatically
```

e2e runs every spec at 1280×720 (the two-pane layout) and the `bookmarks` and `summary` specs
again at 390×844 (separate pages).

## Environment variables (backend)

| Variable                      | Description                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ALLOWED_EMAILS`              | Comma-separated Google account emails allowed to use the app                                                                                                             |
| `FIREBASE_PROJECT_ID`         | Firebase project ID (`demo-hamster` for local dev — no real GCP project needed)                                                                                          |
| `FRONTEND_URL`                | Frontend origin for CORS                                                                                                                                                 |
| `PORT`                        | Port the backend listens on                                                                                                                                              |
| `HAMSTER_MCP_TOKEN`           | Optional. Token Muse uses for `/mcp` (≥ 43 chars; from Secret Manager in production); unset disables `/mcp`                                                              |
| `AUDIO_BUCKET`                | Cloud Storage bucket for read-aloud audio (`hamster-52b093-tts-audio` in production); unset turns read-aloud off                                                         |
| `TTS_FREE_CHARS`              | Optional. Monthly character limit for new read-aloud audio (default `1000000`)                                                                                           |
| `GEMINI_API_KEY`              | Gemini API key used to generate bookmark summaries, translate English ones into Japanese, and answer article and general questions (all are disabled when unset)         |
| `YOUTUBE_SUMMARIES`           | Set to `on` to summarize YouTube links from the video itself (see [YouTube videos](#youtube-videos)); any other value treats them as web pages                           |
| `YOUTUBE_API_KEY`             | YouTube Data API key used to check a video's privacy, live status and length before it is summarized; unset, every video fails with "Couldn't check this video's length" |
| `FIRESTORE_EMULATOR_HOST`     | Host:port of the Firestore emulator (routes the Admin SDK to it instead of production)                                                                                   |
| `FIREBASE_AUTH_EMULATOR_HOST` | Host:port of the Auth emulator (routes the Admin SDK to it instead of production)                                                                                        |

## Environment variables (frontend)

| Variable                    | Description                                                 |
| --------------------------- | ----------------------------------------------------------- |
| `VITE_FIREBASE_API_KEY`     | Firebase Web API key                                        |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain                                        |
| `VITE_FIREBASE_PROJECT_ID`  | Firebase project ID                                         |
| `VITE_API_URL`              | Backend base URL                                            |
| `VITE_USE_AUTH_EMULATOR`    | Connect the Firebase Auth client to the local Auth emulator |

## Troubleshooting

If `npm run emulators` or `cd e2e && npm test` fails with a "port already in use" error for port 8081 or 9099, a leftover Firestore emulator Java process may still be running. Check for it with `lsof -i :8081` and kill it if present (this is a known Firebase emulator teardown quirk on macOS).
