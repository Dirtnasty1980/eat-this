import { expect, it } from 'vitest';
import { nearestPins, pinSides, pinSizes } from './pinSpacing';

it('separates adjacent and shared addresses while keeping isolated spots in place', () => {
  expect(pinSides([{ x: 5, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 32 }], 18, 10)).toEqual([-1, 1, 0]);
  expect(pinSides([{ x: 40, y: 1 }, { x: 35, y: 1 }], 18, 10)).toEqual([1, -1]);
  expect(pinSides([{ x: 40, y: 1 }, { x: 35, y: 1, fixed: true }], 18, 10)).toEqual([1, 0]);
});

it('keeps projected positions stable when only the viewport moves', () => {
  const pins = [{ x: 3, y: 9 }, { x: 12, y: 5 }, { x: 30, y: 25 }];
  expect(pinSides(pins.map(p => ({ x: p.x + 123, y: p.y - 91 })), 18, 10)).toEqual(pinSides(pins, 18, 10));
});

it('reduces city artwork while keeping the same control and growing towards street zoom', () => {
  const overview = pinSizes(12);
  expect(overview).toEqual({ art: '0.46', scale: '0.79' });
  expect(pinSizes(10).scale).toBe(overview.scale);
  expect(Number(pinSizes(14).art)).toBeGreaterThan(Number(overview.art));
  expect(pinSizes(15)).toEqual({ art: '0.86', scale: '1.00' });
});

it('picks the nearest visible logo and only zooms genuinely tied neighbours', () => {
  const pin = (id: string, left: number) => ({ id, rect: { left, top: 0, width: 20, height: 20 } });
  const stack = [pin('front', 9), pin('back', 0), pin('far', 14)];
  expect(nearestPins(stack, 10, 10)).toEqual(['back']);
  expect(nearestPins(stack, 14, 10)).toEqual(['back', 'front']);
  expect(nearestPins(stack, 17, 10)).toEqual(['front']);
  expect(nearestPins(stack, 9, -2)).toEqual(['back']);
  expect(nearestPins([pin('a', 0), pin('b', 0)], 10, 10)).toEqual(['a', 'b']);
});
