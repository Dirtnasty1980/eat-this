import { expect, it, vi } from 'vitest';
import { bestRecovery, recoveryLabels } from '../filterRecovery';
import { distanceLabel } from '../distance';

it('removes just one filter and prefers the most useful change', () => {
  const clear = vi.fn();
  const option = bestRecovery(chip => ({ price: 2, open: 4, bezirk: 1, category: 3 })[chip], clear)!;
  expect(option.chip).toBe('open');
  expect(recoveryLabels(option, 'de').title).toBe('4 Treffer ohne „Geöffnet“');
  option.remove();
  expect(clear).toHaveBeenCalledExactlyOnceWith('open');
});

it('preserves the area on a tie, handles the singular and skips unhelpful options', () => {
  expect(bestRecovery(() => 0, vi.fn())).toBeUndefined();
  const option = bestRecovery(() => 1, vi.fn())!;
  expect(recoveryLabels(option, 'en').title).toBe('1 result without the price filter');
});

it('rounds distances and localises the decimal separator', () => {
  expect(distanceLabel(7, 'de')).toBe('< 10\u00a0m');
  expect(distanceLabel(493, 'en')).toBe('490\u00a0m');
  expect(distanceLabel(995, 'de')).toBe('1\u00a0km');
  expect(distanceLabel(1234, 'de')).toBe('1,2\u00a0km');
  expect(distanceLabel(1234, 'en')).toBe('1.2\u00a0km');
});
