'use client';

import { useEffect, useRef, useState } from 'react';
import { optimizedImageSrc } from '@/lib/optimizedImage';
import PreviewImage from './PreviewImage';
import MapIntentLink from './MapIntentLink';
import styles from './MapDemo.module.css';
import phoneStyles from './PhoneDisplay.module.css';
import PhoneDisplay from './PhoneDisplay';

export default function MapDemo({ locale }: { locale: 'de' | 'en' }) {
  const de = locale === 'de';
  const video = useRef<HTMLVideoElement>(null);
  const [presented, setPresented] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [inView, setInView] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const base = `/pics/home-map/map-demo-kitten-deli-bar-basta-${locale}`;

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setEnabled(!motion.matches);
    updateMotion();
    motion.addEventListener('change', updateMotion);
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.intersectionRatio >= .35);
    }, { threshold: .35 });
    observer.observe(player);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', updateMotion);
    };
  }, [locale]);

  useEffect(() => {
    const player = video.current;
    if (!player || failed) return;
    if (!enabled || !inView) {
      player.pause();
      return;
    }
    if (!player.hasAttribute('src')) player.src = `${base}.mp4`;
    player.play().catch(error => {
      if (error.name !== 'AbortError') setEnabled(false);
    });
  }, [base, enabled, failed, inView]);

  // WebKit entfernt das native Poster schon beim Start des Downloads.
  // Die Karte bleibt bis zum ersten dargestellten Bild über dem Video, auch beim Autostart.
  useEffect(() => {
    const player = video.current;
    if (!player || !playing || presented) return;
    const reveal = () => setPresented(true);
    if (typeof player.requestVideoFrameCallback === 'function') {
      const frame = player.requestVideoFrameCallback(reveal);
      return () => player.cancelVideoFrameCallback(frame);
    }
    player.addEventListener('timeupdate', reveal, { once: true });
    return () => player.removeEventListener('timeupdate', reveal);
  }, [playing, presented]);

  const togglePlayback = () => {
    const player = video.current;
    if (!player) return;
    if (playing) {
      setEnabled(false);
      player.pause();
    } else if (enabled && inView) {
      // A browser may suspend playback independently, for example in low power mode.
      player.play().catch(() => setEnabled(false));
    } else {
      setEnabled(true);
    }
  };

  const toggleLabel = playing
    ? (de ? 'Video pausieren' : 'Pause video')
    : (de ? 'Video abspielen' : 'Play video');

  return (
    <div className={styles.player}>
      <MapIntentLink
        href="/map"
        className={phoneStyles.phone}
        aria-label={de ? 'Food Map öffnen' : 'Open the food map'}
        aria-description={de
          ? 'Die Vorschau zeigt Kitten Deli und Bar Basta auf der Berliner Food Map sowie die Must-Eat-Karten für Sabich, Croissant und ODB Sandwich.'
          : 'The preview shows Kitten Deli and Bar Basta on the Berlin food map, plus the Must Eat cards for Sabich, Croissant and ODB Sandwich.'}
      >
        <PhoneDisplay>
          <div className={styles.screen}>
            <video
              key={locale}
              ref={video}
              width={640}
              height={1300}
              aria-hidden="true"
              preload="none"
              muted
              playsInline
              loop
              onPlaying={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onError={() => setFailed(true)}
            />
            <PreviewImage
              src={`${base}.webp`}
              previewSrc={optimizedImageSrc(`${base}.webp`, 128)}
              alt=""
              hidden={presented && !failed}
            />
          </div>
        </PhoneDisplay>
      </MapIntentLink>
      <div className={styles.controls}>
        {!failed && (
          <button type="button" className={styles.pause} aria-label={toggleLabel} onClick={togglePlayback}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d={playing ? 'M3 2h3.5v12H3zm6.5 0H13v12H9.5z' : 'M3 1.5 14 8 3 14.5Z'} />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
