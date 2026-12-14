import { describe, expect, it } from 'vitest';
import { berlinNow, getOpenStatus, openingRows, specialHoursSpec } from './openingHours';
import { openFirst } from './listOrder';
import type { MapRestaurant } from '../types';

const weekly = [{ days: 'Tue–Sat', hours: '18:00–00:00' }];
const holidays = [
  { from: '2026-12-14', hours: '18:00–00:00' },
  { from: '2026-12-21', hours: 'closed' },
  { from: '2026-12-28', hours: '18:00–22:00' },
  { from: '2027-01-01', through: '2027-01-11', hours: 'closed' },
];
const status = (time: string) =>
  getOpenStatus({ openingHours: weekly, specialOpeningHours: holidays }, new Date(time));

describe('Sonderöffnungszeiten', () => {
  it('ersetzt die Woche am genauen Besuchstag und fällt danach zurück', () => {
    expect(status('2026-12-14T19:00').isOpen).toBe(true);
    expect(status('2026-12-21T19:00')).toMatchObject({ isOpen: false, nextOpenDay: 'Tue' });
    expect(status('2026-12-28T19:00').isOpen).toBe(true);
    expect(status('2027-01-02T19:00')).toMatchObject({ isOpen: false, changeAt: null });
    expect(status('2027-01-11T19:00').label).toBe('Closed · Opens Tue 18:00');
    expect(status('2027-01-12T18:00').isOpen).toBe(true);
  });

  it('setzt geteilte Dienste vollständig an die Stelle des Wochentages', () => {
    const day = [{ from: '2026-12-16', hours: '12:00–14:00, 17:30–20:00' }];
    const at = (t: string) =>
      getOpenStatus(
        { openingHours: weekly, specialOpeningHours: day },
        new Date('2026-12-16T' + t)
      );
    expect(at('12:00').isOpen).toBe(true);
    expect(at('14:00').label).toBe('Closed · Opens 17:30');
    expect(at('17:30').changeAt).toBe('20:00');
    expect(at('20:00').isOpen).toBe(false);
  });

  it('beendet die Nachtschicht vor einem expliziten Schließtag um Mitternacht', () => {
    const schedule = [{ days: 'daily', hours: '18:00–01:00' }];
    const pause = [{ from: '2026-12-20', through: '2026-12-26', hours: 'closed' }];
    const at = (t: string) =>
      getOpenStatus({ openingHours: schedule, specialOpeningHours: pause }, new Date(t));
    expect(at('2026-12-19T23:59')).toMatchObject({
      isOpen: true,
      changeAt: '00:00',
      minutesUntilChange: 1,
    });
    expect(at('2026-12-20T00:00').isOpen).toBe(false);
    expect(at('2026-12-27T00:30').isOpen).toBe(false);
    expect(at('2026-12-27T18:00').isOpen).toBe(true);
  });

  it('erkennt eine zusätzliche Nachtschicht im Berliner Jahreswechsel', () => {
    const night = [{ from: '2026-12-31', hours: '20:00–02:00' }];
    const at = (utc: string) =>
      getOpenStatus({ openingHours: [], specialOpeningHours: night }, berlinNow(new Date(utc)));
    expect(at('2027-01-01T00:59Z')).toMatchObject({ isOpen: true, minutesUntilChange: 1 });
    expect(at('2027-01-01T01:00Z').isOpen).toBe(false);
    const calendar = {
      openingHours: [{ days: 'Fri', hours: 'closed' }],
      specialOpeningHours: night,
    };
    const active = berlinNow(new Date('2027-01-01T00:59Z'));
    const after = berlinNow(new Date('2027-01-01T01:00Z'));
    expect(openingRows(calendar, 'de', active).map((row) => row.isToday)).toEqual([true, false]);
    expect(specialHoursSpec(calendar, active)[0].closes).toBe('02:00');
    expect(specialHoursSpec(calendar, after)).toEqual([]);
    expect(openingRows(calendar, 'de', after)).toHaveLength(1);
  });

  it('markiert nur die Ausnahme und zeigt keine abgelaufenen Ferien als aktuelle Zeit', () => {
    const date = new Date('2027-01-05T19:00');
    const calendar = { openingHours: weekly, specialOpeningHours: holidays };
    const de = openingRows(calendar, 'de', date);
    expect(de.map((r) => r.isToday)).toEqual([true, false]);
    expect(de[0].label).toContain('01.01.2027');
    expect(openingRows(calendar, 'en', date)[0].label).toContain('2027-01-01');
    expect(openingRows(calendar, 'de', new Date('2027-01-12T19:00'))).toEqual([
      { label: 'Di–Sa', hours: '18:00–00:00', isToday: true },
    ]);
    expect(specialHoursSpec(calendar, date)).toEqual([
      {
        '@type': 'OpeningHoursSpecification',
        opens: '00:00',
        closes: '00:00',
        validFrom: '2027-01-01',
        validThrough: '2027-01-11',
      },
    ]);
  });

  it('ignoriert fehlerhafte Ausnahmen und schützt den regulären Status', () => {
    const invalid = [{ from: '2027-01-05', hours: '18:90–22:00' }];
    expect(
      getOpenStatus(
        { openingHours: weekly, specialOpeningHours: invalid },
        new Date('2027-01-05T19:00')
      ).isOpen
    ).toBe(true);
    expect(specialHoursSpec({ specialOpeningHours: invalid }, new Date('2027-01-05'))).toEqual([]);
  });

  it('sortiert den Sonderdienst vor dem regulär offenen, aber pausierenden Spot', () => {
    const a = {
      name: 'Pause',
      openingHours: weekly,
      specialOpeningHours: holidays,
    } as MapRestaurant;
    const b = {
      name: 'Extra',
      specialOpeningHours: [{ from: '2027-01-02', hours: '17:00–21:00' }],
    } as MapRestaurant;
    expect(openFirst([a, b], new Date('2027-01-02T18:00'))).toEqual([b, a]);
  });
});
