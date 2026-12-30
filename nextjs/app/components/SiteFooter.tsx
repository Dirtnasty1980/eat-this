'use client';

import { BRAND_WORDMARK } from '@/lib/constants';
import Image from '@/app/components/SiteImage';
import { useTranslation } from '@/lib/i18n';
import { Link } from '@/i18n/navigation';
import styles from './SiteFooter.module.css';
import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/guestCardShake';
import BrandSlogan from './BrandSlogan';
import PaperPhoto from './PaperPhoto';
import { ThemeSwitch } from './ThemeSwitch';

export default function SiteFooter({ home = false }: { home?: boolean }) {
  const { t, lang, setLang } = useTranslation();
  const de = lang === 'de';
  const logoAnimation = useRef<Animation | null>(null);
  useEffect(() => () => logoAnimation.current?.cancel(), []);
  const aboutLink = (
    <Link href="/about" className={styles.legalLink}>
      {t('footer.about')}
    </Link>
  );
  const contactLink = (
    <Link href="/contact" className={styles.legalLink}>
      {t('footer.contact')}
    </Link>
  );
  return (
    <footer
      className={home ? `${styles.footer} ${styles.home}` : styles.footer}
      id={home ? 'hub-footer' : undefined}
      data-site-footer
      role="contentinfo"
      aria-label="Site footer"
    >
      {!home && <PaperPhoto />}
      <div className={styles.top}>
        <div className={styles.brand}>
          <h2 className={styles.mega} aria-label="Eat This">
            <Link
              href="/"
              className={styles.homeLink}
              draggable={home ? false : undefined}
              aria-label={de ? 'Eat This — Zur Startseite' : 'Eat This — Back to home'}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                  return;
                }
                // Auch auf der Startseite beginnt ein Klick wieder oben mit dem Intro.
                event.preventDefault();
                if (logoAnimation.current?.playState === 'running') return;
                const link = event.currentTarget;
                const href = link.href;
                if (home || prefersReducedMotion() || !link.animate) {
                  window.location.assign(href);
                  return;
                }
                logoAnimation.current = link.animate([
                  { transform: 'scale(1) rotate(0deg)' },
                  { transform: 'scale(.9) rotate(-3deg)', offset: .4 },
                  { transform: 'scale(1.04) rotate(1deg)', offset: .8 },
                  { transform: 'scale(1) rotate(0deg)' },
                ], { duration: 240, easing: 'ease-out' });
                void logoAnimation.current.finished.then(() => window.location.assign(href)).catch(() => {});
              }}
            >
              <Image
                {...BRAND_WORDMARK}
                alt="Eat This"
                sizes={home ? '(min-width: 900px) min(34vw, 460px), min(88vw, 360px)' : '(min-width: 768px) 420px, 238px'}
                loading="lazy"
                decoding="async"
                className={styles.megaImg}
              />
            </Link>
          </h2>
          <p className={styles.tagline}>
            <span className={styles.accessible}>We tell you what to eat</span>
            <BrandSlogan />
          </p>
        </div>
      </div>

      <div className={styles.links}>
        {home && aboutLink}
        <a
          href="https://www.instagram.com/eatthisdotcom/"
          target="_blank"
          rel="noopener noreferrer"
          className={styles.socialLink}
          aria-label={de ? 'Eat This auf Instagram' : 'Eat This on Instagram'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4.2" />
            <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
          </svg>
        </a>
        {home && contactLink}
      </div>

      <nav className={styles.legal} aria-label={de ? 'Rechtliches' : 'Legal'}>
        {!home && aboutLink}
        {!home && contactLink}
        <Link href="/impressum" className={styles.legalLink}>
          {t('footer.impressum')}
        </Link>
        <Link href="/datenschutz" className={styles.legalLink}>
          {t('footer.datenschutz')}
        </Link>
        <Link href="/widerruf" className={styles.legalLink}>
          {de ? 'Vertrag widerrufen' : 'Withdraw from a contract'}
        </Link>
        <Link href="/agb" className={styles.legalLink}>
          {t('footer.agb')}
        </Link>
      </nav>

      {/* Sprache und Hell/Dunkel in einer Zeile, wie im Menü. */}
      <div className={styles.prefs}>
        <div className={styles.lang} role="group" aria-label="Language / Sprache">
          <button
            type="button"
            className={`${styles.langBtn} ${lang === 'de' ? styles.langBtnActive : ''}`}
            onClick={() => setLang('de')}
            aria-label="DE — Deutsch"
            aria-pressed={lang === 'de'}
          >
            DE
          </button>
          <span className={styles.langSep}>·</span>
          <button
            type="button"
            className={`${styles.langBtn} ${lang === 'en' ? styles.langBtnActive : ''}`}
            onClick={() => setLang('en')}
            aria-label="EN — English"
            aria-pressed={lang === 'en'}
          >
            EN
          </button>
        </div>
        {!home && <span className={styles.prefsSep} aria-hidden="true" />}
        <div className={styles.lang} role="group" aria-label={de ? 'Darstellung' : 'Appearance'}>
          <ThemeSwitch de={de} className={styles.themeBtn} />
        </div>
      </div>

      <div className={styles.meta}>
        <span className={styles.copy}>{t('footer.copyright')}</span>
      </div>
    </footer>
  );
}
