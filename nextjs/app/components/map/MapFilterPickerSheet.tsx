'use client';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './MapFilters.module.css';
import { categoryArt } from '@/lib/categoryArt';
import { MUST_EATS_CATEGORY } from '@/lib/map/mapFilterParams';
import { filterOptionName } from '@/lib/map/searchPresentation';
import { PRICE_BUCKETS } from '@/lib/map/priceBuckets';
import Image from '../SiteImage';
import { CloseIcon } from './icons';

export interface PickerItem {
  value: string;
  label: string;
  count?: number;
  /** Empty options stay in place but cannot be selected. */
  disabled?: boolean;
}

interface Options {
  grid?: 'category' | 'bezirk' | 'price' | 'radius';
  items: PickerItem[];
  /** Currently selected value. `null` means the "Alle …" reset row is active. */
  selectedValue: string | null;
  /** Receives the picked value, or `null` for the reset row. */
  onSelect: (value: string | null) => void;
}

interface SheetProps {
  title: string;
  onClose: () => void;
  /** The chip that opened the picker — a click on it is not an outside click. */
  anchorEl?: HTMLElement | null;
  /**
   * Desktop: Die Liste klappt in der Kopfzeile auf und schiebt die Ergebnisse
   * nach unten, statt als Popover darüber zu schweben. Dann kein Portal, kein
   * Backdrop, keine Ankerrechnung und keine Fokusfalle: Das ist kein Dialog,
   * sondern ein aufgeklappter Teil der Leiste. Mobile bleibt das Bottom-Sheet:
   * Dort liegt die Leiste in einer Sheet mit Schnappunkten, und ein Block, der
   * sie von innen wachsen lässt, verschiebt genau die Höhe, an der die
   * Schnappunkte rechnen.
   */
  inline?: boolean;
  initialScroll?: number;
  /** Label for the "Alle …" reset row. Omit to skip the reset row. */
  allLabel?: string;
  allCount?: number;
  closeAriaLabel: string;
}

type Props = SheetProps & (Options | { grid: 'open'; children: ReactNode });

/**
 * Mobile: full-width bottom sheet that slides up over the map list-sheet.
 * Desktop (`inline`): the list opens inside the header row.
 *
 * Closes on Escape, on the backdrop (sheet) or on an outside click (inline).
 */
export default function MapFilterPickerSheet(props: Props) {
  const { grid, onClose, anchorEl, inline = false, initialScroll } = props;
  // Callback-ref into state so the touchmove and focus effects re-run the
  // moment the sheet element actually attaches.
  const [sheetEl, setSheetEl] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  /*
   * Außenklick, nur für die eingeklappte Desktop-Variante. Als Bottom-Sheet
   * schließt der Backdrop über seinen eigenen `onClick`; der Klick ist damit
   * verbraucht und trifft nichts darunter. Nicht über `touchstart`/`mousedown`:
   * dann wäre das Sheet weg, bevor der Klick kommt, und der schlüge auf die
   * Karte durch.
   *
   * Die Desktop-Variante (ab 1024px) hat keinen Backdrop und braucht diesen
   * Wächter, ebenfalls auf `click`: beim Zuklappen fließt die Leiste um, und
   * `mousedown` schickte den Klick an das Element, das danach dort liegt.
   *
   * Die ganze Chip-Zeile bleibt ausgenommen: jeder Chip entscheidet in seinem
   * `onClick` selbst, was offen sein soll, und ein `onClose` vorher zöge
   * denselben Chip wieder auf. Das deckt auch den Klick ab, der den Picker
   * gerade geöffnet hat.
   */
  useEffect(() => {
    if (!inline) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (sheetEl && sheetEl.contains(target)) return;
      if (anchorEl && anchorEl.contains(target)) return;
      if (target instanceof Element && target.closest('[data-filter-chip-row]')) return;
      onClose();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [inline, onClose, anchorEl, sheetEl]);

  // Prevent the map-sheet's drag handler from absorbing touches that start
  // inside the picker — otherwise scrolling a long bezirk list collapses
  // the bottom sheet underneath.
  useEffect(() => {
    if (!sheetEl) return;
    const stop = (e: TouchEvent) => e.stopPropagation();
    sheetEl.addEventListener('touchmove', stop, { passive: true });
    return () => sheetEl.removeEventListener('touchmove', stop);
  }, [sheetEl]);

  /* Focus management. This is an aria-modal dialog: without it, keyboard and
     VoiceOver users are told a modal has opened and then left outside it,
     tabbing through the map behind. Move focus to the current selection (or the
     first row), trap Tab inside, and hand focus back to whatever opened the
     picker on close. */
  useLayoutEffect(() => {
    if (!sheetEl) return;
    const opener = anchorEl ?? (document.activeElement as HTMLElement | null);
    const focusables = () =>
      Array.from(
        sheetEl.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);

    const initial =
      sheetEl.querySelector<HTMLElement>(`.${styles.pickerItemActive}`) ?? focusables()[0];
    if (initialScroll !== undefined && initial?.parentElement) initial.parentElement.scrollTop = initialScroll;
    initial?.focus({ preventScroll: true });
    if (initialScroll === undefined && grid && initial) {
      const list = initial.parentElement;
      if (list) {
        const overflow = initial.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
        if (overflow > 0) list.scrollTop += overflow;
      }
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    if (!inline) sheetEl.addEventListener('keydown', onKey);
    return () => {
      sheetEl.removeEventListener('keydown', onKey);
      // Only reclaim focus if it is still inside the closing dialog; a pick
      // that navigates elsewhere must not be yanked back to the chip.
      if (!opener || !document.contains(opener)) return;
      if (sheetEl.contains(document.activeElement)) opener.focus({ preventScroll: true });
    };
  }, [grid, inline, sheetEl, initialScroll, anchorEl]);

  if (typeof document === 'undefined') return null;

  const sheet = <PickerContents {...props} elementRef={setSheetEl} />;

  if (inline) return sheet;

  return createPortal(
    <>
      <div className={styles.pickerBackdrop} onClick={onClose} aria-hidden="true" />
      {sheet}
    </>,
    document.body
  );
}

// The first document and the hydrated picker share the same button order,
// artwork, disabled states and labels. Only the mounted sheet owns focus.
type ContentProps = Props & { elementRef?: (el: HTMLDivElement | null) => void; preview?: boolean };

export function PickerContents(props: ContentProps) {
  const { title, grid, closeAriaLabel, inline, onClose, elementRef, preview, initialScroll } = props;
  return (
    <div
      ref={elementRef}
      style={initialScroll !== undefined ? { animation: 'none' } : undefined}
      data-filter-grid={preview ? undefined : grid}
      className={`${styles.pickerSheet} ${inline ? styles.pickerSheetInline : ''}`}
      role={preview ? undefined : inline ? 'group' : 'dialog'}
      aria-modal={preview || inline ? undefined : true}
      aria-label={title}
    >
      <div className={styles.pickerHead}>
        <span className={styles.pickerTitle}>{title}</span>
        <button
          type="button"
          className={styles.pickerClose}
          onClick={onClose}
          aria-label={closeAriaLabel}
        >
          <CloseIcon />
        </button>
      </div>
      {props.grid === 'open' ? props.children : <PickerOptions {...props} />}
    </div>
  );
}

function PickerOptions({
  grid, items, selectedValue, allLabel, allCount, onSelect, onClose, preview,
}: Options & SheetProps & { preview?: boolean }) {
  return (
    <div className={styles.pickerList}>
      {allLabel !== undefined && (
        <button
          type="button"
          className={`${styles.pickerItem} ${selectedValue === null ? styles.pickerItemActive : ''}`}
          data-option=""
          aria-current={selectedValue === null ? 'true' : undefined}
          onClick={() => {
            onSelect(null);
            onClose();
          }}
        >
          <span className={styles.pickerItemLabel}>
            {allLabel}{' '}
            {allCount != null && <span data-option-count="" className={styles.hitCount}>{allCount}</span>}
          </span>
        </button>
      )}
      {items.map((item) => {
        const active = item.value === selectedValue;
        const mustEats = grid === 'category' && item.value === MUST_EATS_CATEGORY;
        const art = grid === 'category' && !mustEats ? categoryArt(item.value) : null;
        /* The active row is never dead, whatever its count says: it is the
             filter you are looking at, and a disabled button cannot take the
             focus this dialog hands to the current selection on open. */
        const dead = Boolean(item.disabled) && !active;
        return (
          <button
            key={item.value}
            data-option={item.value}
            data-illustrated={grid && grid !== 'radius' && !mustEats ? true : undefined}
            type="button"
            disabled={dead}
            aria-label={item.count == null ? undefined : filterOptionName(item.label, item.count)}
            className={`${styles.pickerItem} ${active ? styles.pickerItemActive : ''} ${
              dead ? styles.pickerItemDead : ''
            }`}
            aria-current={active ? 'true' : undefined}
            onClick={() => {
              onSelect(item.value);
              onClose();
            }}
          >
            {mustEats && (
              <Image src="/pics/map/card-badge-64.webp" alt="" width={18} height={25} unoptimized />
            )}
            {grid === 'bezirk' && <DistrictArt name={item.value} preview={preview} />}
            {grid === 'price' && <PriceArt id={item.value} />}
            {art && <Image src={art} alt="" width={48} height={76} draggable={false} />}
            <span className={styles.pickerItemLabel}>
              <span>{item.label}</span>
              {item.count != null && <>{' '}<span data-option-count="" className={styles.hitCount}>{item.count}</span></>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// District names are German in both locales, as in the Berlin map data.
function DistrictArt({ name, preview }: { name: string; preview?: boolean }) {
  const slug = name.toLowerCase().replaceAll('ö', 'oe').replaceAll('ü', 'ue')
    .replaceAll('ä', 'ae').replaceAll('ß', 'ss').replaceAll(' ', '-');
  return (
    <svg className={styles.districtArt} aria-hidden="true">
      <use href={preview ? undefined : `/district-icons.svg#${slug}`}
        data-icon={preview ? `/district-icons.svg#${slug}` : undefined} width="100%" height="100%" />
    </svg>
  );
}

function PriceArt({ id }: { id: string }) {
  // Skipping an absent price tier must not change the symbols of the others.
  const count = PRICE_BUCKETS.findIndex(bucket => bucket.id === id) + 1;
  return <span className={styles.priceArt} aria-hidden="true">{'€'.repeat(count)}</span>;
}
