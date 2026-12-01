import { getApps } from 'firebase-admin/app'
import { initFirebase } from '../config/firebase'

export interface EmulatorTarget {
  projectId: string
  firestoreHost: string
  authHost: string
}

export function requireEmulators(): EmulatorTarget {
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
  const projectId = process.env.FIREBASE_PROJECT_ID
  if (!firestoreHost || !authHost) {
    throw new Error(
      'Emulator tests need FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST; run `npm run test:emulator` from the repo root'
    )
  }
  if (!projectId?.startsWith('demo-')) {
    throw new Error(`Emulator tests only run against a demo- project, got ${projectId ?? 'none'}`)
  }
  return { projectId, firestoreHost, authHost }
}

export function ensureApp(): void {
  if (getApps().length === 0) initFirebase()
}

async function clearEmulator(url: string): Promise<void> {
  const res = await fetch(url, { method: 'DELETE' })
  if (!res.ok) throw new Error(`Failed to clear ${url}: ${res.status}`)
}

export async function clearFirestore(): Promise<void> {
  const { projectId, firestoreHost } = requireEmulators()
  await clearEmulator(
    `http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`
  )
}

export async function clearAuth(): Promise<void> {
  const { projectId, authHost } = requireEmulators()
  await clearEmulator(`http://${authHost}/emulator/v1/projects/${projectId}/accounts`)
}
