import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import express from 'express'
import request from 'supertest'
import { getApp } from 'firebase-admin/app'
import { clearAuth, ensureApp, requireEmulators } from '../testing/emulator'
import { authMiddleware } from './auth'

const PASSWORD = 'emulator-only-password'
const ALLOWED = 'owner@example.com'
const NOT_ALLOWED = 'stranger@example.com'

const previousAllowedEmails = process.env.ALLOWED_EMAILS

function authUrl(method: string): string {
  return `http://${requireEmulators().authHost}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=fake-api-key`
}

async function postJson<T>(method: string, body: object, owner = false): Promise<T> {
  const res = await fetch(authUrl(method), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(owner ? { Authorization: 'Bearer owner' } : {}),
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`accounts:${method} failed: ${res.status}`)
  return (await res.json()) as T
}

async function idTokenFor(email: string, verified: boolean): Promise<string> {
  const { localId } = await postJson<{ localId: string }>('signUp', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  })
  if (verified) await postJson('update', { localId, emailVerified: true }, true)
  const { idToken } = await postJson<{ idToken: string }>('signInWithPassword', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  })
  return idToken
}

function withAudience(token: string, audience: string): string {
  const [header, payload, signature] = token.split('.')
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  const forged = Buffer.from(JSON.stringify({ ...claims, aud: audience })).toString('base64url')
  return [header, forged, signature].join('.')
}

function protectedApp() {
  const app = express()
  app.get('/protected', authMiddleware, (_req, res) => {
    res.status(200).json({ ok: true })
  })
  return app
}

beforeAll(() => {
  requireEmulators()
  ensureApp()
  process.env.ALLOWED_EMAILS = ALLOWED
})

afterAll(() => {
  if (previousAllowedEmails === undefined) delete process.env.ALLOWED_EMAILS
  else process.env.ALLOWED_EMAILS = previousAllowedEmails
})

beforeEach(async () => {
  await clearAuth()
})

describe('initFirebase', () => {
  it('uses FIREBASE_PROJECT_ID as the project', () => {
    expect(getApp().options.projectId).toBe('demo-hamster-it')
  })
})

describe('authMiddleware with real ID tokens', () => {
  it('accepts a verified, allowed user', async () => {
    const token = await idTokenFor(ALLOWED, true)

    const res = await request(protectedApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`)

    expect(res.status).toBe(200)
  })

  it('rejects a verified user whose email is not allowed', async () => {
    const token = await idTokenFor(NOT_ALLOWED, true)

    const res = await request(protectedApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Unauthorized' })
  })

  it('rejects an allowed user whose email is not verified', async () => {
    const token = await idTokenFor(ALLOWED, false)

    const res = await request(protectedApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Unauthorized' })
  })

  it('rejects a malformed token', async () => {
    const res = await request(protectedApp())
      .get('/protected')
      .set('Authorization', 'Bearer not-a-jwt')

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Invalid token' })
  })

  it('rejects a token issued for another project', async () => {
    const token = withAudience(await idTokenFor(ALLOWED, true), 'demo-some-other-project')

    const res = await request(protectedApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token}`)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Invalid token' })
  })
})
