import { authenticator } from 'otplib'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TOTP_PERIOD_SECONDS, verifyTotpCodeWithStep } from '../src/services/totp'

describe('TOTP step calculation', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('uses the same epoch for verification and the replay step', () => {
    const secret = authenticator.generateSecret()
    const epoch = Date.UTC(2026, 0, 1, 0, 0, 29, 999)
    vi.useFakeTimers()
    vi.setSystemTime(epoch)
    const code = authenticator.create({ ...authenticator.allOptions(), epoch }).generate(secret)

    expect(verifyTotpCodeWithStep(secret, code)).toBe(
      Math.floor(epoch / (TOTP_PERIOD_SECONDS * 1000)),
    )
  })
})
