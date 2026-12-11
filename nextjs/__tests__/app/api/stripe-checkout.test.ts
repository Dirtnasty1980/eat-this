import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage:   vi.fn(),
}))

const mocks = vi.hoisted(() => ({
  verifyIdToken:    vi.fn(),
  claimGuestPacks:  vi.fn(),
  sessionsCreate:   vi.fn(),
  entitlementDocs:  new Map<string, { exists: boolean }>(),
  reserveAttempt:   vi.fn(),
  saveAttempt:      vi.fn(),
  packContents:     vi.fn(),
  checkRateLimit:   vi.fn(),
}))

vi.mock('@/lib/guest-packs', () => ({ claimGuestPacks: mocks.claimGuestPacks }))

vi.mock('../../../lib/firebase/admin', () => ({
  getAdminAuth: () => ({ verifyIdToken: mocks.verifyIdToken }),
  getAdminFirestore: () => ({
    collection: () => ({
      doc: () => ({
        collection: () => ({
          doc: (id: string) => ({
            get: async () => mocks.entitlementDocs.get(id) ?? { exists: false },
          }),
        }),
      }),
    }),
  }),
}))

vi.mock('../../../lib/stripe', () => ({
  getStripe: () => ({ checkout: { sessions: { create: mocks.sessionsCreate } } }),
}))

vi.mock('../../../lib/stripe-checkout-attempts', () => ({
  reserveCheckoutAttempt: mocks.reserveAttempt,
  saveCheckoutAttempt: mocks.saveAttempt,
}))

vi.mock('@/lib/pack/coverage.server', () => ({
  packCoverage: mocks.packContents,
}))

vi.mock('../../../lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
  clientIp: () => '203.0.113.7',
}))

import { POST } from '../../../app/api/stripe/checkout/route'
import * as Sentry from '@sentry/nextjs'

function makeReq(body: any, token: string | null) {
  return new Request('http://x/api/stripe/checkout', {
    method:  'POST',
    headers: token ? { authorization: `Bearer ${token}`, 'content-type': 'application/json' } : { 'content-type': 'application/json' },
    body:    JSON.stringify(body),
  })
}

beforeEach(() => {
  mocks.verifyIdToken.mockReset()
  mocks.claimGuestPacks.mockReset()
  mocks.sessionsCreate.mockReset()
  mocks.sessionsCreate.mockResolvedValue({ id: 'cs_test', url: 'https://checkout.stripe.com/test' })
  mocks.reserveAttempt.mockReset()
  mocks.reserveAttempt.mockImplementation(async (_uid, _packId, locale) => ({
    kind: 'create', attemptId: 'attempt-1', expiresAtSeconds: 2_000_000_000, locale,
  }))
  mocks.saveAttempt.mockReset()
  mocks.saveAttempt.mockResolvedValue(undefined)
  mocks.entitlementDocs.clear()
  mocks.packContents.mockReset()
  // Standard: jedes Kategorie-Pack traegt Karten.
  mocks.packContents.mockResolvedValue({
    'category-pizza': { total: 3, additional: 2 },
    'all-berlin': { total: 26, additional: 23 },
  })
  mocks.checkRateLimit.mockReset()
  mocks.checkRateLimit.mockResolvedValue(true)
  process.env.NEXT_PUBLIC_APP_URL = 'https://trusted.example'
})

describe('/api/stripe/checkout', () => {
  it('proceeds as guest checkout when no bearer token (SP4.5)', async () => {
    const res = await POST(makeReq({ packId: 'category-pizza' }, null))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.url).toContain('checkout.stripe.com')
    // Guest: no token verification, no already-owned check, empty uid + guest mode.
    expect(mocks.verifyIdToken).not.toHaveBeenCalled()
    const args = mocks.sessionsCreate.mock.calls[0][0]
    expect(args.metadata.uid).toBe('')
    expect(args.metadata.mode).toBe('guest')
    // Guests don't pre-fill customer_email — Stripe collects it on the form.
    expect(args.customer_email).toBeUndefined()
  })

  it('limits guest checkouts per address, without storing the address', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce(false)
    const res = await POST(makeReq({ packId: 'category-pizza' }, null))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'rate_limited' })
    expect(mocks.sessionsCreate).not.toHaveBeenCalled()
    const [key, max, windowMs] = mocks.checkRateLimit.mock.calls[0]
    expect(key).toMatch(/^checkout:ip:[0-9a-f]{40}$/)
    expect(key).not.toContain('203.0.113.7')
    expect(max).toBe(20)
    expect(windowMs).toBe(60 * 60 * 1000)
  })

  it('does not count signed-in checkouts against the guest limit', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    const res = await POST(makeReq({ packId: 'category-pizza' }, 'good'))
    expect(res.status).toBe(200)
    expect(mocks.checkRateLimit).not.toHaveBeenCalled()
  })

  it('checks pending guest orders before charging the same user again', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    mocks.claimGuestPacks.mockImplementationOnce(() => mocks.entitlementDocs.set('all-berlin', { exists: true }))
    const res = await POST(makeReq({ packId: 'category-pizza' }, 'good'))
    expect(res.status).toBe(409)
    expect(mocks.claimGuestPacks).toHaveBeenCalledWith('u1', expect.objectContaining({ email: 'u@x.com', emailVerified: true }))
    expect(mocks.sessionsCreate).not.toHaveBeenCalled()
  })

  it('returns 401 when token is invalid', async () => {
    mocks.verifyIdToken.mockRejectedValueOnce(new Error('bad'))
    const res = await POST(makeReq({ packId: 'category-pizza' }, 'bad'))
    expect(res.status).toBe(401)
  })

  it.each([{ packId: '__proto__' }, { packId: 'constructor' }, { packId: ['all-berlin'] }])('rejects malformed pack keys before contacting Stripe (%j)', async ({ packId }) => {
    expect((await POST(makeReq({ packId }, null))).status).toBe(400)
    expect(mocks.sessionsCreate).not.toHaveBeenCalled()
  })

  it('returns 400 for unknown packId', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    const res = await POST(makeReq({ packId: 'not-real' }, 'good'))
    expect(res.status).toBe(400)
  })

  /* Die Packs verkaufen Karten, nicht Spots, also kann eine Kategorie leer
     sein. Die Oberfläche blendet den Knopf aus; diese Prüfung fängt die
     veraltete Seite und den direkten POST ab, und sie ist die verbindliche. */
  it('returns 409 for a category pack that holds no card yet', async () => {
    mocks.packContents.mockResolvedValue({
      'category-pizza': { total: 0, additional: 0 },
      'all-berlin': { total: 26, additional: 23 },
    })
    const res = await POST(makeReq({ packId: 'category-pizza' }, null))
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'empty_pack' })
    expect(mocks.sessionsCreate).not.toHaveBeenCalled()
  })

  it('never blocks all-berlin on a single empty category', async () => {
    mocks.packContents.mockResolvedValue({
      'category-pizza': { total: 0, additional: 0 },
      'all-berlin': { total: 26, additional: 23 },
    })
    const res = await POST(makeReq({ packId: 'all-berlin' }, null))
    expect(res.status).toBe(200)
  })

  it('returns 409 when entitlement already exists', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    mocks.entitlementDocs.set('category-pizza', { exists: true })
    const res = await POST(makeReq({ packId: 'category-pizza' }, 'good'))
    expect(res.status).toBe(409)
    expect(mocks.sessionsCreate).not.toHaveBeenCalled()
  })

  it('returns 409 for a category pack when all-berlin already owned', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    mocks.entitlementDocs.set('all-berlin', { exists: true })
    const res = await POST(makeReq({ packId: 'category-pizza' }, 'good'))
    expect(res.status).toBe(409)
    expect(mocks.sessionsCreate).not.toHaveBeenCalled()
  })

  it('does NOT check all-berlin when the requested pack IS all-berlin (no implicit-self-ownership cross-check)', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    // No entitlement docs set → all-berlin purchase proceeds normally
    const res = await POST(makeReq({ packId: 'all-berlin' }, 'good'))
    expect(res.status).toBe(200)
  })

  it('returns 200 + url on success', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    const res = await POST(makeReq({ packId: 'category-pizza' }, 'good'))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.url).toContain('checkout.stripe.com')
    expect(mocks.sessionsCreate).toHaveBeenCalledOnce()
    const args = mocks.sessionsCreate.mock.calls[0][0]
    expect(args.metadata.uid).toBe('u1')
    expect(args.metadata.packId).toBe('category-pizza')
    expect(args.metadata.type).toBe('category')
    expect(args.metadata.slug).toBe('pizza')
    expect(args.metadata.checkoutPriceId).toBe(args.line_items[0].price)
    expect(args.metadata.checkoutAmountCents).toBe('299')
    expect(args.metadata.checkoutAttemptId).toBe('attempt-1')
    // Resolve the actual price ID via the catalog — keeps the test green
    // when the placeholder is rotated to a Stripe Dashboard ID (or back).
    const { getPack } = await import('../../../lib/stripe-catalog')
    expect(args.line_items[0].price).toBe(getPack('category-pizza')!.stripePriceId)
    expect(args.success_url).toContain('/checkout/success')
    expect(args.success_url).not.toContain('pack=')
    expect(args.cancel_url).toBe('https://trusted.example/pack/pizza')
    expect(args.success_url).toMatch(/^https:\/\/trusted\.example\//)
    expect(args.expires_at).toBe(2_000_000_000)
    expect(mocks.sessionsCreate.mock.calls[0][1]).toEqual({
      idempotencyKey: 'checkout-session:attempt-1',
    })
    expect(mocks.saveAttempt).toHaveBeenCalledWith(
      'u1', 'category-pizza', 'attempt-1', 'cs_test', 'https://checkout.stripe.com/test',
    )
  })

  describe.each([null, 'good'])('checkout return URLs (token: %s)', (token) => {
    it.each([
      ['category-pizza', 'de', '/pack/pizza'],
      ['category-pizza', 'en', '/en/pack/pizza'],
      ['all-berlin', 'de', '/packs'],
      ['all-berlin', 'en', '/en/packs'],
    ])('returns %s in %s to %s', async (packId, locale, expectedPath) => {
      mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
      const res = await POST(makeReq({ packId, locale, cancelUrl: 'https://elsewhere.example' }, token))

      expect(res.status).toBe(200)
      expect(mocks.sessionsCreate.mock.calls[0][0].cancel_url).toBe(`https://trusted.example${expectedPath}`)
    })
  })

  it('retries with identical Stripe parameters after a language change', async () => {
    mocks.verifyIdToken.mockResolvedValue({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    mocks.reserveAttempt.mockResolvedValue({
      kind: 'create', attemptId: 'attempt-1', expiresAtSeconds: 2_000_000_000, locale: 'en',
    })
    mocks.saveAttempt.mockRejectedValueOnce(new Error('temporary write failure'))

    expect((await POST(makeReq({ packId: 'category-pizza', locale: 'en' }, 'good'))).status).toBe(200)
    expect((await POST(makeReq({ packId: 'category-pizza', locale: 'de' }, 'good'))).status).toBe(200)

    expect(mocks.reserveAttempt).toHaveBeenNthCalledWith(1, 'u1', 'category-pizza', 'en')
    expect(mocks.reserveAttempt).toHaveBeenNthCalledWith(2, 'u1', 'category-pizza', 'de')
    expect(mocks.sessionsCreate.mock.calls[1]).toEqual(mocks.sessionsCreate.mock.calls[0])
    expect(mocks.sessionsCreate.mock.calls[1][0]).toMatchObject({
      locale: 'en',
      metadata: { locale: 'en' },
      success_url: 'https://trusted.example/en/checkout/success?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: 'https://trusted.example/en/pack/pizza',
    })
  })

  it('does not start another checkout while a pending attempt has no stored locale', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    mocks.reserveAttempt.mockResolvedValueOnce({ kind: 'pending' })

    const res = await POST(makeReq({ packId: 'category-pizza' }, 'good'))

    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'checkout_unavailable' })
    expect(mocks.sessionsCreate).not.toHaveBeenCalled()
  })

  it('reuses the active Checkout URL for parallel signed-in requests', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    mocks.reserveAttempt.mockResolvedValueOnce({
      kind: 'reuse', url: 'https://checkout.stripe.com/existing',
    })

    const res = await POST(makeReq({ packId: 'category-pizza' }, 'good'))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ url: 'https://checkout.stripe.com/existing' })
    expect(mocks.sessionsCreate).not.toHaveBeenCalled()
    expect(mocks.saveAttempt).not.toHaveBeenCalled()
  })

  it('returns a generic error when Stripe session creation fails', async () => {
    mocks.verifyIdToken.mockResolvedValueOnce({ email_verified: true, uid: 'u1', email: 'u@x.com' })
    mocks.sessionsCreate.mockRejectedValueOnce(new Error('secret Stripe detail'))

    const res = await POST(makeReq({ packId: 'category-pizza' }, 'good'))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'stripe_error' })
    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ extra: expect.objectContaining({ uid: 'u1', packId: 'category-pizza', mode: 'auth' }) }),
    )
  })
})

it.each([0, 1])('stops checkout when the number of new cards drops to %i', async (additional) => {
  mocks.verifyIdToken.mockResolvedValue({ uid: 'u1', email_verified: true })
  mocks.packContents.mockResolvedValue({ 'category-pizza': { total: 10, additional } })
  const res = await POST(makeReq({ packId: 'category-pizza', expectedAdditional: 9 }, 'good'))
  expect(res.status).toBe(409)
  expect(await res.json()).toEqual({ error: additional ? 'coverage_changed' : 'nothing_new' })
  expect(mocks.sessionsCreate).not.toHaveBeenCalled()
})
