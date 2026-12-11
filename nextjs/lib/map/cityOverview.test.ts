import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StyleSpecification } from 'maplibre-gl';
import { addOverviewBacking, cityOverviewStyle, overviewFits, OVERVIEW_GRID, OVERVIEW_LAYER, tileLongitude } from './cityOverview';

describe('the Berlin map overview', () => {
  it('only uses the cached scale when the entire view is covered', () => {
    expect(overviewFits(12, 13.35, 52.49, 13.44, 52.55)).toBe(true);
    expect(overviewFits(14, 13.35, 52.49, 13.44, 52.55)).toBe(false);
    expect(overviewFits(12, tileLongitude(OVERVIEW_GRID.x) - .001, 52.49, 13.44, 52.55)).toBe(false);
  });
  for (const theme of ['light', 'dark'] as const) {
    it('has a complete ' + theme + ' overview underneath its incoming vector layers', () => {
      const overview = cityOverviewStyle(theme, 'https://example.test');
      const vector = JSON.parse(readFileSync('public/basemap/' + (theme === 'dark' ? 'style-dark.json' : 'style.json'), 'utf8')) as StyleSpecification;
      const style = addOverviewBacking(vector, overview);
      expect(style.layers.slice(3)).toEqual(vector.layers.slice(1));
      expect(style.layers[2].id).toBe(OVERVIEW_LAYER);
      expect(style.sources.carto.type).toBe('vector');
      const dir = 'public/basemap/overview/' + theme + '/';
      expect(existsSync(dir + 'city.webp')).toBe(true);
      for (let x = OVERVIEW_GRID.x; x < OVERVIEW_GRID.x + OVERVIEW_GRID.columns; x++) {
        for (let y = OVERVIEW_GRID.y; y < OVERVIEW_GRID.y + OVERVIEW_GRID.rows; y++) {
          expect(existsSync(dir + x + '-' + y + '.webp')).toBe(true);
        }
      }
    });
  }
});
