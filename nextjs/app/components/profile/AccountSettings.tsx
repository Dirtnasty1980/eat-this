'use client';

import { useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useTranslation } from '@/lib/i18n';
import { setTheme, subscribeTheme, themePreference, type ThemePreference } from '@/lib/theme';
import faq from '../HubFaq.module.css';
import styles from './Profile.module.css';

const supportLink = (subject: string) =>
  `mailto:hello@eatthisdot.com?subject=${encodeURIComponent(subject)}`;

export default function AccountSettings({
  email,
  onSignOut,
}: {
  email: string | null;
  onSignOut: () => Promise<void>;
}) {
  const t = useTranslations('profile');
  const footer = useTranslations('footer');
  const auth = useTranslations('auth');
  const { lang, setLang } = useTranslation();
  const theme = useSyncExternalStore<ThemePreference>(
    subscribeTheme,
    themePreference,
    () => 'light'
  );
  const [signingOut, setSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);
  const themes = { light: t('accountLight'), dark: t('accountDark'), system: t('accountSystem') };
  const languages = { de: 'Deutsch', en: 'English' };

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setFailed(false);
    try {
      await onSignOut();
    } catch {
      setFailed(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <section className={styles.accountSettings} aria-labelledby="account-settings">
      <h2 className={styles.sectionTitle} id="account-settings">
        {t('accountSettings')}
      </h2>
      <div className={styles.accountOptions}>
        <div>
          <details className={faq.item} name="profile-settings">
            <summary className={faq.question}>{t('accountLogin')}</summary>
            <div className={styles.settingContent}>
              {email && (
                <div className={styles.accountField}>
                  <h3 className={styles.accountLabel}>{t('fieldEmail')}</h3>
                  <p className={styles.accountValue}>{email}</p>
                </div>
              )}
              <button
                type="button"
                className="et-btn et-btn-alt et-btn-sm"
                disabled={signingOut}
                aria-busy={signingOut}
                onClick={signOut}
              >
                {t('signOut')}
              </button>
              {failed && (
                <p className={styles.formError} role="alert">
                  {auth('errGeneric')}
                </p>
              )}
              <a href={supportLink(t('accountDelete'))}>{t('accountDelete')}</a>
            </div>
          </details>
          <details className={faq.item} name="profile-settings">
            <summary className={faq.question}>
              {t('accountTheme')}
              <span>{themes[theme]}</span>
            </summary>
            <div className={styles.preference} role="group" aria-label={t('accountTheme')}>
              {(['light', 'dark', 'system'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={theme === id ? 'et-btn et-btn-sm' : 'et-btn et-btn-sm et-btn-alt'}
                  aria-pressed={theme === id}
                  onClick={() => setTheme(id)}
                >
                  {themes[id]}
                </button>
              ))}
            </div>
          </details>
          <details className={faq.item} name="profile-settings">
            <summary className={faq.question}>
              {t('accountLanguage')}
              <span>{languages[lang]}</span>
            </summary>
            <div className={styles.preference} role="group" aria-label={t('accountLanguage')}>
              {(['de', 'en'] as const).map((id) => (
                <button
                  key={id}
                  lang={id}
                  type="button"
                  className={lang === id ? 'et-btn et-btn-sm' : 'et-btn et-btn-sm et-btn-alt'}
                  aria-pressed={lang === id}
                  onClick={() => setLang(id)}
                >
                  {languages[id]}
                </button>
              ))}
            </div>
          </details>
        </div>
        <div>
          <details className={faq.item} name="profile-settings">
            <summary className={faq.question}>{t('accountHelp')}</summary>
            <div className={styles.settingContent}>
              <Link href="/contact">{footer('contact')}</Link>
              <a href="mailto:hello@eatthisdot.com">hello@eatthisdot.com</a>
              <a href={supportLink(t('accountIssue'))}>{t('accountIssue')}</a>
            </div>
          </details>
          <details className={faq.item} name="profile-settings">
            <summary className={faq.question}>{t('accountLegal')}</summary>
            <div className={styles.settingContent}>
              <Link href="/datenschutz">{footer('datenschutz')}</Link>
              <Link href="/agb">{footer('agb')}</Link>
              <Link href="/impressum">{footer('impressum')}</Link>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}
