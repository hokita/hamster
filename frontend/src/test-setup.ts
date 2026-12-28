import '@testing-library/jest-dom'
import { beforeEach } from 'vitest'
import { installFakeMatchMedia, setViewportWidth } from './mediaQueryTestKit'

installFakeMatchMedia()
beforeEach(() => setViewportWidth(390))
