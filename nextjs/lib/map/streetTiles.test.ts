import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { expect, test } from 'vitest';
import { STREET_GRIDS, streetTileUrl } from './streetTiles';

const origin = 'https://www.eatthisdot.com';
const template = 'https://tiles.openfreemap.org/planet/version';

test.each(STREET_GRIDS)('local zoom $zoom tiles contain real Berlin streets', ({ zoom, x, y, size }) => {
  for (let i = x; i < x + size; i++) {
    for (let j = y; j < y + size; j++) {
      const address = new URL(streetTileUrl(template + '/' + zoom + '/' + i + '/' + j + '.pbf', origin));
      expect(address.origin).toBe(origin);
      const data = gunzipSync(readFileSync('public' + address.pathname));
      const { layers } = new VectorTile(new PbfReader(data));
      expect(layers.transportation.length).toBeGreaterThan(0);
      if (zoom === 14) expect(layers.transportation_name.length).toBeGreaterThan(0);
    }
  }
});

test('other regions, zooms and providers keep their URL', () => {
  for (const url of [template + '/14/8780/5374.pbf', template + '/13/4420/2687.pbf', template + '/10/550/336.pbf',
    'https://example.test/planet/version/14/8802/5374.pbf']) {
    expect(streetTileUrl(url, origin)).toBe(url);
  }
});
