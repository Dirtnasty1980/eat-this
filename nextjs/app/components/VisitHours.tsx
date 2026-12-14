'use client';

import { Fragment } from 'react';
import { type OpeningCalendar, isClosedSlot, localizeOpeningHours, openingRows, withDash } from '@/lib/map/openingHours';
import { useBerlinMinute } from '@/lib/map/useBerlinMinute';
import styles from './VisitHours.module.css';

interface Props {
  calendar: OpeningCalendar;
  locale: 'de' | 'en';
  expanded?: boolean;
}

function hours(slot: { hours: string }, locale: Props['locale']) {
  return withDash(localizeOpeningHours(slot.hours, locale));
}

export default function VisitHours({ calendar, locale, expanded = false }: Props) {
  const now = useBerlinMinute(!!calendar.openingHours?.length || !!calendar.specialOpeningHours?.length);
  const rows = openingRows(calendar, locale, now);
  if (!rows.length) return null;
  const title = locale === 'de' ? 'Öffnungszeiten' : 'Opening hours';
  const schedule = (
    <dl aria-label={title}>
      {rows.map((slot, index) => (
        <div key={index} aria-current={slot.isToday ? 'date' : undefined}>
          <dt>
            {slot.label}
            {slot.throughLabel && <> –<br />{slot.throughLabel}</>}
          </dt>
          <dd className={isClosedSlot(slot.hours) ? styles.closed : undefined}>
            {hours(slot, locale).split(/,\s*/).map((range, i) => <span key={i}>{range}</span>)}
          </dd>
        </div>
      ))}
    </dl>
  );
  if (expanded) {
    return (
      <div className={styles.schedule}>
        <h3>{title}</h3>
        {schedule}
      </div>
    );
  }
  const today = rows.filter(row => row.isToday).map(row => hours(row, locale)).filter(Boolean).join(', ');
  const label = today ? (locale === 'de' ? 'Heute ' : 'Today ') + today : title;

  return (
    <details className={styles.hours}>
      <summary aria-label={today ? `${title} · ${label}` : title}>
        <span>
          {label.split(', ').map((range, i, ranges) => (
            <Fragment key={i}>
              {i > 0 && ' '}
              <span>{range}{i < ranges.length - 1 && ','}</span>
            </Fragment>
          ))}
        </span>
      </summary>
      {schedule}
    </details>
  );
}
