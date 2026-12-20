'use client';

import { useEffect, useState } from 'react';
import styles from './HubIssue.module.css';

export default function HubBackToTop({ locale }: { locale: 'de' | 'en' }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let previous = window.scrollY;
    function onScroll() {
      const current = window.scrollY;
      if (Math.abs(current - previous) < 12) return;
      setVisible(current > 2 * window.innerHeight && current < previous);
      previous = current;
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  function returnToTop() {
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }

  return visible ? (
    <button type="button" className={`et-btn et-btn-sm et-btn-square ${styles.backToTop}`} onClick={returnToTop}>
      {locale === 'de' ? 'Nach oben' : 'Back to top'}
    </button>
  ) : null;
}
