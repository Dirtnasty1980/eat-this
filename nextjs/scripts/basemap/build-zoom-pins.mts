// Render the four existing marker states at phone density. A single decoded
// texture lets the opening gesture draw pins in their geographic order.
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const css = (await readFile('app/components/map/MapMarkers.module.css', 'utf8'))
  .replaceAll(":global(html:not([data-theme='dark']))", "html:not([data-theme='dark'])");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 80, height: 40 }, deviceScaleFactor: 3, hasTouch: true });
  const origin = 'http://127.0.0.1';
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: `
      <style>
        ${css}
        body { margin: 0; --et-white: #fff; --map-pin-zoom: .79; --map-art-scale: .68; }
        .pinLogo { position: absolute; bottom: 6px; }
        .pinLogoHasMust { left: 40px; }
        .pinLogoHasMust::after { filter: none; }
        .pinLogoArt, .pinLogoHasMust::after { will-change: auto; }
      </style>
      <div class="pinLogo"><img class="pinLogoArt" src="/pics/map/spot-marker-128.webp"></div>
      <div class="pinLogo pinLogoHasMust"><img class="pinLogoArt" src="/pics/map/spot-marker-128.webp"></div>` });
    if (path.startsWith('/pics/')) return route.fulfill({ path: 'public' + path, contentType: 'image/webp' });
    return route.abort();
  });
  await page.goto(origin);
  await page.evaluate(() => Promise.all(Array.from(document.images, image => image.decode())));
  const frames = [];
  for (const [index, theme] of ['light', 'dark'].entries()) {
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    const input = await page.screenshot({ omitBackground: true });
    for (const left of [0, 120]) {
      const centre = await sharp(input).extract({ left: left + 40, top: 50, width: 40, height: 30 })
        .extractChannel('alpha').raw().toBuffer();
      if (centre.some(alpha => alpha === 0)) throw new Error(`Incomplete ${theme} pin at ${left}`);
    }
    frames.push({ input, left: 0, top: index * 120 });
  }
  await sharp({ create: { width: 240, height: 240, channels: 4, background: '#00000000' } })
    .composite(frames).webp({ quality: 80 }).toFile('public/pics/map/zoom-pins.webp');
} finally {
  await browser.close();
}
