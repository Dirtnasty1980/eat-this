import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import { PROFILE_TABS } from '@/app/components/profile/ProfileNavigation';
import { translations, type Lang } from '@/lib/i18n/translations';

/**
 * Schlüssel, die im Code erst zur Laufzeit zusammengesetzt werden.
 *
 * `t(\`avatarChoice${c}\`)` steht in keiner Suche nach `avatarChoice1`, kein
 * Compiler und kein Linter sieht die Verbindung. Werden solche Schlüssel
 * gelöscht, wird nichts rot, und im Profil stehen die Schlüssel selbst statt
 * „Spot Scout“. Zusammengesetzte Schlüssel brauchen deshalb eine Liste, die
 * jemand pflegt: diese hier.
 */
const avatarKeys = ['avatarChoice1', 'avatarChoice2', 'avatarChoice3'];
const profileKeys = [...avatarKeys, ...PROFILE_TABS.map((id) => `tab_${id}`)];

function translator(lang: Lang, namespace: string) {
  return createTranslator({
    locale: lang,
    namespace,
    messages: translations[lang] as unknown as Record<string, unknown>,
    // Wie in i18n/request.ts: fehlt der Text, kommt der Pfad zurück.
    getMessageFallback: ({ key, namespace: ns }) => (ns ? `${ns}.${key}` : key),
    onError: () => {},
  });
}

describe('zusammengesetzte Übersetzungsschlüssel', () => {
  for (const lang of ['de', 'en'] as const) {
    it(`Profil liefert in ${lang} echten Text für Avatare und Tabs`, () => {
      const t = translator(lang, 'profile');
      for (const key of profileKeys) {
        const text = t(key as never);
        expect(text.trim(), key).not.toBe('');
        expect(text, key).not.toContain(key);
      }
    });
  }

  it('gibt den drei Avataren verschiedene Namen', () => {
    // Drei Karten mit demselben Namen wären ein Fehler eigener Art.
    const t = translator('de', 'profile');
    const namen = avatarKeys.map((key) => t(key as never));
    expect(new Set(namen).size).toBe(namen.length);
  });
});
