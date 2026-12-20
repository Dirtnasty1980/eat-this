'use client';

import { useEffect, useRef } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import styles from './BerlinMapContent.module.css';
import BerlinMapContent from './BerlinMapContent';
import { transitionToDistrictMap } from '@/lib/districtMapTransition';

export default function DistrictMapReturn({ locale, slug }: { locale: 'de' | 'en'; slug: string }) {
  const router = useRouter();
  const navigating = useRef(false);
  const de = locale === 'de';

  useEffect(() => {
    const restore = () => { navigating.current = false; };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  function openMap(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    event.preventDefault();
    if (navigating.current) return;
    navigating.current = true;
    router.prefetch('/bezirk');
    transitionToDistrictMap(() => router.push('/bezirk'));
  }

  return (
    <nav className="et-district-map" aria-label={de ? 'Zur Berlin-Karte' : 'Back to the Berlin map'}>
      <Link href="/bezirk" className={styles.link} onClick={openMap}>
        <BerlinMapContent returnToDistricts activeSlug={slug} label={de ? 'Alle Bezirke' : 'All districts'} />
      </Link>
    </nav>
  );
}
