'use client';

import { useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useTranslation } from '@/lib/i18n';
import { setTheme, subscribeTheme, themePreference, type ThemePreference } from '@/lib/theme';
import { ThemeIcon } from '../ThemeSwitch';
import faq from '../HubFaq.module.css';
import styles from './Profile.module.css';

const supportEmail = 'hello@eatthisdot.com';
const supportLink = (subject?: string) =>
  `mailto:${supportEmail}${subject ? '?subject=' + encodeURIComponent(subject) : ''}`;

const actionClass = 'et-btn et-btn-fit';

const icons = {
  check: <path d="m4 12 5 5L20 6" />,
  mail: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m3 6 9 7 9-7" />
    </>
  ),
};

function SettingIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}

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
        <div className={styles.preferences}>
          <div role="group" aria-labelledby="profile-theme">
            <h3 id="profile-theme">{t('accountTheme')}</h3>
            <div className={styles.preference}>
              {(['light', 'dark', 'system'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className="et-btn et-btn-choice et-btn-stacked"
                  aria-pressed={theme === id}
                  onClick={() => setTheme(id)}
                >
                  <ThemeIcon mode={id} />
                  {themes[id]}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-labelledby="profile-language">
            <h3 id="profile-language">{t('accountLanguage')}</h3>
            <div className={styles.preference}>
              {(['de', 'en'] as const).map((id) => (
                <button
                  key={id}
                  lang={id}
                  type="button"
                  className="et-btn et-btn-choice"
                  aria-pressed={lang === id}
                  onClick={() => setLang(id)}
                >
                  {lang === id && <SettingIcon name="check" />}
                  {languages[id]}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className={styles.disclosures}>
          <details className={faq.item} name="profile-settings">
            <summary className="et-btn et-btn-disclosure">{t('accountLogin')}</summary>
            <div className={styles.loginSettings}>
              {email && (
                <div className={styles.accountField}>
                  <h3 className={styles.accountLabel}>{t('fieldEmail')}</h3>
                  <p className={styles.accountValue}>{email}</p>
                </div>
              )}
              <div className={styles.settingActions}>
                <button
                  type="button"
                  className={actionClass}
                  disabled={signingOut}
                  aria-busy={signingOut}
                  onClick={signOut}
                >
                  {t('signOut')}
                </button>
                <a className={actionClass} href={supportLink(t('accountDelete'))}>
                  {t('accountDelete')}
                </a>
              </div>
              {failed && (
                <p className={styles.formError} role="alert">
                  {auth('errGeneric')}
                </p>
              )}
            </div>
          </details>
          <details className={faq.item} name="profile-settings">
            <summary className="et-btn et-btn-disclosure">{t('accountHelp')}</summary>
            <div className={styles.settingActions}>
              <a className={actionClass} href={supportLink()}>
                <SettingIcon name="mail" />
                {supportEmail}
              </a>
              <a className={actionClass} href={supportLink(t('accountIssue'))}>
                {t('accountIssue')}
              </a>
            </div>
          </details>
          <details className={faq.item} name="profile-settings">
            <summary className="et-btn et-btn-disclosure">{t('accountLegal')}</summary>
            <div className={styles.settingActions}>
              <Link className={actionClass} href="/datenschutz">
                {footer('datenschutz')}
              </Link>
              <Link className={actionClass} href="/agb">
                {footer('agb')}
              </Link>
              <Link className={actionClass} href="/impressum">
                {footer('impressum')}
              </Link>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}
