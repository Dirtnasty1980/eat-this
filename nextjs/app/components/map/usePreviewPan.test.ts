import { expect, it } from 'vitest';
import { previewOffset } from './usePreviewPan';

const phone = { left: 8, right: 312, top: 62, bottom: 292 };
const card = { left: 12, right: 308, top: 70, bottom: 194 };

it('only nudges the pin by the missing clearance and keeps visible pins still', () => {
  expect(previewOffset({ left: 72, right: 151, top: 155, bottom: 206 }, phone, card)).toEqual([0, -47]);
  expect(previewOffset({ left: 72, right: 151, top: 205, bottom: 254 }, phone, card)).toEqual([0, 0]);
  expect(previewOffset({ left: 291, right: 341, top: 290, bottom: 332 }, phone, card)).toEqual([29, 40]);
});

it('chooses a shorter sideways move on a wide map', () => {
  const view = { ...phone, right: 1060, bottom: 750 };
  const preview = { ...card, left: 350, right: 710 };
  expect(previewOffset({ left: 696, right: 760, top: 116, bottom: 157 }, view, preview)).toEqual([-22, 0]);
});
