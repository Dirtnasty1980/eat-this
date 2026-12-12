'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useIsPresent, useReducedMotion } from 'framer-motion';
import { useLocale } from 'next-intl';
import type { RestaurantGalleryImage } from '@/lib/map/useRestaurantDetail';
import { restoreStyle, snapshotStyle } from '@/lib/dom/styleSnapshot';
import { safeHttpUrl } from '@/lib/safeHttpUrl';
import { shownPhotoCredit } from '@/app/components/PhotoCredit';
import { sanityImageSize, sanitySrcSet } from '@/lib/sanity-image-presets';
import styles from './RestaurantGalleryLightbox.module.css';
import ZoomCurtain from './ZoomCurtain';

interface Props {
  images: RestaurantGalleryImage[];
  // null = closed; a number opens the viewer at that index.
  startIndex: number | null;
  onClose: () => void;
  restaurantName: string;
}

function PhotoCredit({ image }: { image: RestaurantGalleryImage }) {
  const credit = shownPhotoCredit(image.credit);
  if (!credit) return null;
  const prefix = credit.match(/^(?:Foto|Photo):\s*/i)?.[0] ?? '';
  const name = credit.slice(prefix.length);
  const href = safeHttpUrl(image.creditUrl);

  return (
    <div className={styles.galleryLbCredit}>
      {prefix}
      {href && name ? (
        <a href={href} target="_blank" rel="noopener noreferrer">{name}</a>
      ) : name}
    </div>
  );
}

// Flat, swipeable photo viewer for the restaurant gallery. Unlike the
// must-eat lightbox (a 3D-tilt "playing card"), this is a plain image you
// page through — touch-swipe, arrow keys, or the thumbnail strip.
function Viewer({
  images,
  startIndex,
  onClose,
  restaurantName,
}: {
  images: RestaurantGalleryImage[];
  startIndex: number;
  onClose: () => void;
  restaurantName: string;
}) {
  const count = images.length;
  const english = useLocale() === 'en';
  const reducedMotion = useReducedMotion();
  const photoLabel = (index: number) =>
    english ? `Photo ${index + 1} of ${count}` : `Foto ${index + 1} von ${count}`;
  /* Beim Schließen blendet der Vorhang 200 ms aus (ZoomCurtain). Foto,
     Schließen und Blättern gehen sofort, nur der Vorhang läuft aus: Sonst
     stünde das X in der Zeit sichtbar neben dem Burger, das Foto frei über der
     Seite. */
  const leaving = !useIsPresent();
  const [page, setPage] = useState(startIndex);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const trackWidthRef = useRef(0);
  const dismissTouchRef = useRef<{ x: number; y: number; axis: 'x' | 'y' | null } | null>(null);
  const pageRef = useRef(startIndex);
  pageRef.current = page;

  // Vor dem ersten Paint aufs angetippte Foto stellen, sonst blitzt Foto 1 auf.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    trackWidthRef.current = track.clientWidth;
    track.scrollLeft = startIndex * track.clientWidth;
    // Auch nach Drehen des Telefons bleibt das ausgewählte Foto eingerastet.
    const observer = new ResizeObserver(() => {
      trackWidthRef.current = track.clientWidth;
      track.scrollTo({ left: pageRef.current * track.clientWidth, behavior: 'instant' });
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [startIndex]);

  const goTo = useCallback(
    (next: number) => {
      const track = trackRef.current;
      if (!track) return;
      if (next < 0 || next >= count) return;
      track.scrollTo({
        left: next * track.clientWidth,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      });
    },
    [count]
  );

  const go = useCallback((direction: number) => goTo(pageRef.current + direction), [goTo]);

  useEffect(() => {
    const strip = thumbsRef.current;
    const selected = strip?.children[page] as HTMLElement | undefined;
    if (!strip || !selected) return;
    const left = selected.offsetLeft - strip.offsetLeft;
    if (left < strip.scrollLeft || left + selected.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({
        left: left - (strip.clientWidth - selected.offsetWidth) / 2,
        behavior: 'instant',
      });
    }
  }, [page]);

  // Safari's browser chrome follows the gallery ground, including rotation.
  useLayoutEffect(() => {
    const elements = [document.documentElement, document.body];
    const snapshots = elements.map(element => ({
      element,
      background: snapshotStyle(element.style, 'background-color'),
      scheme: snapshotStyle(element.style, 'color-scheme'),
    }));
    const existing = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const metas = existing.length ? existing : [document.createElement('meta')];
    const contents = metas.map(meta => meta.getAttribute('content'));
    if (!existing.length) {
      metas[0].name = 'theme-color';
      document.head.appendChild(metas[0]);
    }
    for (const element of elements) {
      element.style.setProperty('background-color', '#000', 'important');
      element.style.setProperty('color-scheme', 'dark', 'important');
    }
    for (const meta of metas) meta.content = '#000000';
    document.documentElement.setAttribute('data-photo-gallery', '');
    return () => {
      document.documentElement.removeAttribute('data-photo-gallery');
      for (const { element, background, scheme } of snapshots) {
        restoreStyle(element.style, 'background-color', background);
        restoreStyle(element.style, 'color-scheme', scheme);
      }
      metas.forEach((meta, index) => {
        if (!existing.length) meta.remove();
        else if (contents[index] === null) meta.removeAttribute('content');
        else meta.setAttribute('content', contents[index]!);
      });
    };
  }, []);

  // Lock body scroll while open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus({ preventScroll: true });
    return () => previousFocus?.focus({ preventScroll: true });
  }, []);

  // Escape closes; arrows page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        go(e.key === 'ArrowLeft' ? -1 : 1);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, go]);

  return (
    <motion.div
      ref={dialogRef}
      className={styles.galleryLb}
      data-leaving={leaving ? '' : undefined}
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const focusable = Array.from(
          dialogRef.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          ) ?? []
        ).filter((element) =>
          element.tabIndex >= 0 && !element.closest('[inert]') && element.getClientRects().length > 0
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${restaurantName} – ${english ? 'Photo gallery' : 'Fotogalerie'}`}
    >
      <ZoomCurtain className={styles.galleryLbCurtain} fade={!reducedMotion} />

      <span className={styles.galleryLbAnnouncement} role="status" aria-live="polite" aria-atomic="true">
        {photoLabel(page)}
      </span>
      <button
        ref={closeRef}
        type="button"
        className={styles.galleryLbClose}
        aria-label={english ? 'Close gallery' : 'Galerie schließen'}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>

      {/* Ein echter Scroll-Container statt framer-`drag`: Das Foto folgt dem
          Finger 1:1, das Nachbarfoto zieht sichtbar mit herein, und
          `scroll-snap-stop: always` rastet pro Wisch genau ein Foto weiter, wie
          bei Instagram. Mit `dragElastic` ginge nur ein Bruchteil des
          Fingerwegs mit, das Bild klebte. Der horizontale Wisch erzeugt keinen
          Klick; nur ein eigener Wisch nach unten schließt die Galerie. */}
      <div
        ref={trackRef}
        className={styles.galleryLbStage}
        role="region"
        aria-label={english ? 'Browse photos' : 'Fotos durchblättern'}
        tabIndex={0}
        onTouchStart={(event) => {
          const touch = event.touches[0];
          dismissTouchRef.current = event.touches.length === 1 && !(event.target as Element).closest('a, button')
            ? { x: touch.clientX, y: touch.clientY, axis: null }
            : null;
        }}
        onTouchMove={(event) => {
          const start = dismissTouchRef.current;
          if (!start) return;
          if (event.touches.length !== 1) {
            dismissTouchRef.current = null;
            return;
          }
          const dx = Math.abs(event.touches[0].clientX - start.x);
          const dy = Math.abs(event.touches[0].clientY - start.y);
          // Ein begonnener Foto-Wechsel bleibt horizontal, auch wenn der
          // Finger am Ende abbiegt. Zwei Finger bleiben dem Browser-Zoom.
          if (!start.axis && Math.max(dx, dy) > 10) start.axis = dx > dy ? 'x' : 'y';
        }}
        onTouchEnd={(event) => {
          const start = dismissTouchRef.current;
          dismissTouchRef.current = null;
          if (!start || start.axis !== 'y' || event.touches.length) return;
          const touch = event.changedTouches[0];
          const dx = Math.abs(touch.clientX - start.x);
          const dy = touch.clientY - start.y;
          if (dy >= 72 && dy > dx * 1.5) onClose();
        }}
        onTouchCancel={() => { dismissTouchRef.current = null; }}
        onScroll={(event) => {
          const track = event.currentTarget;
          if (!track.clientWidth || track.clientWidth !== trackWidthRef.current) return;
          const next = Math.round(track.scrollLeft / track.clientWidth);
          setPage(Math.max(0, Math.min(count - 1, next)));
        }}
      >
        {images.map((img, index) => {
          const near = Math.abs(index - page) <= 1;
          const size = sanityImageSize(img.full);
          return (
            <div
              key={img._key}
              className={styles.galleryLbSlide}
              aria-hidden={index !== page || undefined}
              inert={index !== page}
            >
              <div
                className={styles.galleryLbMedia}
                style={{ '--gallery-ratio': size ? size.width / size.height : 1 } as CSSProperties}
                onClick={(e) => e.stopPropagation()}
              >
                <img
                  src={img.full}
                  srcSet={sanitySrcSet(img.full, [640, 960, 1280, 1600, 2400, 3200])}
                  sizes="100vw"
                  alt={img.alt ?? restaurantName}
                  className={styles.galleryLbImg}
                  width={size?.width}
                  height={size?.height}
                  draggable={false}
                  loading={near ? 'eager' : 'lazy'}
                  decoding="async"
                  fetchPriority={index === page ? 'high' : 'auto'}
                />
                <PhotoCredit image={img} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Echte kleine Galerie-Bilder; der Streifen scrollt unabhängig vom Foto. */}
      {count > 1 && (
        <div
          ref={thumbsRef}
          className={styles.galleryLbThumbnails}
          role="group"
          aria-label={english ? 'Choose photo' : 'Foto auswählen'}
          onClick={(event) => event.stopPropagation()}
        >
          {images.map((img, index) => (
            <button
              key={img._key}
              type="button"
              className={styles.galleryLbThumbnail}
              aria-label={photoLabel(index)}
              aria-pressed={index === page}
              onClick={() => goTo(index)}
            >
              <img src={img.thumb} alt="" width={80} height={80} draggable={false} decoding="async" />
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
}

export default function RestaurantGalleryLightbox({
  images,
  startIndex,
  onClose,
  restaurantName,
}: Props) {
  return createPortal(
    <AnimatePresence>
      {startIndex !== null && images[startIndex] && (
        <Viewer
          key="gallery-lightbox"
          images={images}
          startIndex={startIndex}
          onClose={onClose}
          restaurantName={restaurantName}
        />
      )}
    </AnimatePresence>,
    document.body
  );
}
