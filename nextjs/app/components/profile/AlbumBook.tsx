'use client';

import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BRAND_WORDMARK } from '@/lib/constants';
import { DISTRICT_PATHS } from '@/lib/home/districtPaths';
import type { AlbumSlot } from '@/lib/profile/mustEatAlbum';
import '@fontsource/archivo-black/latin-400.css';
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

function Cover({
  name,
  open,
  coverFaces,
}: Pick<Props, 'name' | 'coverFaces'> & { open: () => void }) {
  const locale = useLocale();
  const t = useTranslations('profile');
  const first = name.trim().split(/\s+/)[0];
  const suffix = locale === 'en' ? '’s' : /[sxzß]$/i.test(first) ? '’' : 's';
  const owner = first && !first.includes('@') ? first + suffix : t('albumYour');
  const title = owner + ' ' + t('tab_deck');
  const length = Array.from(title.toLocaleUpperCase(locale)).length;
  const size = Math.max(5, Math.min(15, 135 / length));
  return (
    <div className={styles.cover}>
      <h2 className={styles.title} aria-label={title} style={{ fontSize: size + 'cqw' }}>
        <span>{owner}</span> <span>{t('tab_deck')}</span>
      </h2>
      <div className={styles.edition}>
        <span>Must Eats</span>
        <span>Berlin</span>
      </div>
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
  const slug = district.toLowerCase().replaceAll('ö', 'oe').replaceAll(' ', '-');
  const path = DISTRICT_PATHS[slug];
  return (
    <span className={styles.map} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/pics/home/berlin.svg?v=2" width={640} height={550} alt="" draggable={false} />
      {path && (
        <svg viewBox="0 0 640 550">
          <path d={path} fillRule="evenodd" />
        </svg>
      )}
    </span>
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
  const hasLeftPage = !wide && (moving ? Math.min(from, to) : index) > 0;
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
    const spreadTurn = wide && moving && (folding ? !left : left);
    const destination = left ? back : forward;
    return (
      <div
        key={i}
        className={styles.sheet}
        inert={!active}
        data-side={wide ? (i === 0 ? 'cover' : left ? 'left' : 'right') : undefined}
        data-fold={spreadTurn ? (folding ? 'front' : 'reverse') : undefined}
        data-turn={!wide && folding ? (to < from ? 'back' : 'forward') : undefined}
        onAnimationEnd={(e) => {
          if (folding && e.target === e.currentTarget) setPrevious(null);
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
              <div hidden={sameDistrict && !left}>
                <span>Must Eats · Berlin</span>
                <h3>{label}</h3>
              </div>
              {(!sameDistrict || !left) && <DistrictMap district={label} />}
            </div>
            <div className={styles.grid} data-slots={page.slots.length}>
              {page.slots.map(renderSlot)}
              {(page.slots.length === 3 || page.slots.length === 5) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className={styles.slogan}
                  src="/pics/home/silver-hero/slogan-mobile.webp?v=20261028"
                  width={1200}
                  height={468}
                  alt=""
                  draggable={false}
                />
              )}
            </div>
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
        data-direction={wide && moving ? (to < from ? 'back' : 'forward') : undefined}
        data-cover={wide && moving && Math.min(from, to) === 0}
        data-open={index > 0 || (preview ?? 0) > 0}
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
          const progress = Math.min(0.9, Math.abs(dx) / Math.max(start.width, 1));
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
          if (swiped.current && Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(e.clientY - start.y))
            turn(dx > 0 ? back : forward);
        }}
        onClickCapture={(e) => {
          if (swiped.current && e.detail > 0) e.stopPropagation();
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {hasLeftPage && <div className={styles.leftPage} aria-hidden="true" />}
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
