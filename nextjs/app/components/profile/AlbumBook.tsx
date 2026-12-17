'use client';

import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { BRAND_WORDMARK } from '@/lib/constants';
import geography from '@/lib/berlin-discovery-map.json';
import { districtFrame } from '@/lib/districtFrame';
import type { AlbumSlot } from '@/lib/profile/mustEatAlbum';
import '@fontsource/archivo-black/latin-400.css';
import BuddyAvatar from '../buddy/BuddyAvatar';
import styles from './ProfileAlbum.module.css';

const CARDS_PER_PAGE = 6;
const WIDE = '(min-width: 900px)';

function subscribeWidth(notify: () => void) {
  const media = window.matchMedia?.(WIDE);
  media?.addEventListener?.('change', notify);
  return () => media?.removeEventListener?.('change', notify);
}

const isWide = () => window.matchMedia?.(WIDE).matches ?? false;
const singlePage = () => false;

function AlbumMark() {
  return (
    <span className={styles.logo}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...BRAND_WORDMARK} alt="Eat This" draggable={false} />
    </span>
  );
}

const BACK = '/pics/card-back-360.webp?v=20261104';

// Die natürliche Textbreite bleibt beim Skalieren gleich, auch wenn die Schrift nachlädt.
function fitCoverTitle(text: HTMLSpanElement | null) {
  const heading = text?.parentElement;
  if (!text || !heading || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() => {
    const fit = Math.min(1, heading.clientWidth / (text.offsetWidth || 1));
    text.style.setProperty('--title-fit', String(fit));
  });
  observer.observe(text);
  observer.observe(heading);
  return () => observer.disconnect();
}

function Cover({
  name,
  open,
  coverFaces,
}: Pick<Props, 'name' | 'coverFaces'> & { open: () => void }) {
  const t = useTranslations('profile');
  const first = name.trim().split(/\s+/)[0];
  const hasName = first && !first.includes('@');
  const owner = hasName ? first : t('albumYour');
  const label = hasName ? 'Eats' : t('tab_deck');
  const title = owner + ' ' + label;
  return (
    <div className={styles.cover}>
      <h2 className={styles.title} aria-label={title}>
        <span ref={fitCoverTitle}>
          <span>{owner}</span> <span>{label}</span>
        </span>
      </h2>
      <div className={styles.art} data-album-fan="" aria-hidden="true">
        {(['left', 'right', 'front'] as const).map((position, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={position}
            data-cover-position={position}
            src={coverFaces?.[i] ?? BACK}
            onError={(event) => {
              if (event.currentTarget.getAttribute('src') !== BACK) event.currentTarget.src = BACK;
            }}
            width={360}
            height={495}
            alt=""
            draggable={false}
            loading="eager"
          />
        ))}
      </div>
      <div className={styles.imprint}>
        <span>{t('albumImprint')}</span>
        <AlbumMark />
      </div>
      <button className={styles.open} type="button" aria-label={t('albumOpen')} onClick={open} />
    </div>
  );
}

function DistrictMap({ district }: { district: string }) {
  const name = district.trim().toLowerCase();
  const area = geography.regions.find((region) =>
    region.name.toLowerCase() === name || region.spotSlugs.includes(name)
  );
  if (!area) return null;
  return (
    <svg className={styles.map} aria-hidden="true" viewBox={districtFrame(area.path).viewBox}>
      <path d={area.path} fillRule="evenodd" />
    </svg>
  );
}

interface Props {
  name: string;
  coverFaces?: (string | null)[];
  groups: { group: string; slots: AlbumSlot[] }[];
  renderSlot: (slot: AlbumSlot) => ReactNode;
}

export default function AlbumBook({ name, groups, renderSlot, coverFaces }: Props) {
  const t = useTranslations('profile');
  // Das Heft beginnt beim Bezirk der ersten Kartennummer. Die öffentliche
  // Deckansicht behält ihre alphabetische Bezirksliste.
  const firstNumber = (group: Props['groups'][number]) => Number(group.slots[0]?.no ?? Infinity);
  const chapters = [...groups].sort((a, b) => firstNumber(a) - firstNumber(b));
  const contents = [{ label: t('albumCover'), start: 0, count: 1 }];
  const pages: { chapter: number; slots: AlbumSlot[] }[] = [];
  for (const { group, slots } of chapters) {
    const chapter = contents.length;
    const count = Math.ceil(slots.length / CARDS_PER_PAGE);
    contents.push({ label: group, start: pages.length + 1, count });
    for (let i = 0; i < slots.length; i += CARDS_PER_PAGE) {
      pages.push({ chapter, slots: slots.slice(i, i + CARDS_PER_PAGE) });
    }
  }
  const [selected, setSelected] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const wide = useSyncExternalStore(subscribeWidth, isWide, singlePage);
  // Das Cover steht allein. Innen gehören 1/2, 3/4 usw. zusammen.
  const firstPage = (i: number) => (wide && i > 0 && i % 2 === 0 ? i - 1 : i);
  const index = firstPage(Math.min(selected, pages.length));
  const from = preview !== null ? index : previous === null ? null : firstPage(previous);
  const to = preview === null ? index : firstPage(preview);
  const moving = from !== null && from !== to;
  const turningCover = moving && Math.min(from, to) === 0;
  const activeChapter = pages[index - 1]?.chapter ?? 0;
  const rightChapter = wide && index > 0 ? pages[index]?.chapter : undefined;
  const current = contents[activeChapter];
  const back = Math.max(0, index - (wide ? 2 : 1));
  const forward = index + (wide && index > 0 ? 2 : 1);
  const dotCount = wide && index > 0 ? Math.ceil(pages.length / 2) : current.count;
  const leaves = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; width: number; animate: boolean } | null>(
    null
  );
  const swiped = useRef(false);

  function turn(targetPage: number) {
    const next = firstPage(targetPage);
    if (next === index || next < 0 || next > pages.length) return;
    if (preview !== next) leaves.current?.style.removeProperty('--turn-progress');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setPrevious(reduce ? null : index);
    setSelected(targetPage);
    if (wide) {
      if (leaves.current?.contains(document.activeElement)) {
        leaves.current.focus({ preventScroll: true });
      }
      return;
    }
    const list = rail.current;
    const target = list?.children[pages[next - 1]?.chapter ?? 0] as HTMLElement | undefined;
    if (list && target) {
      list.scrollTo?.({
        left: target.offsetLeft - (list.clientWidth - target.offsetWidth) / 2,
        behavior: reduce ? 'instant' : 'smooth',
      });
    }
  }

  function sheet(i: number, startPage: number) {
    const page = pages[i - 1];
    const endpaper = wide && i === pages.length + 1 && startPage === pages.length;
    if (i !== 0 && !page && !endpaper) return null;
    const { label, start, count } = contents[page?.chapter ?? 0];
    const active = startPage === index;
    const folding = moving && startPage === Math.min(from, to);
    const left = wide && i > 0 && i === startPage;
    const sameDistrict = wide && page && pages[left ? i : i - 2]?.chapter === page.chapter;
    const fold = moving && (folding ? !left : left);
    const destination = left ? back : forward;
    return (
      <div
        key={i}
        className={styles.sheet}
        inert={!active}
        data-side={wide ? (i === 0 ? 'cover' : left ? 'left' : 'right') : undefined}
        data-fold={fold ? (folding ? 'front' : 'reverse') : undefined}
        onAnimationEnd={(e) => {
          if (fold && folding && e.target === e.currentTarget && !e.nativeEvent.pseudoElement) {
            setPrevious(null);
          }
        }}
      >
        {endpaper ? (
          <div className={`${styles.paper} ${styles.endpaper}`} aria-hidden="true">
            <AlbumMark />
          </div>
        ) : !page ? (
          <Cover name={name} coverFaces={coverFaces} open={() => turn(1)} />
        ) : (
          <section
            className={styles.paper}
            aria-label={count > 1 ? label + ', ' + t('albumPage', { page: i - start + 1 }) : label}
          >
            <div className={styles.pageHead}>
              {(!sameDistrict || left) && (
                <h3 className={styles.district} style={{ fontSize: Math.min(9.8, 124 / label.length) + 'cqw' }}>
                  {label}
                </h3>
              )}
              {(!sameDistrict || !left) && <DistrictMap district={label} />}
            </div>
            <div className={styles.grid} data-slots={page.slots.length}>
              {page.slots.map(renderSlot)}
              {page.slots.length === 5 && <AlbumMark />}
            </div>
            {i === 1 && (
              <div className={styles.remy}>
                <BuddyAvatar mood="greeting" size="100%" breathe={false} />
              </div>
            )}
            {wide && destination <= pages.length && (
              <button
                type="button"
                className={styles.flip}
                aria-label={t(left ? 'albumPrevious' : 'albumNext')}
                onClick={() => turn(destination)}
              />
            )}
          </section>
        )}
      </div>
    );
  }

  function spread(start: number) {
    return wide && start > 0
      ? [sheet(start, start), sheet(start + 1, start)]
      : [sheet(start, start)];
  }

  return (
    <div
      className={styles.book}
      data-wide={wide}
      onKeyDown={(e) => {
        if (!wide || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          turn(e.key === 'ArrowLeft' ? back : forward);
          leaves.current?.focus({ preventScroll: true });
        }
      }}
    >
      <div
        ref={leaves}
        className={styles.leaves}
        tabIndex={wide ? -1 : undefined}
        data-direction={moving ? (to < from ? 'back' : 'forward') : undefined}
        data-cover={turningCover}
        data-open={index > 0}
        data-dragging={preview !== null}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            id: e.pointerId,
            width: e.currentTarget.clientWidth / (wide ? 2 : 1),
            animate: !moving && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
          };
          swiped.current = false;
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start || start.id !== e.pointerId) return;
          const dx = e.clientX - start.x;
          const dy = Math.abs(e.clientY - start.y);
          if (!swiped.current) {
            if (dy > 8 && dy > Math.abs(dx)) {
              drag.current = null;
              return;
            }
            if (Math.abs(dx) <= Math.max(9, dy)) return;
            swiped.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }
          if (!start.animate) return;
          const next = dx > 0 ? back : forward;
          setPreview(next >= 0 && next <= pages.length && next !== index ? next : null);
          // Die angehaltene Animation folgt dem Finger und läuft beim Loslassen weiter.
          const distance = Math.min(0.96, Math.abs(dx) / Math.max(start.width, 1));
          // Beim Doppelseitenwechsel steht das Blatt nach einer Seitenbreite senkrecht.
          const progress = wide && index > 0 && next > 0 ? Math.acos(1 - distance) / Math.PI : distance;
          e.currentTarget.style.setProperty('--turn-progress', String(progress));
        }}
        onPointerCancel={(e) => {
          if (drag.current?.id !== e.pointerId) return;
          drag.current = null;
          setPreview(null);
        }}
        onPointerUp={(e) => {
          const start = drag.current;
          if (!start || start.id !== e.pointerId) return;
          drag.current = null;
          setPreview(null);
          const dx = e.clientX - start.x;
          if (swiped.current && Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(e.clientY - start.y)) {
            turn(dx > 0 ? back : forward);
          } else if (preview !== null) {
            // Bei einem kurzen Zug läuft dasselbe Blatt von der aktuellen Position zurück.
            const style = e.currentTarget.style;
            style.setProperty('--turn-progress', String(1 - Number(style.getPropertyValue('--turn-progress'))));
            setPrevious(preview);
          }
        }}
        onClickCapture={(e) => {
          if (swiped.current && e.detail > 0) e.stopPropagation();
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {!wide && (index > 0 || turningCover) && (
          <button
            className={styles.facing}
            type="button"
            aria-label={t('albumPrevious')}
            aria-hidden={index === 0}
            inert={index === 0}
            onClick={() => turn(back)}
          >
            <span className={styles.sheet}>
              <span className={styles.paper} />
            </span>
          </button>
        )}
        {moving ? [...spread(Math.min(from, to)), ...spread(Math.max(from, to))] : spread(index)}
      </div>
      {dotCount > 1 && (
        <div
          className={styles.pageDots}
          role="group"
          aria-label={wide ? t('albumSpreads') : current.label}
        >
          {Array.from({ length: dotCount }, (_, offset) => (
            <button
              key={offset}
              type="button"
              aria-label={t(wide ? 'albumSpread' : 'albumPage', { page: offset + 1 })}
              aria-pressed={index === (wide ? offset * 2 + 1 : current.start + offset)}
              onClick={() => turn(wide ? offset * 2 + 1 : current.start + offset)}
            />
          ))}
        </div>
      )}
      <div className={styles.index} ref={rail} role="group" aria-label={t('albumPages')}>
        {contents.map(({ label, start }, chapter) => (
          <button
            key={label}
            type="button"
            aria-pressed={chapter === activeChapter || chapter === rightChapter}
            onClick={() => turn(start)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
