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
import { MAP_RADII, radiusLabel, type MapRadius, type RadiusCounts } from '@/lib/map/distance';
import { searchCountLabel } from '@/lib/map/searchPresentation';
import { MUST_EATS_CATEGORY } from '@/lib/map/mapFilterParams';
import type { MapCategory } from '@/lib/types';
import MapFilterPickerSheet, { PickerContents, type PickerItem } from './MapFilterPickerSheet';
import styles from './MapFilters.module.css';
import VisitTimePicker from './VisitTimePicker';
import { useBerlinMinute } from '@/lib/map/useBerlinMinute';
import { dateKey } from '@/lib/map/openingHours';
import { visitDayLabel, type OpenFilter } from '@/lib/map/visitTime';
import { CloseIcon } from './icons';

export interface NearbyFilter {
  radius: MapRadius | null;
  counts: RadiusCounts;
  select: (radius: MapRadius | null) => void;
}

interface Props {
  nearby?: NearbyFilter;
  areaActive?: boolean;
  clearSaved?: () => void;
  headerRef: Ref<HTMLDivElement | null>;
  /** The sheet's drag handle. It sits in this bar because the bar sticks: deep
   *  in the list the handle is the way back to the map (useHandleScrollDrag),
   *  so it must never scroll away. */
  grabber: ReactNode;
  searchCount: number;
  narrowed?: boolean;
  onResetFilters?: () => void;

  categories: CategoryDef[];
  category: MapCategory;
  onCategoryChange: (c: MapCategory) => void;

  initialBerlinTime?: Date;
  openOnly: OpenFilter;
  onOpenOnly: (next: OpenFilter) => void;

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

type ChipKind = 'category' | 'bezirk' | 'price' | 'radius';

interface FirstFilterForm extends HTMLFormElement {
  hasController?: boolean;
  pendingAction?: HTMLButtonElement;
  claimPicker?: () => { open?: ChipKind; scroll?: number; pending: Map<ChipKind, string> };
}

export default function MapListHeader({
  headerRef,
  areaActive,
  nearby,
  clearSaved,
  grabber,
  searchCount,
  narrowed,
  onResetFilters,
  categories,
  category,
  onCategoryChange,
  initialBerlinTime,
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

  const planned = typeof openOnly === 'string' ? openOnly : null;
  const minute = useBerlinMinute(!!planned) ?? initialBerlinTime;
  const day = planned && minute ? visitDayLabel(planned.slice(0, 10), dateKey(minute), loc) : null;
  const openBtnRef = useRef<HTMLButtonElement>(null);
  const [openChip, setOpenChip] = useState<ChipKind | 'open' | null>(null);
  const initialScroll = useRef<number | undefined>(undefined);
  const form = useRef<FirstFilterForm>(null);
  const [preparing, setPreparing] = useState(true);
  const categoryBtnRef = useRef<HTMLButtonElement>(null);
  const bezirkBtnRef = useRef<HTMLButtonElement>(null);
  const priceBtnRef = useRef<HTMLButtonElement>(null);
  const radiusBtnRef = useRef<HTMLButtonElement>(null);
  const radius = nearby?.radius;
  useEffect(() => {
    if (!nearby && openChip === 'radius') setOpenChip(null);
  }, [nearby, openChip]);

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
      return { value, label, count: hits, disabled: hits === 0 };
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
    radius: {
      title: t('map.nearbyTitle'),
      items: MAP_RADII.map(limit => ({
        value: String(limit), label: radiusLabel(limit), count: nearby?.counts[limit],
      })),
      selectedValue: radius ? String(radius) : null,
      anchorEl: radiusBtnRef.current, allCount: nearby?.counts.all,
      onSelect: (v: string | null) => nearby?.select(MAP_RADII.find(limit => String(limit) === v) ?? null),
    },
    category: {
      title: t('map.pickerCategoryTitle'), items: categoryItems, allCount: optionCounts.all.category,
      selectedValue: category === 'All' ? null : category, anchorEl: categoryBtnRef.current,
      onSelect: (v: string | null) => onCategoryChange(v ?? 'All'),
    },
    bezirk: {
      title: t('map.pickerBezirkTitle'), items: bezirkItems, selectedValue: bezirk,
      allCount: optionCounts.all.bezirk, anchorEl: bezirkBtnRef.current, onSelect: onBezirk,
    },
    price: {
      title: t('map.pickerPriceTitle'), items: priceItems, selectedValue: price,
      allCount: optionCounts.all.price,
      anchorEl: priceBtnRef.current, onSelect: onPrice,
    },
  };
  const labels = {
    allLabel: t('map.filterAll'), closeAriaLabel: t('map.pickerClose'), onClose: () => setOpenChip(null),
  };
  const applySelection = useEffectEvent((pending: Map<ChipKind, string>) => {
    for (const [chip, value] of pending) {
      const picker = pickers[chip];
      if (!value || picker.items.some((item: PickerItem) => item.value === value && !item.disabled)) {
        picker.onSelect(value || null);
      }
    }
  });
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
    applySelection(early.pending);
  }, []);

  useEffect(() => {
    const bar = form.current;
    const button = bar?.pendingAction;
    if (!bar || !button) return;
    delete bar.pendingAction;
    // The parent binds the phone handle in the same round of effects.
    queueMicrotask(() => { if (button.isConnected) button.click(); });
  }, []);

  return (
    /* The grip stays reachable while reading. Touches on the filters keep
       native scrolling; only the grip owns the sheet-drag gesture. */
    <div ref={headerRef} className={styles.listHeader} data-sheet-grab-zone="">
      <div className={styles.filterTools}>
        {grabber}
        <span className={styles.searchCount} data-search-count="" data-narrowed={narrowed || undefined} aria-live="polite" suppressHydrationWarning>
          {searchCountLabel(searchCount, loc) || (areaActive || radius ? (loc === 'de' ? '0 Treffer' : '0 results') : '')}
        </span>
        <button type="button" className={`et-btn et-btn-sm et-btn-text ${styles.resetFilters}`}
          data-reset-filters="" hidden={!onResetFilters} suppressHydrationWarning
          onClick={() => {
            setOpenChip(null);
            onResetFilters?.();
            categoryBtnRef.current?.focus({ preventScroll: true });
          }}>
          {t('map.filterResetAll')}
        </button>
      </div>
      <form
        ref={form}
        className={styles.filterChipRow}
        data-filter-chip-row="" data-selected-class={styles.filterChipSelected}
        action={fields => {
          // React replays a native submit made during the controller download.
          const chip = fields.get('chip');
          if (chip === 'open' || chip === 'category' || chip === 'bezirk' || chip === 'price' || chip === 'radius') {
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
        {nearby && (
          <FilterChip
            ref={radiusBtnRef}
            label={radius ? radiusLabel(radius) : t('map.nearbyChip')}
            ariaLabel={radius ? `${t('map.nearbyTitle')}, ${radiusLabel(radius)}` : t('map.nearbyTitle')}
            active={!!radius}
            expanded={openChip === 'radius'}
            chip="radius"
            clearLabel={`${t('map.filterChipClear')}: ${t('map.nearbyChip')}`}
            onClear={() => nearby.select(null)}
          />
        )}
        <FilterChip
          chip="open"
          ref={openBtnRef}
          label={planned && day ? `${day} ${planned.slice(11)}` : t('map.filterChipOpen')}
          active={!!openOnly}
          expanded={openChip === 'open'}
          clearLabel={`${t('map.filterChipClear')}: ${t('map.filterChipOpen')}`}
          onClear={() => { setOpenChip(null); onOpenOnly(false); }}
        />
      </form>
      {openChip === 'open' && (
        <MapFilterPickerSheet grid="open" title={t('map.filterChipOpen')}
          inline={inlinePicker} anchorEl={openBtnRef.current} onClose={labels.onClose} closeAriaLabel={labels.closeAriaLabel}>
          <VisitTimePicker spots={optionCounts.timeCandidates} value={openOnly} locale={loc} onChange={onOpenOnly} onClose={labels.onClose} />
        </MapFilterPickerSheet>
      )}

      {preparing && <div data-first-inline="" data-inline-class={styles.pickerSheetInline}
        suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }} />}
      {preparing && (['category', 'bezirk', 'price'] as const).map(chip => (
        <div key={chip} hidden data-first-filter={chip} data-active-class={styles.pickerItemActive} data-dead-class={styles.pickerItemDead} className={styles.firstPicker}>
          <PickerContents {...labels} {...pickers[chip]} grid={chip} preview />
        </div>
      ))}
      {openChip && openChip !== 'open' && (
        <MapFilterPickerSheet {...labels} {...pickers[openChip]} grid={openChip} inline={inlinePicker} initialScroll={initialScroll.current} />
      )}
    </div>
  );
}

type FilterChipProps = {
  label: string;
  ariaLabel?: string;
  active: boolean;
  expanded: boolean;
  chip: ChipKind | 'open';
  /** Accessible name for the reset affordance, e.g. "Filter Bezirk zurücksetzen". */
  clearLabel: string;
  /** Drops this filter. Rendered only while the chip is active. */
  onClear: () => void;
};

const FilterChip = forwardRef<HTMLButtonElement, FilterChipProps>(function FilterChip(
  { label, ariaLabel, active, expanded, chip, clearLabel, onClear },
  ref
) {
  const name = ariaLabel ?? label;
  const wrap = useRef<HTMLSpanElement>(null);
  const wasExpanded = useRef(false);
  useLayoutEffect(() => {
    const closed = wasExpanded.current && !expanded;
    wasExpanded.current = expanded;
    const chip = wrap.current;
    const row = chip?.parentElement;
    // A longer value can push its reset control out of the row. Move only
    // the horizontal rail, leaving the sheet and document at their stops.
    if (!closed || !chip || !row || row.scrollWidth <= row.clientWidth) return;
    const bounds = row.getBoundingClientRect();
    const box = chip.getBoundingClientRect();
    if (box.right > bounds.right) row.scrollLeft += Math.ceil(box.right - bounds.right);
    else if (box.left < bounds.left) row.scrollLeft -= Math.ceil(bounds.left - box.left);
  }, [expanded]);
  return (
    <span ref={wrap} data-open-filter={chip === 'open' ? '' : undefined} suppressHydrationWarning className={`${styles.filterChipWrap} ${active || expanded ? styles.filterChipSelected : ''}`}>
      <button
        ref={ref}
        type="submit" name="chip" value={chip}
        className={`${styles.filterChip} ${active ? styles.filterChipActive : ''}`}
        aria-label={name}
        title={name}
        suppressHydrationWarning aria-expanded={expanded}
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
