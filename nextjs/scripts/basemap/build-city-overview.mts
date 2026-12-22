import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { OVERVIEW_GRID as grid, OPENING_GRID, tileLatitude, tileLongitude } from '../../lib/map/cityOverview';

const tilePixels = grid.tileSize * 1.5;
const origin = 'http://127.0.0.1';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  for (const theme of process.argv.includes('--dark') ? ['dark'] : ['light', 'dark']) {
    const page = await browser.newPage({
      viewport: { width: grid.columns * grid.tileSize, height: grid.rows * grid.tileSize },
      deviceScaleFactor: 1.5,
    });
    const output = 'public/basemap/overview/' + theme;
    await mkdir(output, { recursive: true });
    const failed: string[] = [];
    page.on('response', r => { if (!r.ok() && r.status() >= 400) failed.push(r.url()); });
    await page.route(origin + '/**', async route => {
      const file = new URL(route.request().url()).pathname.slice(1);
      if (file === 'render') {
        return route.fulfill({ contentType: 'text/html', body: '<style>*{margin:0}#map{width:100vw;height:100vh}</style><div id="map"></div>' });
      }
      if (file === 'style.json') {
        return route.fulfill({ contentType: 'application/json', path: 'public/basemap/' + (theme === 'dark' ? 'style-dark.json' : 'style.json') });
      }
      if (!/^maplibre-gl(-shared|-worker)?\.mjs$/.test(file)) return route.abort();
      return route.fulfill({ contentType: 'text/javascript', body: await readFile('node_modules/maplibre-gl/dist/' + file) });
    });
    await page.goto(origin + '/render');
    const features = await page.evaluate(async ({ center, zoom, origin }) => {
      const gl: typeof import('maplibre-gl') = await import(origin + '/maplibre-gl.mjs');
      gl.setWorkerUrl(origin + '/maplibre-gl-worker.mjs');
      const map = new gl.Map({ container: 'map', style: origin + '/style.json', center, zoom,
        interactive: false, attributionControl: false, canvasContextAttributes: { preserveDrawingBuffer: true } });
      const errors: string[] = [];
      map.on('error', event => errors.push(event.error.message));
      await new Promise<void>((resolve, reject) => {
        const deadline = setTimeout(() => reject(Error('Map tiles did not finish in 60 seconds')), 60000);
        map.once('idle', () => { clearTimeout(deadline); resolve(); });
        map.once('error', event => { clearTimeout(deadline); reject(event.error); });
      });
      if (errors.length) throw Error(errors.join('\n'));
      return map.queryRenderedFeatures().length;
    }, { origin, zoom: grid.zoom, center: [tileLongitude(grid.x + grid.columns / 2),
      tileLatitude(grid.y + grid.rows / 2)] as [number, number] });
    if (failed.length || !features) throw Error('Incomplete basemap render: ' + failed.join(', '));
    const pixels = await page.locator('canvas').screenshot();
    await sharp(pixels).resize({ width: 640 }).webp({ quality: 72, effort: 6 }).toFile(output + '/city.webp');
    const opening = await sharp(pixels).extract({
      left: (OPENING_GRID.x - grid.x) * tilePixels, top: (OPENING_GRID.y - grid.y) * tilePixels,
      width: OPENING_GRID.size * tilePixels, height: OPENING_GRID.size * tilePixels,
    }).resize(OPENING_GRID.size * grid.tileSize).png().toBuffer();
    await sharp(opening).resize(1152).webp({ quality: 72, effort: 6 }).toFile(output + '/opening.webp');
    // Phones only see the middle of the same plane. Keep its map scale and origin.
    const phone = await sharp(opening).extract({ left: 448, top: 288, width: 640, height: 960 })
      .resize(480).webp({ quality: 72, effort: 6 }).toBuffer();
    // Extend the bottom with the same city pixels that sit under the opening.
    const bottom = await sharp(output + '/city.webp').resize(1920, 1920)
      .extract({ left: 720, top: 1320, width: 480, height: 144 }).png().toBuffer();
    await sharp({ create: { width: 480, height: 864, channels: 3, background: '#fff' } })
      .composite([{ input: phone, left: 0, top: 0 }, { input: bottom, left: 0, top: 720 }])
      .webp({ quality: 78, effort: 6 }).toFile(output + '/opening-phone.webp');
    // The full-resolution middle tile is shared with Leaflet. This is the backdrop.
    await sharp(output + '/opening-phone.webp').extract({ left: 48, top: 84, width: 384, height: 576 })
      .resize(256)
      .webp({ quality: theme === 'dark' ? 74 : 80, effort: 6 }).toFile(output + '/opening-compact.webp');
    for (let x = 0; x < grid.columns; x++) {
      for (let y = 0; y < grid.rows; y++) {
        const path = output + '/' + (grid.x + x) + '-' + (grid.y + y) + '.webp';
        const tile = sharp(pixels).extract({ left: x * tilePixels, top: y * tilePixels, width: tilePixels, height: tilePixels });
        // The middle tile also paints the phone preview before Leaflet starts.
        const center = x === 2 && y === 2;
        if (center) tile.resize(grid.tileSize);
        await tile.webp({ quality: center ? 70 : 80, effort: 6 }).toFile(path);
      }
    }
    console.log(theme, grid.columns * grid.rows, 'tiles');
    await page.close();
  }
} finally {
  await browser.close();
}
