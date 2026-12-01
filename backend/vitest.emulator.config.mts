import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.emulator.test.ts'],
    fileParallelism: false,
    testTimeout: 20000,
    env: { FIREBASE_PROJECT_ID: 'demo-hamster-it' },
  },
})
