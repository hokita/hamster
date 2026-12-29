import { AUTH_EMULATOR_URL, TEST_EMAIL } from './fixtures/auth'

async function waitUntilListening(url: string, attempts = 20, delayMs = 500) {
  for (let i = 0; i < attempts; i++) {
    try {
      await fetch(url)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }
  throw new Error(`Timed out waiting for ${url} to accept connections`)
}

async function ensureGoogleAccount() {
  const idToken = JSON.stringify({
    sub: 'e2e-google-user',
    email: TEST_EMAIL,
    email_verified: true,
  })
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestUri: 'http://localhost',
        returnSecureToken: true,
        postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`,
      }),
    }
  )
  if (!res.ok) {
    throw new Error(`Failed to create the e2e Google account in the Auth emulator: ${res.status}`)
  }
}

export default async function globalSetup() {
  await waitUntilListening(AUTH_EMULATOR_URL)
  await ensureGoogleAccount()
}
