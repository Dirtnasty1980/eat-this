import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  retrieveVerified: vi.fn(),
  fulfillment: vi.fn(),
  allowed: vi.fn(),
  analytics: vi.fn(() => null),
}))

vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.allowed }))
vi.mock('next-intl/server', () => ({ setRequestLocale: vi.fn() }))
vi.mock('../../i18n/navigation', () => ({
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(href)} {...props}>{children}</a>
  ),
}))
vi.mock('../../lib/stripe-session', () => ({
  retrieveVerifiedCheckoutSession: mocks.retrieveVerified,
}))
vi.mock('../../lib/stripe-fulfill', () => ({ readCheckoutFulfillment: mocks.fulfillment }))
vi.mock('../../app/[locale]/checkout/success/CheckoutSuccessAnalytics', () => ({
  default: mocks.analytics,
}))

import CheckoutSuccessPage from '../../app/[locale]/checkout/success/page'

async function render(searchParams: Record<string, string> = {}, locale = 'de') {
  const element = await CheckoutSuccessPage({
    params: Promise.resolve({ locale }),
    searchParams: Promise.resolve(searchParams),
  })
  return renderToStaticMarkup(element)
}

beforeEach(() => {
  mocks.allowed.mockReset().mockResolvedValue(true)
  mocks.retrieveVerified.mockReset()
  mocks.fulfillment.mockReset().mockResolvedValue('fulfilled')
  mocks.analytics.mockClear()
})

describe('checkout success page', () => {
  it('renders and tracks only catalog-verified paid session values', async () => {
    mocks.retrieveVerified.mockResolvedValueOnce({
      session: {
        id: 'cs_test_verified1234567890123456', payment_status: 'paid', amount_total: 299,
        customer_details: { email: 'buyer@example.com' },
      },
      pack: { packId: 'category-pizza', displayName: 'Pizza' },
      mode: 'guest',
      locale: 'de',
      uid: null,
    })

    const html = await render({ session_id: 'cs_test_verified1234567890123456', pack: 'all-berlin' })

    expect(html).toContain('Zahlung bestätigt')
    expect(html).toContain('Pizza Pack')
    expect(html).toContain('Anmeldelink')
    expect(html).toContain('bu•••@example.com')
    expect(html).not.toContain('All Berlin')
    expect(mocks.analytics).toHaveBeenCalledWith({
      transactionId: 'cs_test_verified1234567890123456',
      packId: 'category-pizza',
      packName: 'Pizza',
      amountCents: 299,
    }, undefined)
  })

  it.each([
    ['de', 'in deiner Sammlung'],
    ['en', 'in your collection'],
  ])('shows the collection after the entitlement is confirmed (%s)', async (locale, expected) => {
    mocks.retrieveVerified.mockResolvedValueOnce({
      session: { id: 'cs_test_paid1234567890123456', payment_status: 'paid', amount_total: 299 },
      pack: { packId: 'category-pizza', displayName: 'Pizza' },
      mode: 'auth',
      locale,
      uid: 'u1',
    })

    const html = await render({ session_id: 'cs_test_paid1234567890123456' }, locale)

    expect(html).toContain(expected)
  })

  it.each([
    ['de', 'processing', 'Kauf in Bearbeitung'],
    ['en', 'processing', 'Purchase processing'],
    ['de', 'refunded', 'Zahlung erstattet'],
    ['en', 'refunded', 'Payment refunded'],
  ])('does not promise mail or count a purchase for %s / %s', async (locale, status, label) => {
    const id = 'cs_test_second1234567890123456'
    const verified = {
      session: { id, payment_status: 'paid', amount_total: 299, customer_details: { email: 'buyer@example.com' } },
      pack: { packId: 'category-pizza', displayName: 'Pizza' },
      mode: 'guest', locale, uid: null,
    }
    mocks.retrieveVerified.mockResolvedValueOnce(verified)
    mocks.fulfillment.mockResolvedValueOnce(status)
    const html = await render({ session_id: id }, locale)

    expect(mocks.fulfillment).toHaveBeenCalledWith(verified)
    expect(html).toContain(label)
    expect(html).toContain('Pizza')
    expect(html).not.toMatch(/Anmeldelink|sign-in link|@example|gesichert|secured/i)
    expect(mocks.analytics).not.toHaveBeenCalled()
  })

  it('keeps a verified payment in processing if the receipt cannot be read', async () => {
    const id = 'cs_test_receipt1234567890123456'
    mocks.retrieveVerified.mockResolvedValueOnce({
      session: { id, payment_status: 'paid', amount_total: 299 },
      pack: { packId: 'category-pizza', displayName: 'Pizza' },
      mode: 'auth', locale: 'de', uid: 'u1',
    })
    mocks.fulfillment.mockRejectedValueOnce(new Error('unavailable'))
    const html = await render({ session_id: id })
    expect(html).toContain('Du musst nicht noch einmal bezahlen')
    expect(mocks.analytics).not.toHaveBeenCalled()
  })

  it.each([
    {
      locale: 'de',
      pending: 'Zahlung in Bearbeitung',
      paid: 'Zahlung bestätigt',
      copy: 'Nach der Zahlungsbestätigung werden die Karten deiner Sammlung hinzugefügt.',
    },
    {
      locale: 'en',
      pending: 'Payment processing',
      paid: 'Payment confirmed',
      copy: 'The cards will be added to your collection after your payment is confirmed.',
    },
  ])('shows a pending state and emits no purchase event while unpaid ($locale)', async ({ locale, pending, paid, copy }) => {
    mocks.retrieveVerified.mockResolvedValueOnce({
      session: { id: 'cs_test_pending1234567890123456', payment_status: 'unpaid', amount_total: 299 },
      pack: { packId: 'category-pizza', displayName: 'Pizza' },
      mode: 'auth',
      locale,
      uid: 'u1',
    })

    const html = await render({ session_id: 'cs_test_pending1234567890123456' }, locale)

    expect(html).toContain(pending)
    expect(html).toContain(copy)
    expect(html).not.toContain(paid)
    expect(mocks.fulfillment).not.toHaveBeenCalled()
    expect(mocks.analytics).not.toHaveBeenCalled()
  })

  it('does not query Stripe if the lookup limit is exhausted', async () => {
    mocks.allowed.mockResolvedValueOnce(false)
    await render({ session_id: 'cs_live_1234567890123456' })
    expect(mocks.retrieveVerified).not.toHaveBeenCalled()
  })

  it('shows an invalid state and ignores an attacker-controlled pack query', async () => {
    mocks.retrieveVerified.mockRejectedValueOnce(new Error('not found'))

    const html = await render({ session_id: 'fake', pack: 'all-berlin' }, 'en')

    expect(mocks.retrieveVerified).not.toHaveBeenCalled()
    expect(html).toContain('Purchase not found')
    expect(html).not.toContain('All Berlin')
    expect(mocks.analytics).not.toHaveBeenCalled()
  })
})
