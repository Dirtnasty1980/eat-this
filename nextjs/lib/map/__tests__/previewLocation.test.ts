import { expect, it } from 'vitest';
import { previewLocation } from '../previewLocation';

it('uses a nearby station and falls back to the street away from transit', () => {
  expect(previewLocation({ lng: 13.30732, lat: 52.5, district: 'Wilmersdorf' })).toBe('Adenauerplatz · Wilmersdorf');
  expect(previewLocation({ lng: 13, lat: 52, address: 'Am Park 8–10, Berlin', district: 'Mitte' })).toBe('Am Park · Mitte');
});
