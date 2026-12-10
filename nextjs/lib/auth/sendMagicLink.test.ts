import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  generateLink: vi.fn(),
  getUserByEmail: vi.fn(),
}));

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: mocks.send };
  },
}));

vi.mock('@/emails/render', () => ({ renderEmail: vi.fn(async () => '<html />') }));
vi.mock('@/lib/firebase/admin', () => ({
  getAdminAuth: () => ({
    generateSignInWithEmailLink: mocks.generateLink,
    getUserByEmail: mocks.getUserByEmail,
  }),
}));
vi.mock('@/emails/SignupEmail', () => ({
  default: () => null,
  SIGNUP_SUBJECT: { de: 'signup', en: 'signup-en' },
}));
vi.mock('@/emails/LoginEmail', () => ({
  default: () => null,
  LOGIN_SUBJECT: { de: 'login', en: 'login-en' },
}));
vi.mock('@/emails/magicLinkText', () => ({
  buildLoginText: () => 'text',
  buildSignupText: () => 'text',
}));

import { firebaseContinueUrl, landingLink, sendMagicLinkEmail } from './sendMagicLink';

beforeEach(() => {
  mocks.send.mockReset();
  mocks.send.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  mocks.generateLink.mockReset();
  mocks.generateLink.mockResolvedValue('https://firebase.test/link');
  mocks.getUserByEmail.mockReset();
  mocks.getUserByEmail.mockResolvedValue({ uid: 'user-1' });
  vi.stubEnv('RESEND_API_KEY', 're_test');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('sendMagicLinkEmail idempotency', () => {
  it('routes staging mail only to the configured test recipient', async () => {
    vi.stubEnv('NEXT_PUBLIC_ENV', 'staging');
    vi.stubEnv('STAGING_EMAIL_RECIPIENT', 'delivered@resend.dev');

    await expect(
      sendMagicLinkEmail({
        email: 'guest@example.com',
        continueUrl: 'https://staging.example.com/welcome',
        appUrl: 'https://staging.example.com',
        locale: 'de',
      })
    ).resolves.toEqual({ ok: true });

    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'delivered@resend.dev' }),
      undefined
    );
  });

  it('uses the transactional template for a guest purchase without creating a Firebase account', async () => {
    mocks.getUserByEmail.mockRejectedValueOnce({ code: 'auth/user-not-found' });
    await sendMagicLinkEmail({
      email: 'guest@example.com', continueUrl: 'https://eatthis.test/profile',
      appUrl: 'https://eatthis.test', locale: 'de', purchase: true,
    });
    expect(mocks.getUserByEmail).not.toHaveBeenCalled();
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ subject: 'login' }), undefined);
  });

  it('forwards a stable provider idempotency key', async () => {
    await expect(
      sendMagicLinkEmail({
        email: 'guest@example.com',
        continueUrl: 'https://eatthis.test/profile',
        appUrl: 'https://eatthis.test',
        locale: 'de',
        idempotencyKey: 'stripe-guest-magic-link/cs_test',
      })
    ).resolves.toEqual({ ok: true });

    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'guest@example.com' }), {
      idempotencyKey: 'stripe-guest-magic-link/cs_test',
    });
  });

  it('treats a prior accepted payload for the same logical key as delivered', async () => {
    mocks.send.mockResolvedValueOnce({
      data: null,
      error: {
        name: 'invalid_idempotent_request',
        message: 'same key, different regenerated action link',
        statusCode: 409,
      },
    });

    await expect(
      sendMagicLinkEmail({
        email: 'guest@example.com',
        continueUrl: 'https://eatthis.test/profile',
        appUrl: 'https://eatthis.test',
        locale: 'de',
        idempotencyKey: 'stripe-guest-magic-link/cs_test',
      })
    ).resolves.toEqual({ ok: true });
  });
});

describe('sendMagicLinkEmail Sprache', () => {
  /* Die Sprache der Mail kommt aus der Seite, auf der angefordert wurde. Die
     Seite, auf der der Link landet, traegt ihre Sprache im Pfad. */
  it('waehlt den EN-Betreff und haengt keinen lang-Traeger an', async () => {
    await sendMagicLinkEmail({
      email: 'guest@example.com',
      continueUrl: 'https://eatthis.test/en/map?r=x',
      appUrl: 'https://eatthis.test',
      locale: 'en',
    });
    const url = new URL(mocks.generateLink.mock.calls[0][1].url);
    expect(url.toString()).toBe('https://eatthis.test/en/map?r=x');
    expect(mocks.send).toHaveBeenCalledWith(
      expect.objectContaining({ subject: 'login-en' }),
      undefined
    );
  });
});

describe('landingLink', () => {
  const OOB =
    '?mode=signIn&oobCode=abc123&apiKey=k&continueUrl=https%3A%2F%2Fstaging.example%2Fmap%3Fr%3Dspot&lang=de';

  it('landet auf der Zielseite selbst, mit Code ohne Adresse', () => {
    /* Der Firebase-Default-Handler (…firebaseapp.com/__/auth/action) leitet
       stumm weiter, ohne je jemanden anzumelden. Der Host gehört deshalb der
       Continue-URL. */
    const out = new URL(
      landingLink(
        `https://eat-this-staging-8a13b.firebaseapp.com/__/auth/action${OOB}`,
        'https://staging.example/map?r=spot&starter=me-1&e=attacker%40example.com'
      )
    );
    expect(out.origin).toBe('https://staging.example');
    expect(out.pathname).toBe('/map');
    expect(out.searchParams.get('r')).toBe('spot');
    expect(out.searchParams.get('starter')).toBe('me-1');
    expect(out.searchParams.get('mode')).toBe('signIn');
    expect(out.searchParams.get('oobCode')).toBe('abc123');
    expect(out.searchParams.get('apiKey')).toBe('k');
    expect(out.searchParams.has('e')).toBe(false);
  });

  it('laesst continueUrl und Firebases lang weg', () => {
    const out = new URL(
      landingLink(`https://x.firebaseapp.com/__/auth/action${OOB}`, 'https://staging.example/')
    );
    expect(out.searchParams.has('continueUrl')).toBe(false);
    expect(out.searchParams.has('lang')).toBe(false);
  });

  it('schickt lieber den unveraenderten Link als gar keine Mail', () => {
    const raw = `https://x.firebaseapp.com/__/auth/action${OOB}`;
    expect(landingLink(raw, '/map')).toBe(raw);
  });
});

describe('firebaseContinueUrl', () => {
  it('lets Firebase generate links for a phone on the LAN through localhost', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(firebaseContinueUrl('http://192.168.178.49:3000/profile?x=1')).toBe(
      'http://localhost:3000/profile?x=1'
    );
    expect(firebaseContinueUrl('http://10.0.0.7:3000/')).toBe('http://localhost:3000/');
    expect(firebaseContinueUrl('http://172.20.1.2:3000/')).toBe('http://localhost:3000/');
  });

  it('leaves every other address alone', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(firebaseContinueUrl('http://localhost:3000/')).toBe('http://localhost:3000/');
    expect(firebaseContinueUrl('https://www.eatthisdot.com/')).toBe('https://www.eatthisdot.com/');
    expect(firebaseContinueUrl('http://172.32.0.1:3000/')).toBe('http://172.32.0.1:3000/');
    expect(firebaseContinueUrl('kein url')).toBe('kein url');
  });

  it('never rewrites anything in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(firebaseContinueUrl('http://192.168.178.49:3000/')).toBe('http://192.168.178.49:3000/');
  });

  it('generates the link for localhost but lands on the LAN address', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    mocks.generateLink.mockResolvedValue(
      'https://www.eatthisdot.com/welcome?apiKey=k&mode=signIn&oobCode=abc&continueUrl=x'
    );

    const result = await sendMagicLinkEmail({
      email: 'a@b.c',
      continueUrl: 'http://192.168.178.49:3000/',
      appUrl: 'https://www.eatthisdot.com',
      locale: 'de',
    });

    expect(result).toEqual({ ok: true });
    expect(mocks.generateLink).toHaveBeenCalledWith('a@b.c', {
      url: 'http://localhost:3000/',
      handleCodeInApp: true,
    });
  });
});
