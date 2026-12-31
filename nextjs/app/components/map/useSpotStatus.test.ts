import { expect, it } from 'vitest';
import { upcomingChange } from './useSpotStatus';

it('shows only the last half-hour and keeps unknown times out of the countdown', () => {
  const status = { label: 'Geschlossen', minutesUntilChange: 30, changeAt: '00:05', nextOpenDay: 'Mi', isOpen: false };
  expect(upcomingChange(status, 'de')).toBe('Öffnet in 30 Min.');
  expect(upcomingChange({ ...status, isOpen: true, minutesUntilChange: 1 }, 'de')).toBe('Schließt in 1 Min.');
  expect(upcomingChange({ ...status, isOpen: true }, 'en')).toBe('Closes in 30 min');
  expect(upcomingChange(status, 'en')).toBe('Opens in 30 min');
  for (const minutesUntilChange of [null, 0, 31, 1440]) {
    expect(upcomingChange({ ...status, minutesUntilChange }, 'de')).toBeNull();
  }
  expect(upcomingChange(null, 'de')).toBeNull();
});
