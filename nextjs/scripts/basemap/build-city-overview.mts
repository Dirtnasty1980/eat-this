import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { OVERVIEW_GRID as grid, OVERVIEW_RENDER_ZOOM, tileLatitude, tileLongitude } from '../../lib/map/cityOverview';

// Render roads and text once at phone display density, then cut the
// continuous image into the same 256 CSS pixel squares used by Leaflet.
const density = 3;
const tilePixels = grid.tileSize * density;
const origin = 'http://127.0.0.1';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  for (const theme of process.argv.includes('--dark') ? ['dark'] : ['light', 'dark']) {
    const page = await browser.newPage({
      viewport: { width: grid.columns * grid.tileSize, height: grid.rows * grid.tileSize },
      deviceScaleFactor: density,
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
        maxCanvasSize: [8192, 8192], interactive: false, attributionControl: false, canvasContextAttributes: { preserveDrawingBuffer: true } });
      const errors: string[] = [];
      map.on('error', event => errors.push(event.error.message));
      await new Promise<void>((resolve, reject) => {
        const deadline = setTimeout(() => reject(Error('Map tiles did not finish in 60 seconds')), 60000);
        map.once('idle', () => { clearTimeout(deadline); resolve(); });
        map.once('error', event => { clearTimeout(deadline); reject(event.error); });
      });
      if (errors.length) throw Error(errors.join('\n'));
      const canvas = map.getCanvas();
      if (canvas.width !== window.innerWidth * devicePixelRatio || canvas.height !== window.innerHeight * devicePixelRatio) {
        throw Error('WebGL reduced the overview resolution');
      }
      return map.queryRenderedFeatures().length;
    }, { origin, zoom: OVERVIEW_RENDER_ZOOM, center: [tileLongitude(grid.x + grid.columns / 2),
      tileLatitude(grid.y + grid.rows / 2)] as [number, number] });
    if (failed.length || !features) throw Error('Incomplete basemap render: ' + failed.join(', '));
    const pixels = await page.locator('canvas').screenshot({ timeout: 90000 });
    const { data, info } = await sharp(pixels).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    await sharp(pixels).resize({ width: 640 }).webp({ quality: 72, effort: 6 }).toFile(output + '/city.webp');
    for (let x = 0; x < grid.columns; x++) {
      for (let y = 0; y < grid.rows; y++) {
        const path = output + '/' + (grid.x + x) + '-' + (grid.y + y) + '.webp';
        const tile = sharp(data, { raw: info }).extract({ left: x * tilePixels, top: y * tilePixels, width: tilePixels, height: tilePixels });
        await tile.webp({ quality: 55, effort: 6 }).toFile(path);
      }
    }
    console.log(theme, grid.columns * grid.rows, 'tiles');
    await page.close();
  }
} finally {
  await browser.close();
}
