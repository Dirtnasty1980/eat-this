import { expect, it } from 'vitest';
import { readOpenFilter, suggestVisitTimes, visitTime } from '../visitTime';
import { isOpenAt, visitWindow } from '../openingHours';
import { MAP_FILTER_DEFAULTS, buildMapFilterIndex, writeMapFilterParams } from '../mapFilterParams';

it('accepts Berlin today and tomorrow, including year-end and overnight shifts', () => {
  const now = new Date(2026, 11, 31, 16);
  const at = visitTime('2027-01-01T00:45', now)!;
  expect(isOpenAt({ openingHours: [{ days: 'Thu', hours: '18:00-02:00' }] }, at)).toBe(true);
  expect(visitWindow({ openingHours: [{ days: 'Thu', hours: '18:00-02:00' }] }, at)).toBe('18:00 – 02:00');
  expect(readOpenFilter('2026-12-30T12:00', now)).toBe(false);
  expect(readOpenFilter('2027-01-02T12:00', now)).toBe(false);
  expect(readOpenFilter('2026-12-31T24:00', now)).toBe(false);
  expect(readOpenFilter('1', now)).toBe(true);
  const params = new URLSearchParams('open=1&r=gazzo');
  writeMapFilterParams(params, { ...MAP_FILTER_DEFAULTS, openOnly: '2027-01-01T00:45' }, buildMapFilterIndex([]));
  expect(readOpenFilter(params.get('open'), now)).toBe('2027-01-01T00:45');
  expect(params.get('r')).toBe('gazzo');
});

it('rejects the missing hour and accepts a repeated hour in Berlin', () => {
  expect(visitTime('2027-03-28T02:30', new Date(2027, 2, 27))).toBeNull();
  expect(visitTime('2027-10-31T02:30', new Date(2027, 9, 30))?.getHours()).toBe(2);
});

it('shows only the applicable special shift and distinguishes breaks from missing hours', () => {
  const calendar = { specialOpeningHours: [{ from: '2027-01-01', hours: '12:00–14:00, 17:00–22:00' }] };
  expect(visitWindow(calendar, new Date(2027, 0, 1, 19))).toBe('17:00 – 22:00');
  expect(visitWindow(calendar, new Date(2027, 0, 1, 14))).toBe('closed');
  expect(visitWindow({}, new Date(2027, 0, 1, 19))).toBeNull();
});

it('suggests at most two nearby times on the selected day with real counts and no past times', () => {
  const now = new Date(2026, 11, 31, 16);
  const spots = ['17:45–19:00', '18:00–21:00'].map(hours => ({ openingHours: [{ days: 'Thu', hours }] }));
  expect(suggestVisitTimes(spots, true, now)).toEqual([
    { value: '2026-12-31T17:45', count: 1 }, { value: '2026-12-31T18:00', count: 2 },
  ]);
  expect(suggestVisitTimes(spots, '2026-12-31T23:00', now)).toEqual([]);
  expect(suggestVisitTimes(spots, '2026-12-31T21:15', new Date(2026, 11, 31, 21))).toEqual([]);
  expect(suggestVisitTimes(spots, '2027-01-01T00:15', now)).toEqual([]);
});
