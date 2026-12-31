import { berlinNow, dateKey, isOpenAt, type OpeningCalendar } from './openingHours';

/** false = alle, true = jetzt, sonst Datum und Uhrzeit der Berliner Wanduhr. */
export type OpenFilter = boolean | string;

export function visitTime(value: string, now: Date): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const day = value.slice(0, 10);
  if (day !== dateKey(now) && day !== dateKey(now, 1)) return null;
  // Nur echte Berliner Uhrzeiten akzeptieren, auch beim Sprung in die Sommerzeit.
  for (const offset of ['+01:00', '+02:00']) {
    const local = berlinNow(new Date(value + offset));
    if (dateKey(local) === day && local.getHours() === Number(value.slice(11, 13))
      && local.getMinutes() === Number(value.slice(14))) return local;
  }
  return null;
}

export function readOpenFilter(value: string | null, now?: Date): OpenFilter {
  if (!value || value === '1') return value === '1';
  return visitTime(value, now ?? berlinNow()) ? value : false;
}

export function visitDayLabel(day: string, today: string, locale: 'de' | 'en') {
  if (day === today) return locale === 'de' ? 'Heute' : 'Today';
  return locale === 'de' ? 'Morgen' : 'Tomorrow';
}

export function suggestVisitTimes(spots: OpeningCalendar[], value: OpenFilter, now: Date) {
  const at = typeof value === 'string' ? visitTime(value, now) : value ? now : null;
  if (!at || !spots.length) return [];
  const day = dateKey(at);
  const target = at.getHours() * 60 + at.getMinutes();
  const earliest = day === dateKey(now) ? now.getHours() * 60 + now.getMinutes() : 0;
  const results: { value: string; count: number }[] = [];
  for (let gap = 15; gap <= 120; gap += 15) {
    for (const minute of [target + gap, target - gap]) {
      if (minute < earliest || minute >= 1440) continue;
      const time = String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
      const value = day + 'T' + time;
      const candidate = visitTime(value, now);
      if (!candidate) continue;
      const count = spots.filter(spot => isOpenAt(spot, candidate)).length;
      if (count) results.push({ value, count });
      if (results.length === 2) return results;
    }
  }
  return results;
}
