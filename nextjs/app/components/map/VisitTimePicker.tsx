'use client';
import { useMemo, useState } from 'react';
import { useBerlinMinute } from '@/lib/map/useBerlinMinute';
import { filterOptionName } from '@/lib/map/searchPresentation';
import type { MapRestaurant } from '@/lib/types';
import { berlinNow, dateKey, isOpenAt } from '@/lib/map/openingHours';
import { visitDayLabel, visitTime, type OpenFilter } from '@/lib/map/visitTime';
import styles from './MapFilters.module.css';

interface Props {
  spots: MapRestaurant[];
  value: OpenFilter;
  onClose: () => void;
  onChange: (value: OpenFilter) => void;
  locale: 'de' | 'en';
}

export default function VisitTimePicker({ spots, value, onChange, onClose, locale }: Props) {
  const minute = useBerlinMinute();
  const now = minute ?? berlinNow();
  const openCount = useMemo(() => spots.filter(spot => isOpenAt(spot, now)).length, [spots, now]);
  const today = dateKey(now);
  const [day, setDay] = useState(typeof value === 'string' ? value.slice(0, 10) : null);
  const [time, setTime] = useState(typeof value === 'string' ? value.slice(11) : '20:00');
  const [invalid, setInvalid] = useState(false);
  const de = locale === 'de';
  const apply = (next: OpenFilter) => {
    onChange(next);
    onClose();
  };
  const choices = [
    { key: false, count: spots.length, label: de ? 'Alle' : 'All' },
    { key: true, count: openCount, label: de ? 'Jetzt geöffnet' : 'Open now' },
    ...[today, dateKey(now, 1)].map(key => ({ key, count: undefined, label: visitDayLabel(key, today, locale) })),
  ];
  return (
    <form className={styles.timeOptions} onSubmit={event => {
      event.preventDefault();
      if (!day) return;
      const selection = day + 'T' + time;
      if (!visitTime(selection, berlinNow())) return setInvalid(true);
      apply(selection);
    }}>
      {choices.map(({ key, label, count }) => {
        const active = (day ?? value) === key;
        return (
          <button key={String(key)} type="button" aria-pressed={active}
            aria-label={count === undefined ? undefined : filterOptionName(label, count)}
            className={`${styles.pickerItem} ${active ? styles.pickerItemActive : ''}`}
            onClick={() => {
              if (typeof key === 'boolean') return apply(key);
              setDay(key);
              setInvalid(false);
            }}>
            <span className={styles.pickerItemLabel}>
              <span>{label}</span>
              {count !== undefined && <>{' '}<span data-option-count="" className={styles.hitCount}>{count}</span></>}
            </span>
          </button>
        );
      })}
      {day && (
        <>
          <label className={styles.timeField}>
            {de ? 'Berliner Zeit' : 'Berlin time'}
            <input type="time" required value={time} onChange={event => { setTime(event.target.value); setInvalid(false); }} />
          </label>
          {invalid && <p role="alert">{de ? 'Bitte wähle eine gültige Berliner Uhrzeit.' : 'Choose a valid Berlin time.'}</p>}
          <button type="submit" className="et-btn et-btn-accent">{de ? 'Spots anzeigen' : 'Show spots'}</button>
        </>
      )}
    </form>
  );
}
