'use client';
import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { useTranslation } from '@/lib/i18n';
import { localizedCategoryName, type CategoryDef } from '@/lib/categories';
import { type FilterDimension, type MapOptionCounts } from '@/lib/map';
import { priceBucketLabelKey, priceBucketChipLabel } from '@/lib/map/priceBuckets';
import { MUST_EATS_CATEGORY } from '@/lib/map/mapFilterParams';
import type { MapCategory } from '@/lib/types';
import MapFilterPickerSheet, { PickerContents, type PickerItem } from './MapFilterPickerSheet';
import styles from './MapFilters.module.css';
import { CloseIcon } from './icons';

interface Props {
  clearSaved?: () => void;
  headerRef: Ref<HTMLDivElement | null>;
  /** The sheet's drag handle. It sits in this bar because the bar sticks: deep
   *  in the list the handle is the way back to the map (useHandleScrollDrag),
   *  so it must never scroll away. */
  grabber: ReactNode;

  categories: CategoryDef[];
  category: MapCategory;
  onCategoryChange: (c: MapCategory) => void;

  openOnly: boolean;
  onOpenOnly: (next: boolean) => void;

  bezirkNames: string[];
  bezirk: string | null;
  onBezirk: (name: string | null) => void;

  /** Preisstufen-IDs in fester Reihenfolge, billig → teuer. */
  priceBucketIds: string[];
  price: string | null;
  onPrice: (id: string | null) => void;

  /** Hits behind every picker row, counted against the other chips and the
   *  search query. */
  optionCounts: MapOptionCounts;
}

type ChipKind = 'category' | 'bezirk' | 'price';

interface FirstFilterForm extends HTMLFormElement {
  hasController?: boolean;
  claimPicker?: () => { open?: ChipKind; scroll?: number; pending: Map<ChipKind, string>; opened?: boolean };
}

export default function MapListHeader({
  headerRef,
  clearSaved,
  grabber,
  categories,
  category,
  onCategoryChange,
  openOnly,
  onOpenOnly,
  bezirkNames,
  bezirk,
  onBezirk,
  priceBucketIds,
  price,
  onPrice,
  optionCounts,
}: Props) {
  const { t, lang } = useTranslation();
  const loc = lang === 'de' ? 'de' : 'en';

  const [openChip, setOpenChip] = useState<ChipKind | null>(null);
  const initialScroll = useRef<number | undefined>(undefined);
  const form = useRef<FirstFilterForm>(null);
  const [preparing, setPreparing] = useState(true);
  const categoryBtnRef = useRef<HTMLButtonElement>(null);
  const bezirkBtnRef = useRef<HTMLButtonElement>(null);
  const priceBtnRef = useRef<HTMLButtonElement>(null);

  /* Desktop und flache Telefone öffnen Filter in der rechten Ergebnisleiste. */
  const [inlinePicker, setInlinePicker] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px), (orientation: landscape) and (max-height: 500px) and (min-width: 600px)');
    const apply = () => setInlinePicker(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  /* Leere Optionen bleiben an ihrer Position und sind deaktiviert. */
  const pickerOption = useCallback(
    (value: string, label: string, dim: FilterDimension): PickerItem => {
      const hits = optionCounts.byValue[dim].get(value) ?? 0;
      return { value, label, count: dim === 'bezirk' ? hits : undefined, disabled: hits === 0 };
    },
    [optionCounts]
  );

  /* „Must Eats" steht ganz oben: kein Sanity-Slug, sondern alle Spots mit
     Must-Eat-Karte — das, wofür die Karte da ist. Nur hier, nicht auf den
     Kategorie-Seiten. */
  const categoryItems: PickerItem[] = useMemo(
    () => [
      pickerOption(MUST_EATS_CATEGORY, t('map.filterMustEats'), 'category'),
      ...categories
        .filter((c) => c.slug !== MUST_EATS_CATEGORY)
        .map((c) => pickerOption(c.slug, localizedCategoryName(c, loc), 'category')),
    ],
    [categories, loc, t, pickerOption]
  );
  const bezirkItems: PickerItem[] = useMemo(
    () => bezirkNames.map((n) => pickerOption(n, n, 'bezirk')),
    [bezirkNames, pickerOption]
  );
  /* NICHT nachsortiert: eine Preisskala hat ihre Reihenfolge schon, und
     alphabetisch stünde „ab 100 €" vorn. */
  const priceItems: PickerItem[] = useMemo(
    () => priceBucketIds.map((id) => pickerOption(id, t(priceBucketLabelKey(id)), 'price')),
    [priceBucketIds, t, pickerOption]
  );

  const activeCategoryLabel = useMemo(() => {
    if (category === 'All') return null;
    if (category === MUST_EATS_CATEGORY) return t('map.filterMustEats');
    const def = categories.find((c) => c.slug === category);
    return def ? localizedCategoryName(def, loc) : null;
  }, [category, categories, loc, t]);

  const pickers = {
    category: {
      title: t('map.pickerCategoryTitle'), items: categoryItems,
      selectedValue: category === 'All' ? null : category, anchorEl: categoryBtnRef.current,
      onSelect: (v: string | null) => onCategoryChange(v ?? 'All'),
    },
    bezirk: {
      title: t('map.pickerBezirkTitle'), items: bezirkItems, selectedValue: bezirk,
      allCount: optionCounts.allDistricts, anchorEl: bezirkBtnRef.current, onSelect: onBezirk,
    },
    price: {
      title: t('map.pickerPriceTitle'), items: priceItems, selectedValue: price,
      anchorEl: priceBtnRef.current, onSelect: onPrice,
    },
  };
  const labels = {
    allLabel: t('map.filterAll'), closeAriaLabel: t('map.pickerClose'), onClose: () => setOpenChip(null),
  };
  const applySelection = useEffectEvent((pending: Map<ChipKind, string>) => {
    for (const [chip, value] of pending) {
      const picker = pickers[chip];
      if (!value || picker.items.some(item => item.value === value && !item.disabled)) {
        picker.onSelect(value || null);
      }
    }
  });
  // The next submit may arrive before React commits the opening selection.
  // Toggle the latest intent, including a change made by the native filter.
  const requestedOpenOnly = useRef(openOnly);
  useLayoutEffect(() => {
    requestedOpenOnly.current = openOnly;
  }, [openOnly]);
  useLayoutEffect(() => {
    const bar = form.current;
    if (!bar || bar.hasController) return;
    bar.hasController = true;
    const early = bar.claimPicker?.();
    setPreparing(false);
    if (!early) return;
    if (early.open) {
      initialScroll.current = early.scroll;
      setOpenChip(early.open);
    }
    if (early.opened !== undefined) {
      requestedOpenOnly.current = early.opened;
      onOpenOnly(early.opened);
    }
    applySelection(early.pending);
  }, [onOpenOnly]);

  return (
    /* The grip stays reachable while reading. Touches on the filters keep
       native scrolling; only the grip owns the sheet-drag gesture. */
    <div ref={headerRef} className={styles.listHeader} data-sheet-grab-zone="">
      {grabber}
      {/* Chip rail — Kategorie · Bezirk · Preis · Jetzt offen. */}
      <form
        ref={form}
        className={styles.filterChipRow}
        data-filter-chip-row="" data-selected-class={styles.filterChipSelected}
        data-multiple={[activeCategoryLabel, bezirk, price].filter(Boolean).length > 1 || undefined}
        action={fields => {
          // React replays a native submit made during the controller download.
          const chip = fields.get('chip');
          if (chip === 'open') {
            requestedOpenOnly.current = !requestedOpenOnly.current;
            onOpenOnly(requestedOpenOnly.current);
          } else if (chip === 'category' || chip === 'bezirk' || chip === 'price') {
            initialScroll.current = undefined;
            setOpenChip(previous => previous === chip ? null : chip);
          }
        }}
      >
        {clearSaved && (
          <button
            type="button"
            className={`${styles.filterChip} ${styles.filterChipSelected} ${styles.savedChip}`}
            aria-label={`${t('map.filterChipClear')}: ${t('profile.spotsTitle')}`}
            onClick={clearSaved}
          >
            <span className={styles.filterChipLabel}>{t('profile.spotsTitle')}</span>
            <CloseIcon />
          </button>
        )}
        <FilterChip
          ref={categoryBtnRef}
          label={activeCategoryLabel ?? t('map.filterChipCategory')}
          active={!!activeCategoryLabel}
          expanded={openChip === 'category'}
          chip="category"
          clearLabel={`${t('map.filterChipClear')}: ${t('map.filterChipCategory')}`}
          onClear={() => onCategoryChange('All' as MapCategory)}
        />
        <FilterChip
          ref={bezirkBtnRef}
          label={bezirk ?? t('map.filterChipBezirk')}
          active={!!bezirk}
          expanded={openChip === 'bezirk'}
          chip="bezirk"
          clearLabel={`${t('map.filterChipClear')}: ${t('map.filterChipBezirk')}`}
          onClear={() => onBezirk(null)}
        />
        {priceBucketIds.length > 0 && (
          <FilterChip
            ref={priceBtnRef}
            label={price ? priceBucketChipLabel(price) : t('map.filterChipPrice')}
            ariaLabel={price ? t(priceBucketLabelKey(price)) : undefined}
            active={!!price}
            expanded={openChip === 'price'}
            chip="price"
            clearLabel={`${t('map.filterChipClear')}: ${t('map.filterChipPrice')}`}
            onClear={() => onPrice(null)}
          />
        )}
        <button
          type="submit" name="chip" value="open"
          className={`${styles.filterChip} ${openOnly ? styles.filterChipSelected : ''}`}
          aria-label={t('map.filterChipOpen')}
          suppressHydrationWarning aria-pressed={openOnly}
        >
          <span className={styles.filterChipLabel}>{t('map.filterChipOpen')}</span>
        </button>
      </form>

      {preparing && <div data-first-inline="" data-inline-class={styles.pickerSheetInline}
        suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }} />}
      {preparing && (['category', 'bezirk', 'price'] as const).map(chip => (
        <div key={chip} hidden data-first-filter={chip} data-active-class={styles.pickerItemActive} data-dead-class={styles.pickerItemDead} className={styles.firstPicker}>
          <PickerContents {...labels} {...pickers[chip]} grid={chip} preview />
        </div>
      ))}
      {openChip && (
        <MapFilterPickerSheet {...labels} {...pickers[openChip]} grid={openChip} inline={inlinePicker} initialScroll={initialScroll.current} />
      )}
    </div>
  );
}

interface FilterChipProps {
  label: string;
  ariaLabel?: string;
  active: boolean;
  expanded: boolean;
  chip: ChipKind;
  /** Accessible name for the reset affordance, e.g. "Filter Bezirk zurücksetzen". */
  clearLabel: string;
  /** Drops this filter. Rendered only while the chip is active. */
  onClear: () => void;
}

const FilterChip = forwardRef<HTMLButtonElement, FilterChipProps>(function FilterChip(
  { label, ariaLabel, active, expanded, chip, clearLabel, onClear },
  ref
) {
  return (
    <span suppressHydrationWarning className={`${styles.filterChipWrap} ${active || expanded ? styles.filterChipSelected : ''}`}>
      <button
        ref={ref}
        type="submit" name="chip" value={chip}
        className={`${styles.filterChip} ${active ? styles.filterChipActive : ''}`}
        aria-label={ariaLabel ?? label}
        title={ariaLabel ?? label}
        suppressHydrationWarning aria-expanded={expanded}
        /* Without this, `aria-expanded` alone says the chip expands in place —
           it actually opens MapFilterPickerSheet, which is role="dialog"
           aria-modal="true". The "Geöffnet" chip next to these is a real toggle
           and correctly stays on aria-pressed. */
        aria-haspopup="dialog"
      >
        <span className={styles.filterChipLabel}>{label}</span>
      </button>
      {/* Sibling, not a child: a button inside a button is invalid markup and
            makes screen readers announce two controls for one chip. Clearing a
            filter otherwise meant opening the picker and hunting for "Alle". */}
      {active && (
        <button
          type="button"
          className={styles.filterChipClear}
          onClick={onClear}
          aria-label={clearLabel}
        >
          <CloseIcon />
        </button>
      )}
    </span>
  );
});
