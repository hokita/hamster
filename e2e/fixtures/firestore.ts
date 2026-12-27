const FIRESTORE_EMULATOR_URL = 'http://localhost:8081'
const PROJECT_ID = 'demo-hamster-e2e'

export async function seedBookmark(fields: {
  url: string
  title: string
  summary?: string
  shortSummary?: string
  summaryTranslation?: string
  labels?: string[]
  videoSummaryState?: { status: string; code?: string; updatedAt: string }
}): Promise<string> {
  const res = await fetch(
    `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/bookmarks`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({
        fields: {
          url: { stringValue: fields.url },
          title: { stringValue: fields.title },
          ...(fields.summary !== undefined ? { summary: { stringValue: fields.summary } } : {}),
          ...(fields.shortSummary ? { shortSummary: { stringValue: fields.shortSummary } } : {}),
          ...(fields.summaryTranslation
            ? { summaryTranslation: { stringValue: fields.summaryTranslation } }
            : {}),
          ...(fields.labels
            ? {
                labels: {
                  arrayValue: { values: fields.labels.map((label) => ({ stringValue: label })) },
                },
              }
            : {}),
          ...(fields.videoSummaryState
            ? {
                videoSummaryState: {
                  mapValue: {
                    fields: {
                      status: { stringValue: fields.videoSummaryState.status },
                      ...(fields.videoSummaryState.code
                        ? { code: { stringValue: fields.videoSummaryState.code } }
                        : {}),
                      updatedAt: { timestampValue: fields.videoSummaryState.updatedAt },
                    },
                  },
                },
              }
            : {}),
          createdAt: { timestampValue: new Date().toISOString() },
        },
      }),
    }
  )
  if (!res.ok) {
    throw new Error(`Failed to seed bookmark: ${res.status}`)
  }
  const { name } = (await res.json()) as { name: string }
  return name.split('/').pop() as string
}

export async function clearFirestore() {
  const res = await fetch(
    `${FIRESTORE_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  )
  if (!res.ok) {
    throw new Error(`Failed to clear Firestore emulator: ${res.status}`)
  }
}

function currentUsageMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  const part = (type: string) => parts.find((p) => p.type === type)?.value
  return `${part('year')}-${part('month')}`
}

export async function seedUsageMonth(okChars: number): Promise<void> {
  const res = await fetch(
    `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/ttsUsageMonthly/${currentUsageMonth()}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({ fields: { okChars: { integerValue: String(okChars) } } }),
    }
  )
  if (!res.ok) {
    throw new Error(`Failed to seed the usage month: ${res.status}`)
  }
}

export async function countDocuments(collection: string): Promise<number> {
  const res = await fetch(
    `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collection}`,
    { headers: { Authorization: 'Bearer owner' } }
  )
  if (!res.ok) {
    throw new Error(`Failed to list ${collection}: ${res.status}`)
  }
  const { documents } = (await res.json()) as { documents?: unknown[] }
  return documents?.length ?? 0
}
