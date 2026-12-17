'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import MapIntentLink from '@/app/components/MapIntentLink';
import SiteImage from '@/app/components/SiteImage';
import { useFavorites } from '@/lib/map/useFavorites';
import { normalizeName } from '@/lib/normalizeName';
import { HeartIcon } from '../map/icons';
import styles from './Profile.module.css';
import type { MapRestaurant } from '@/lib/types';

function focusSearch(node: HTMLInputElement | null) {
  node?.focus();
}

type Catalog = ReadonlyMap<
  string,
  Pick<MapRestaurant, 'slug' | 'photo'> & Partial<Pick<MapRestaurant, 'lat' | 'lng'>>
>;
type Saved = ReturnType<typeof useFavorites>;
type Spot = Saved['favorites'][number] & Partial<Pick<MapRestaurant, 'lat' | 'lng'>>;
type Actions = Pick<Saved, 'toggle' | 'updateNote'>;

export default function ProfileSpots({
  uid,
  restaurantsById,
}: {
  uid: string;
  restaurantsById: Catalog;
}) {
  const saved = useFavorites(uid);
  return <ProfileSpotsContent {...saved} restaurantsById={restaurantsById} />;
}

export function ProfileSpotsContent({
  favorites,
  loading,
  toggle,
  updateNote,
  restaurantsById,
}: Pick<Saved, 'favorites' | 'loading'> & Actions & { restaurantsById: Catalog }) {
  const t = useTranslations('profile');
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const toggleSearch = useRef<HTMLButtonElement>(null);

  function closeSearch() {
    setQuery('');
    setSearching(false);
    toggleSearch.current?.focus();
  }

  const terms = query.trim().toLocaleLowerCase(locale).split(/\s+/).filter(Boolean);
  const shown = favorites
    .filter((spot) => {
      const text = [spot.name, spot.district, spot.note]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase(locale);
      return terms.every((term) => text.includes(term));
    })
    .map((spot) => {
      const restaurant = restaurantsById.get(spot.restaurantId);
      return {
        ...spot,
        name: normalizeName(spot.name),
        slug: restaurant?.slug ?? spot.slug,
        photo: restaurant?.photo,
        lat: restaurant?.lat,
        lng: restaurant?.lng,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  const hasSpots = favorites.length > 0;
  return (
    <div className={styles.saved}>
      <div className={styles.spotsToolbar}>
        <h2>{t('spotsTitle')}</h2>
        {hasSpots && (
          <button
            type="button"
            className={styles.searchToggle}
            ref={toggleSearch}
            aria-expanded={searching}
            aria-label={t(searching ? 'spotsCloseSearch' : 'spotsSearch')}
            onClick={() => {
              if (searching) closeSearch();
              else setSearching(true);
            }}
          >
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              aria-hidden="true"
            >
              {searching ? (
                <path d="M5 5l14 14M19 5L5 19" />
              ) : (
                <>
                  <circle cx="10" cy="10" r="7.5" />
                  <path d="m15.5 15.5 6 6" />
                </>
              )}
            </svg>
          </button>
        )}
      </div>
      {searching && hasSpots && (
        <div className={styles.searchField}>
          <input
            ref={focusSearch}
            type="search"
            value={query}
            aria-label={t('spotsSearch')}
            placeholder={t('spotsSearch')}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') closeSearch();
            }}
          />
        </div>
      )}
      {loading ? (
        <p className={styles.emptyLine} role="status">
          {t('dataLoading')}
        </p>
      ) : hasSpots && shown.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyLine} role="status">
            {t('searchEmpty')}
          </p>
          <button className="et-btn" type="button" onClick={closeSearch}>
            {t('spotsReset')}
          </button>
        </div>
      ) : (
        <>
          <div className={styles.mapBanner}>
            <SpotMap spots={shown} />
            <MapIntentLink
              href={hasSpots ? '/map?saved=1' : '/map'}
              rel={hasSpots ? 'nofollow' : undefined}
              className={styles.mapLink}
            >
              <span className="et-btn et-btn-sm">
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                >
                  <path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17" />
                </svg>
                {t('spotsMap')}
              </span>
            </MapIntentLink>
          </div>
          {hasSpots ? (
            <div className={styles.spotsCards}>
              {shown.map((spot) => (
                <SpotTile
                  key={spot.restaurantId}
                  spot={spot}
                  toggle={toggle}
                  updateNote={updateNote}
                />
              ))}
            </div>
          ) : (
            <div className={styles.emptySpots} role="status">
              <span className={styles.heart} aria-hidden="true" />
              <h3>{t('emptySpots')}</h3>
              <p>{t('emptySpotsHint')}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SpotPhoto({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <SiteImage
      src={src}
      alt=""
      fill
      sizes="(max-width: 760px) 46vw, 300px"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function SpotTile({ spot, toggle, updateNote }: Actions & { spot: Spot }) {
  const t = useTranslations('profile');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <article className={styles.spotTile}>
      <MapIntentLink
        href={spot.slug ? '/map?r=' + encodeURIComponent(spot.slug) : '/map?saved=1'}
        rel="nofollow"
        className={styles.spotCard}
      >
        {spot.photo && <SpotPhoto key={spot.photo} src={spot.photo} />}
        <span className={styles.spotCaption}>
          <b className="et-label et-label-tape">{spot.name}</b>
          {spot.district && (
            <span className="et-label et-label-paper et-label-tape">{spot.district}</span>
          )}
        </span>
      </MapIntentLink>
      <button
        type="button"
        className={styles.spotHeart}
        aria-label={t('removeSaved', { name: spot.name })}
        aria-expanded={confirm}
        onClick={() => setConfirm(!confirm)}
      >
        <HeartIcon filled />
      </button>
      {confirm && (
        <div className={styles.spotActions}>
          <p>{t('spotRemoveConfirm')}</p>
          <button
            type="button"
            className="et-btn et-btn-sm et-btn-alt"
            onClick={() => setConfirm(false)}
          >
            {t('spotKeep')}
          </button>
          <button
            type="button"
            className="et-btn et-btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await toggle({ ...spot, _id: spot.restaurantId });
              } finally {
                setBusy(false);
                setConfirm(false);
              }
            }}
          >
            {t('spotRemove')}
          </button>
        </div>
      )}
      <SpotNote spot={spot} updateNote={updateNote} />
    </article>
  );
}

function SpotNote({ spot, updateNote }: { spot: Spot } & Pick<Actions, 'updateNote'>) {
  const t = useTranslations('profile');
  const [draft, setDraft] = useState<string>();
  const [status, setStatus] = useState<'saving' | 'saved' | 'error'>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(Promise.resolve());
  const latest = useRef(spot.note ?? '');
  const queued = useRef<string | null>(null);
  const value = draft ?? spot.note ?? '';

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (status !== 'saved') return;
    const timeout = setTimeout(() => setStatus(undefined), 1800);
    return () => clearTimeout(timeout);
  }, [status]);

  function save(raw: string) {
    clearTimeout(timer.current);
    const note = raw.trim();
    if (queued.current === note) {
      setStatus('saving');
      return;
    }
    if (queued.current === null && note === (spot.note ?? '')) {
      setDraft(undefined);
      return;
    }

    // Serialize writes so a slow request can't undo a later edit.
    queued.current = note;
    setStatus('saving');
    pending.current = pending.current.then(async () => {
      if (queued.current !== note) return;
      try {
        await updateNote(spot.restaurantId, note);
        if (queued.current === note) {
          queued.current = null;
          if (latest.current === note) setStatus('saved');
        }
      } catch {
        if (queued.current === note) {
          queued.current = null;
          if (latest.current === note) setStatus('error');
        }
      }
    });
  }

  return (
    <div className={styles.spotNote}>
      <label>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M3 21l5-1 13-13a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16zM15 5l4 4" />
        </svg>
        <textarea
          rows={1}
          maxLength={180}
          value={value}
          aria-label={t('spotNoteLabel', { name: spot.name })}
          placeholder={t('spotNotePlaceholder')}
          onChange={(event) => {
            const next = event.target.value;
            latest.current = next.trim();
            setDraft(next);
            setStatus(undefined);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => save(next), 800);
          }}
          onBlur={() => save(value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
        />
      </label>
      {status === 'error' ? (
        <div role="alert">
          <p>{t('spotNoteFailed')}</p>
          <button type="button" className="et-btn et-btn-sm" onClick={() => save(value)}>
            {t('spotNoteRetry')}
          </button>
        </div>
      ) : (
        status && (
          <small role="status">{t(status === 'saving' ? 'spotNoteSaving' : 'spotNoteSaved')}</small>
        )
      )}
    </div>
  );
}

function previewPins(spots: Spot[], width: number, height: number) {
  const pins: { x: number; y: number; spot: Spot }[] = [];
  const half = width < 500 ? 60 : 70;
  // Platz für den mittigen Map-Knopf samt Abstand zu Pin und zweizeiligem Namen.
  const side = 80 + half;
  const top = 40;
  const bottom = height - 54;
  const clampX = (v: number) => Math.max(half + 6, Math.min(width - half - 6, v));
  const clampY = (v: number) => Math.max(top, Math.min(bottom, v));
  // Ausschnitt von profile-berlin.webp, Mitte 52.506 N / 13.383 E.
  for (const spot of spots) {
    if (spot.lat == null || spot.lng == null) continue;
    const x = width * (0.5 + (spot.lng - 13.383) * 4.975);
    const y = height / 2 - width * (spot.lat - 52.506) * 8.15;
    const candidates = [
      x,
      width / 2 - side,
      width / 2 + side,
      half + 6,
      width - half - 6,
      ...pins.flatMap((pin) => [pin.x - 2 * half, pin.x + 2 * half]),
    ].flatMap((px) => [clampY(y), top, bottom].map((py) => ({ x: clampX(px), y: py })));
    const distance = (p: { x: number; y: number }) => Math.hypot(p.x - x, p.y - y);
    const free = candidates
      .sort((a, b) => distance(a) - distance(b))
      .find(
        (p) =>
          (Math.abs(p.x - width / 2) >= side || Math.abs(p.y - height / 2) >= 62) &&
          pins.every((pin) => Math.abs(pin.x - p.x) >= 2 * half || Math.abs(pin.y - p.y) >= 76)
      );
    if (free) pins.push({ ...free, spot });
    if (pins.length === (width < 500 ? 3 : 5)) break;
  }
  return pins;
}

function SpotMap({ spots }: { spots: Spot[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ width: 360, height: 232 });
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <span ref={ref} className={styles.spotMap} aria-hidden="true">
      {previewPins(spots, size.width, size.height).map(({ x, y, spot }) => (
        <span key={spot.restaurantId} className={styles.mapPin} style={{ left: x, top: y }}>
          <HeartIcon filled />
          <b>{spot.name}</b>
        </span>
      ))}
      <small>OpenFreeMap · © OpenStreetMap</small>
    </span>
  );
}
