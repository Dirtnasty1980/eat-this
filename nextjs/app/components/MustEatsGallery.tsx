'use client';

import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { prefersReducedMotion } from '@/lib/guestCardShake';
import { spotNameWithoutDistrict } from '@/lib/home/spotNameWithoutDistrict';
import { useTranslation } from '@/lib/i18n';
import { cardNumber, sortByCardNumber } from '@/lib/map/cardOrder';
import type { InitialMustEatsData } from '@/lib/map/initial-surface-data';
import { mustEatMapHref } from '@/lib/map/mustEatMapHref';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';
import { useVisibleMustEats } from '@/lib/must-eat/useVisibleMustEats';
import { normalizeName } from '@/lib/normalizeName';
import type { MapMustEat } from '@/lib/types';
import MapIntentLink from './MapIntentLink';
import { MustEatZoomCard } from './MustEatCardZoom';
import styles from './MustEatsSection.module.css';

type ArtworkCard = MapMustEat & { image: string };

const SIZES = '(max-width: 599px) 46vw, (max-width: 959px) 30vw, (max-width: 1199px) 19vw, 14vw';
const INLINE = '(width < 960px), (height < 540px)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(INLINE);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function spotName(card: MapMustEat) {
  return spotNameWithoutDistrict(normalizeName(card.restaurant.name), card.restaurant.district);
}

function orderText(card: MapMustEat, de: boolean) {
  const tip = de ? card.orderTip : card.orderTipEn;
  const description = de ? card.description : card.descriptionEn;
  return tip?.trim() || description?.replace(/\s*\|\s*/g, '. ').trim();
}

// Karten haben am Rand einen einfarbigen Papierstreifen. Die Farbe kommt vom
// geladenen Original, auch wenn ein Motiv in Sanity ausgetauscht wird.
function samplePaper(img: HTMLImageElement) {
  if (!img.naturalWidth || new URL(img.currentSrc || img.src).origin !== location.origin) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(img, img.naturalWidth * .02, img.naturalHeight * .12,
    img.naturalWidth * .035, img.naturalHeight * .26, 0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r} ${g} ${b})`;
}

function Preview({ card, de, onClose, requested = false }: {
  card: ArtworkCard;
  de: boolean;
  onClose?: () => void;
  requested?: boolean;
}) {
  const detail = useRef<HTMLDivElement>(null);
  const inline = Boolean(onClose);
  // The initial desktop image can load before hydration. Only a new selection
  // needs the cached grid image while its larger candidate downloads.
  const [fullSize, setFullSize] = useState(!inline && !requested);
  const dish = normalizeName(card.dish ?? 'Must Eat');
  const src = card.image;
  const tip = orderText(card, de);
  useEffect(() => {
    if (!inline || !detail.current) return;
    const rect = detail.current.getBoundingClientRect();
    const frame = detail.current.closest('.app-pages');
    const scroller = frame && frame.scrollHeight > frame.clientHeight ? frame : window;
    const top = scroller instanceof Element ? scroller.getBoundingClientRect().top : 0;
    const delta = Math.min(rect.top - top - 12, Math.max(0, rect.bottom + 12 - window.innerHeight));
    if (delta) scroller.scrollBy({ top: delta, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  }, [card._id, inline]);

  return (
    <div ref={detail} className={styles.preview} data-preview="" aria-live="polite">
      <MustEatZoomCard
        card={card}
        imageUrl={src}
        imageAlt={dish}
        className={styles.zoom}
        aria-label={`${dish}, ${de ? 'Karte vergrößern' : 'enlarge card'}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={mustEatCardSrc(src, 720)}
          srcSet={mustEatCardSrcSet(src)}
          sizes={fullSize ? '(max-width: 959px) 240px, min(32vw, 46vh)' : SIZES}
          width={760}
          height={1044}
          alt={dish}
          loading={inline || requested ? 'eager' : 'lazy'}
          fetchPriority="high"
          onLoad={event => {
            setFullSize(true);
            const color = samplePaper(event.currentTarget);
            if (color) detail.current?.style.setProperty('--paper', color);
          }}
        />
      </MustEatZoomCard>
      <div className={styles.details}>
        <h2>{[spotName(card), card.restaurant.district].filter(Boolean).join(' · ')}</h2>
        {tip && <p data-order-tip="">{tip}</p>}
        {/\d/.test(card.price ?? '') && <strong>{card.price?.trim()}</strong>}
        <div className={styles.actions}>
          <MapIntentLink className="et-btn et-btn-lg" href={mustEatMapHref(card)}>
            {de ? 'Zum Spot' : 'View spot'}
          </MapIntentLink>
          {onClose && <button className="et-btn et-btn-text" type="button" onClick={onClose}>
            {de ? 'Schließen' : 'Close'}
          </button>}
        </div>
      </div>
    </div>
  );
}

interface Props {
  initialMapData: InitialMustEatsData;
  header: ReactNode;
}

export default function MustEatsGallery({ initialMapData, header }: Props) {
  const { lang } = useTranslation();
  const de = lang === 'de';
  const seed = useMemo(() => ({ ...initialMapData, restaurants: [], categories: [], totalCount: 0 }), [initialMapData]);
  const visible = useVisibleMustEats(seed);
  const cards = useMemo(() => {
    const ids = new Set(visible.revealedMustEatIds);
    return sortByCardNumber(visible.mustEats.filter(
      (card): card is ArtworkCard => ids.has(card._id) && Boolean(card.image)
    ));
  }, [visible.mustEats, visible.revealedMustEatIds]);
  const [choice, setChoice] = useState<string | null>(null);
  const inline = useSyncExternalStore(subscribe, () => window.matchMedia(INLINE).matches, () => false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  // Keine privaten Motive im State behalten. Kontowechsel und neue Freigaben
  // gelten auch in einer bereits geöffneten Vorschau.
  const selected = cards.find(m => m._id === choice) ?? (inline ? undefined : cards[0]);

  function select(card: ArtworkCard, button: HTMLButtonElement) {
    trigger.current = button;
    setChoice(inline && selected === card ? null : card._id);
  }

  function close() {
    setChoice(null);
    trigger.current?.focus();
  }

  return (
    <div className={styles.album}>
      <div className={styles.catalog}>
        {header}
        {cards.length === 0 ? <p>{de ? 'Derzeit sind keine Karten verfügbar.' : 'No cards available right now.'}</p> : (
          <section data-band="open">
            <h2 className={styles.accessible}>{de ? 'Karten' : 'Cards'}</h2>
            <ol className={styles.feature}>
              {cards.map((card, index) => {
                const no = cardNumber(card.order);
                const spot = spotName(card);
                const dish = normalizeName(card.dish ?? 'Must Eat');
                const active = selected === card;
                const tip = orderText(card, de);
                return (
                  <Fragment key={card._id}>
                    <li className={styles.featureItem}>
                      <button
                        type="button"
                        className={styles.card}
                        data-face="up"
                        data-selected={active || undefined}
                        aria-label={[no && `${de ? 'Nr.' : 'No.'} ${no}`, dish, spot].filter(Boolean).join(', ')}
                        aria-pressed={!inline ? active : undefined}
                        aria-expanded={inline ? active : undefined}
                        onClick={event => select(card, event.currentTarget)}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={mustEatCardSrc(card.image, 360)}
                          srcSet={mustEatCardSrcSet(card.image)}
                          sizes={SIZES}
                          alt={dish}
                          width={760}
                          height={1044}
                          loading="eager"
                          fetchPriority={index < 2 ? 'high' : 'auto'}
                          decoding="async"
                        />
                      </button>
                      <div className={styles.caption}>
                        <h3 className={styles.transcript}>{dish}</h3>
                        {card.restaurant.slug ? (
                          <Link href={`/restaurant/${card.restaurant.slug}`} prefetch={false}>{spot}</Link>
                        ) : <span>{spot}</span>}
                        {tip && <p className={styles.transcript} data-order-tip="">{tip}</p>}
                      </div>
                    </li>
                    {inline && active && (
                      <li className={styles.expanded} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
                        <Preview card={card} de={de} onClose={close} />
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ol>
          </section>
        )}
      </div>
      {!inline && selected && <Preview key={selected._id} card={selected} de={de} requested={choice === selected._id} />}
    </div>
  );
}
