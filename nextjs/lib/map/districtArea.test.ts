import { expect, it } from 'vitest';
import geography from '@/lib/berlin-discovery-map.json';
import { districtArea } from './districtArea';

it('fits and draws the same closed rings for every Berlin district', () => {
  for (const region of geography.regions) {
    const area = districtArea(region.name)!;
    const rings = area.geometry.coordinates.map(([ring]) => ring);
    expect(rings.length).toBe(region.path.split('M').length - 1);
    for (const ring of rings) {
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring[0]).toEqual(ring.at(-1));
    }
    expect(area.points).toEqual(rings.flat().map(([lng, lat]) => ({ lng, lat })));
    expect(area.points.every(({ lng, lat }) => lng > 13 && lng < 13.9 && lat > 52.3 && lat < 52.8)).toBe(true);
  }
  expect(districtArea('unknown')).toBeNull();
});
