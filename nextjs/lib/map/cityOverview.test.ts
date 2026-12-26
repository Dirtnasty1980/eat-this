import { gunzipSync } from 'node:zlib';
import { readFileSync, existsSync } from 'node:fs';
import labels from './phoneLabels.json';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import type { StyleSpecification } from 'maplibre-gl';
import { addOverviewBacking, cityOverviewStyle, OVERVIEW_GRID, OVERVIEW_LAYER, PHONE_VIEW, phoneArtwork, fitsPhoneArtwork } from './cityOverview';

describe('the Berlin map overview', () => {
  for (const theme of ['light', 'dark'] as const) {
    it('covers the initial ' + theme + ' viewport with vector geometry', async () => {
      expect(fitsPhoneArtwork({ x: 49.9, y: 51.54 })).toBe(true);
      expect(fitsPhoneArtwork({ x: 63, y: 56 })).toBe(false);
      const path = 'public' + phoneArtwork(theme).split('?')[0];
      const bytes = readFileSync(path);
      expect(bytes.length).toBeLessThan(80 * 1024);
      const svg = gunzipSync(bytes);
      const { width, height, format } = await sharp(svg).metadata();
      expect([width, height, format]).toEqual([PHONE_VIEW.width, PHONE_VIEW.height, 'svg']);
      const xml = svg.toString();
      expect(xml).toContain('road-primary');
      expect(labels.some(label => label.name === 'BERLIN')).toBe(true);
      expect(xml).not.toMatch(/<(image|script|foreignObject)\b/i);
    });
    it('delivers three physical pixels per CSS pixel across the ' + theme + ' phone view', async () => {
      const dir = 'public/basemap/overview/' + theme + '/';
      for (const file of ['4400-2686.webp', '4400-2687.webp', '4401-2686.webp', '4401-2687.webp']) {
        const { width, height } = await sharp(dir + file).metadata();
        expect(width).toBe(OVERVIEW_GRID.tileSize * 3);
        expect(height).toBe(width);
      }
    });
    it('has a complete ' + theme + ' overview underneath its incoming vector layers', () => {
      const overview = cityOverviewStyle(theme, 'https://example.test');
      const vector = JSON.parse(readFileSync('public/basemap/' + (theme === 'dark' ? 'style-dark.json' : 'style.json'), 'utf8')) as StyleSpecification;
      const preparing = cityOverviewStyle(theme, 'https://example.test', true);
      expect(preparing.sources.carto).toEqual(vector.sources.carto);
      expect(preparing.layers.some(layer => 'source' in layer && layer.source === 'carto')).toBe(false);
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
