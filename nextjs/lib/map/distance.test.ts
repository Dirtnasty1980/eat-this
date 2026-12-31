import { describe, it, expect } from 'vitest';
import {
  distanceLabel,
  MAP_RADII, nextRadius, radiusArea,
  haversineDistance,
  formatWalkingTime,
} from './distance';

describe('haversineDistance', () => {
  it('returns 0 for identical coordinates', () => {
    expect(haversineDistance(52.52, 13.405, 52.52, 13.405)).toBe(0);
  });

  it('calculates ~1600m between Alexanderplatz and Ostbahnhof', () => {
    const dist = haversineDistance(52.5219, 13.4132, 52.5107, 13.4341);
    expect(dist).toBeGreaterThan(1400);
    expect(dist).toBeLessThan(2000);
  });
});

describe('formatWalkingTime', () => {
  it('localizes a short walk and the distance from the visitor', () => {
    expect(formatWalkingTime(570, 'en')).toBe('8 min');
    expect(distanceLabel(6, 'de')).toBe('< 10\u00a0m');
    expect(distanceLabel(992, 'en')).toBe('990\u00a0m');
    expect(distanceLabel(1249, 'de')).toBe('1,2\u00a0km');
    expect(distanceLabel(1249, 'en')).toBe('1.2\u00a0km');
  });
  it('rounds up so short walks read as at least 1 Min', () => {
    expect(formatWalkingTime(50)).toBe('1 Min');
  });

  it('returns minutes within the 1600m comfort threshold', () => {
    expect(formatWalkingTime(800)).toBe('10 Min');
    expect(formatWalkingTime(1600)).toBe('20 Min');
  });

  it('returns null beyond the 1600m walking threshold', () => {
    expect(formatWalkingTime(1601)).toBeNull();
    expect(formatWalkingTime(5000)).toBeNull();
  });
});

describe('nearby area', () => {
  it.each(MAP_RADII)('closes the ring at exactly %d m from its centre', metres => {
    const center = { lat: 52.5399, lng: 13.4024 };
    const { geometry, points } = radiusArea(center, metres);
    const [ring] = geometry.coordinates;
    expect(ring[0]).toEqual(ring.at(-1));
    expect(ring.slice(0, -1)).toEqual(points.map(p => [p.lng, p.lat]));
    for (const [lng, lat] of ring) {
      expect(haversineDistance(center.lat, center.lng, lat, lng)).toBeCloseTo(metres, 4);
    }
  });

  it('only offers the smallest wider radius that has matches', () => {
    const counts = { 500: 0, 1000: 4, 2000: 18, all: 20 };
    expect(nextRadius(500, counts)).toBe(1000);
    expect(nextRadius(500, { ...counts, 1000: 0 })).toBe(2000);
    expect(nextRadius(1000, { ...counts, 1000: 0, 2000: 0 })).toBeUndefined();
    expect(nextRadius(2000, counts)).toBeUndefined();
  });
});
