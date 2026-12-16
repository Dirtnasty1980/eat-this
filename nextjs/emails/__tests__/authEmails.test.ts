import { describe, it, expect } from 'vitest';
import { renderEmail } from '../render';
import SignupEmail from '../SignupEmail';
import LoginEmail from '../LoginEmail';
import { ART, BRAND_FACE_AVAILABLE } from '../art.generated';
import { existsSync, statSync } from 'node:fs';
const magicLink = 'https://example.test/verify?oobCode=test-code&mode=signIn';
const appUrl = 'https://www.eatthisdot.com';
const variants = () =>
  Promise.all(
    ['de', 'en'].flatMap((locale) =>
      [SignupEmail, LoginEmail].map((component) =>
        renderEmail(component({ magicLink, appUrl, locale: locale as 'de' | 'en' }))
      )
    )
  );
describe('auth emails', () => {
  it('keeps the real sign-in link usable when images are blocked', async () => {
    for (const html of await variants()) {
      const cta = html.match(/<a[^>]*background-color:#cf3f2f[^>]*>[\s\S]*?<\/a>/i)?.[0];
      expect(cta).toBeTruthy();
      expect(cta).toContain('oobCode=test-code');
      expect(cta).toMatch(/alt="(Anmeldelink öffnen|Open sign-in link)"/);
      expect(html).toMatch(/>Anmeldelink öffnen<|>Open sign-in link</);
      expect(html).toContain(html.includes('lang="en"') ? 'one hour' : 'eine Stunde');
      for (const img of html.match(/<img[^>]*>/g) ?? []) {
        expect(img).toMatch(/alt="[^"]+"/);
        expect(img).toContain(cta?.includes(img) ? 'color:#ffffff' : 'color:#15120e');
        expect(img).not.toMatch(/\sheight="/);
        expect(img).toMatch(/\swidth="\d+"/);
      }
    }
  });
  it('renders every design asset locally with the real brand face', () => {
    expect(BRAND_FACE_AVAILABLE).toBe(true);
    for (const art of Object.values(ART))
      expect(existsSync(`public/pics/email/${art.file}`)).toBe(true);
  });
  it('keeps the artwork light enough for mobile data', () => {
    for (const art of Object.values(ART))
      expect(statSync(`public/pics/email/${art.file}`).size, art.file).toBeLessThan(300_000);
  });
  it('uses PNG and JPEG only, safe mail markup and versioned artwork in DE and EN', async () => {
    for (const html of await variants()) {
      expect(html).not.toContain('mail-paper');
      expect(html).not.toMatch(/bis zu 20|up to 20|gratis|kostenlos|\bfree\b/i);
      expect(html).not.toMatch(
        /\.webp|@font-face|position\s*:|(?<![a-z-])transform\s*:|box-shadow\s*:|\/api\/email\//i
      );
      for (const src of html.match(/src="[^"]*\/pics\/email\/[^"]*"/g) ?? [])
        expect(src).toMatch(/\?v=[a-z0-9]+"/);
      expect(Buffer.byteLength(html)).toBeLessThan(100_000);
    }
  });
  it('keeps signup and login distinct, with phone-specific compositions', async () => {
    const [signup, login, enSignup, enLogin] = await variants();
    expect(signup).toContain('20 zusätzliche Must Eats');
    expect(signup).toContain('spot-heading.jpg');
    expect(signup).toContain('Dein Starter Pack wartet.');
    expect(signup).toContain('/pics/email/spots/');
    expect(signup).toContain('/map?r=');
    expect(signup).toContain('intro-signup-mobile.jpg');
    expect(login).not.toContain('/pics/email/spots/');
    expect(login).not.toContain('20 zusätzliche');
    expect(login).toContain('Dein Login-Link.');
    expect(enSignup).toContain('20 additional Must Eats');
    expect(enSignup).toContain('alt="Open sign-in link"');
    expect(enLogin).toContain('alt="Open sign-in link"');
    for (const html of [enSignup, enLogin]) {
      expect(html).toContain('lang="en"');
      expect(html).not.toMatch(/Anmelden|Anmeldelink|Datenschutz|Stunde/);
      expect(html).toContain('/en/datenschutz');
    }
  });
});
