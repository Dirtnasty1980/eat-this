'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import LazyMustEatImageLightbox from '@/app/components/map/LazyMustEatImageLightbox';
import MapIntentLink from '@/app/components/MapIntentLink';
import type { MapMustEat } from '@/lib/types';
import AlbumBook from './AlbumBook';
import { buildAlbum, type AlbumSlot } from '@/lib/profile/mustEatAlbum';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';
import styles from './ProfileAlbum.module.css';

const CARD_BACK_THUMB = '/pics/card-back-360.webp?v=20261104';
const CARD_BACK = '/pics/card-back.webp?v=20261028';
const GRID_SIZES = 'auto, (max-width: 480px) 48vw, 249px';

interface Props {
  mustEats: MapMustEat[];
  faceUpIds: Set<string>;
  coverFaces?: (string | null)[];
  /** Der Bezirk eines Platzes, wie ihn die Seite zählt. Ohne: das freie
   *  `district` des Lokals. */
  groupOf?: (m: MapMustEat) => string;
  name: string;
  countReady: boolean;
}

export default function ProfileAlbum({
  mustEats,
  faceUpIds,
  coverFaces,
  groupOf,
  name,
  countReady,
}: Props) {
  const t = useTranslations('profile');
  const { slots, groups } = useMemo(
    () => buildAlbum(mustEats, faceUpIds, groupOf),
    [mustEats, faceUpIds, groupOf]
  );
  const collected = slots.filter((slot) => slot.collected && slot.mustEat?.image);
  const [collection, setCollection] = useState(false);
  const [expanded, setExpanded] = useState<{
    imageUrl: string;
    placeholderUrl: string | null;
    alt: string;
    rect: DOMRect;
    id: string;
    open: boolean;
    archived: boolean;
  } | null>(null);
  // Hide the origin card while its zoomed clone is on screen; reveal it again in
  // onExitComplete (same frame the fly-back clone unmounts) so there's no blink.
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const handleOpenReady = useCallback(() => {
    const current = expandedRef.current;
    if (current) setHiddenId(current.id);
  }, []);
  const handleExitComplete = () => {
    if (!expandedRef.current) setHiddenId(null);
  };

  const openZoom = (slot: AlbumSlot, element: HTMLElement) => {
    const open = slot.collected && !!slot.mustEat?.image;
    setExpanded({
      imageUrl: (open && slot.mustEat?.image) || CARD_BACK,
      /* Das Raster laedt nur Daumennaegel — der Zoom fliegt
         mit dem, was schon auf dem Schirm liegt, und holt
         das Original nach. */
      placeholderUrl: element.querySelector('img')?.currentSrc || null,
      alt: open ? (slot.mustEat?.dish ?? '') : t('albumCoveredCard'),
      rect: element.getBoundingClientRect(),
      id: slot.id,
      open,
      archived: slot.mustEat?.archived === true,
    });
  };

  const renderSlot = (slot: AlbumSlot) => {
    const open = slot.collected && !!slot.mustEat?.image;
    const label = open ? slot.mustEat?.dish || t('albumCard') : t('albumCoveredCard');
    return (
      <button
        key={slot.id}
        type="button"
        aria-label={label}
        className={styles.slot}
        style={{ visibility: hiddenId === slot.id ? 'hidden' : undefined }}
        onClick={(e) => openZoom(slot, e.currentTarget)}
      >
        {open && slot.mustEat?.image ? (
          <>
            {/* The protected image route authorizes the browser's
                HttpOnly capability cookie. next/image's internal
                optimizer does not forward that cookie, so private
                album art must load directly. */}
            {/* Eigener `key`, damit React beim Aufdecken ein NEUES <img> baut, statt das
                der Rückseite umzuschreiben: sonst setzt es nacheinander src,
                srcset, sizes, und Safari wählt bei jedem Schritt neu — erst die
                360er, dann (srcset ohne sizes = 100vw) die 720er, und lädt jede
                Karte doppelt. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key="card"
              src={mustEatCardSrc(slot.mustEat.image, 360)}
              srcSet={mustEatCardSrcSet(slot.mustEat.image)}
              sizes={collection ? '(max-width: 650px) 29vw, 192px' : GRID_SIZES}
              alt=""
              className={styles.img}
              loading="lazy"
              decoding="async"
            />
          </>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img key="back" className={styles.img} src={CARD_BACK_THUMB} alt="" loading="lazy" />
        )}
      </button>
    );
  };

  return (
    <div className={styles.panel}>
      <div className={styles.controls}>
        {(['albumView', 'albumCollection'] as const).map((view) => {
          const isCollection = view === 'albumCollection';
          return (
            <button
              key={view}
              type="button"
              className="et-btn et-btn-sm et-btn-toggle"
              aria-pressed={collection === isCollection}
              onClick={() => setCollection(isCollection)}
            >
              {t(view)}
            </button>
          );
        })}
      </div>
      {slots.length === 0 ? (
        <p className={styles.emptyText}>{t('emptyMustEats')}</p>
      ) : (
        <>
          <div hidden={collection}>
            <AlbumBook
              coverFaces={coverFaces}
              name={name}
              groups={groups}
              renderSlot={renderSlot}
            />
          </div>
          {collection && (
            <section className={styles.collection}>
              <div className={styles.summary}>
                <h2>{t('albumCards')}</h2>
                <strong aria-busy={!countReady}>
                  {countReady &&
                    t('collectionProgress', { done: collected.length, total: slots.length })}
                </strong>
              </div>
              {collected.length ? (
                <div className={styles.grid}>{collected.map(renderSlot)}</div>
              ) : (
                <p className={styles.emptyText}>
                  {t(countReady ? 'emptyMustEats' : 'dataLoading')}
                </p>
              )}
            </section>
          )}
        </>
      )}

      <LazyMustEatImageLightbox
        active={Boolean(expanded || hiddenId)}
        imageUrl={expanded?.imageUrl ?? null}
        alt={expanded?.alt ?? ''}
        placeholderUrl={expanded?.placeholderUrl ?? null}
        originRect={expanded?.rect ?? null}
        action={
          expanded && !expanded.archived ? (
            <MapIntentLink
              href={`/map?me=${encodeURIComponent(expanded.id)}`}
              rel="nofollow"
              className="et-btn et-btn-alt"
              onClick={() => setExpanded(null)}
            >
              {t(expanded.open ? 'albumOpenSpot' : 'albumOpenMap')}
            </MapIntentLink>
          ) : null
        }
        onClose={() => setExpanded(null)}
        onOpenReady={handleOpenReady}
        onExitComplete={handleExitComplete}
      />
    </div>
  );
}
