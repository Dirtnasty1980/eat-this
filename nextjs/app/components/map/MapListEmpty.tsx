'use client';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useBerlinMinute } from '@/lib/map/useBerlinMinute';
import { dateKey } from '@/lib/map/openingHours';
import { suggestVisitTimes, visitDayLabel, type OpenFilter } from '@/lib/map/visitTime';
import type { MapRestaurant } from '@/lib/types';
import { radiusLabel, type MapRadius } from '@/lib/map/distance';
import { searchCountLabel } from '@/lib/map/searchPresentation';
import { revealPhoneSearch } from '@/lib/map/phoneSearchPanel';
import { useTranslations } from 'next-intl';
import { useTranslation } from '@/lib/i18n';
import { type FilterRecovery, recoveryLabels } from '@/lib/map/filterRecovery';
import styles from './MapListEmpty.module.css';

export interface RadiusExpansion {
  radius: MapRadius;
  count: number;
  apply: () => void;
}

export interface VisitAlternatives {
  spots: MapRestaurant[];
  value: OpenFilter;
  initial?: Date;
  select: (value: OpenFilter) => void;
}

interface Props {
  visit?: VisitAlternatives;
  expansion?: RadiusExpansion;
  recovery?: FilterRecovery;
  heading?: string;
  areaMessage?: string;
  /** Die Suchanfrage, wenn eine läuft. */
  query?: string;
  /** Die Suche hat vor Anwendung der Filter mindestens einen Treffer. */
  hasQueryMatch?: boolean;
  /** Räumt die Chips ab, die Anfrage bleibt. */
  onResetFilters?: () => void;
  /** Leert die Suche, die Chips bleiben. */
  onClearSearch?: () => void;
}

export default function MapListEmpty({
  visit,
  recovery,
  heading,
  areaMessage,
  expansion,
  query,
  hasQueryMatch = false,
  onResetFilters,
  onClearSearch,
}: Props) {
  const { t, lang } = useTranslation();
  /* Für die Zeilen mit Platzhalter direkt next-intl: der `t` aus lib/i18n
     nimmt nur einen Schlüssel, keine Werte. Dasselbe Paar nutzt
     MustEatDetailMobile. */
  const tMap = useTranslations('map');
  const expansionRadius = expansion?.radius;
  const actionRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = actionRef.current;
    if (!button) return;
    const sheet = button.closest('[data-map-sheet]');
    const first = sheet?.querySelector('[data-recommendation]');
    if (button.getBoundingClientRect().bottom > window.innerHeight ||
        (!expansionRadius && first && first.getBoundingClientRect().top > window.innerHeight - 80)) {
      revealPhoneSearch(sheet);
    }
  }, [recovery?.chip, query, hasQueryMatch, heading, expansionRadius]);
  const clock = useBerlinMinute(!!visit) ?? visit?.initial;
  const spots = visit?.spots;
  const value = visit?.value;
  const times = useMemo(() => spots && value && clock ? suggestVisitTimes(spots, value, clock) : [],
    [spots, value, clock]);
  const locale = lang === 'en' ? 'en' : 'de';
  const planned = typeof value === 'string' && clock
    ? { day: visitDayLabel(value.slice(0, 10), dateKey(clock), locale).toLowerCase(), time: value.slice(11) }
    : null;
  const noMatch = planned && (locale === 'de'
    ? `Kein Treffer für ${planned.day} um ${planned.time} Uhr`
    : `No matches for ${planned.day} at ${planned.time}`);
  const alternatives = visit && times.length > 0 && (
    <div className={styles.times}>
      {times.map(time => (
        <button type="button" className="et-btn et-btn-sm" key={time.value} data-visit-alternative={time.value}
          onClick={() => visit.select(time.value)}>
          {time.value.slice(11)} · {searchCountLabel(time.count, lang === 'en' ? 'en' : 'de')}
        </button>
      ))}
    </div>
  );
  if (areaMessage) {
    const limit = expansionRadius && radiusLabel(expansionRadius);
    return (
      <div className={styles.esBlock} role="status" data-alternatives="">
        <h3 className="et-info-title">{areaMessage}</h3>
        {alternatives}
        {expansion && (
          <button type="button" ref={actionRef} className="et-btn et-btn-sm" data-expand-radius={expansion.radius}
            onClick={expansion.apply}>
            {lang === 'en' ? `Expand to ${limit}` : `Auf ${limit} erweitern`}
            {' · '}{searchCountLabel(expansion.count, lang === 'en' ? 'en' : 'de')}
          </button>
        )}
      </div>
    );
  }
  if (recovery) {
    const { title, action } = recoveryLabels(recovery, locale);
    const relaxTime = noMatch && recovery.chip === 'open';
    const hits = searchCountLabel(recovery.count, locale);
    return (
      <div className={styles.esBlock} role="status" data-recovery="" data-alternatives={heading && ''}>
        <h3 className="et-info-title">{noMatch ?? title}</h3>
        {noMatch && !relaxTime && <p className={styles.esSub}>{title}</p>}
        {alternatives}
        <div className={styles.esActions}>
          <button type="button" className={`et-btn ${styles.esBtnPrimary}`}
            ref={actionRef} data-relax-filter={recovery.chip} onClick={recovery.remove}>
            {relaxTime
              ? locale === 'de' ? `${hits} ohne Zeitfilter` : `${hits} without time filter`
              : action}
          </button>
        </div>
      </div>
    );
  }
  const suche = (query ?? '').trim();
  const istSuche = suche.length > 0;

  const zustand = istSuche ? (hasQueryMatch ? 'both' : 'search') : 'filter';
  const kicker = {
    both: t('map.emptyKickerBoth'),
    search: t('map.emptyKickerSearch'),
    filter: t('map.emptyKickerFilter'),
  }[zustand];
  const text = {
    both: tMap('emptyBodyBoth', { query: suche }),
    search: tMap('emptyBodySearch', { query: suche }),
    filter: t('map.emptyBodyFilter'),
  }[zustand];
  const onReset = zustand === 'search' ? onClearSearch : onResetFilters;

  return (
    <div className={styles.esBlock} role="status" data-alternatives={heading && ''}>
      {!heading && <span className="et-info-kicker">{kicker}</span>}
      <h3 className="et-info-title">{noMatch ?? heading ?? t('map.emptyTitle')}</h3>
      {noMatch && heading && <p className={styles.esSub}>{heading}</p>}
      {!heading && <p className={styles.esSub}>{text}</p>}
      {alternatives}
      {onReset && (
        <div className={styles.esActions}>
          <button type="button" ref={actionRef} className={heading ? 'et-btn et-btn-sm et-btn-text' : `et-btn ${styles.esBtnPrimary}`} onClick={onReset}>
            {t(zustand === 'search' ? 'map.emptyResetSearch' : 'map.emptyReset')}
          </button>
        </div>
      )}
    </div>
  );
}
