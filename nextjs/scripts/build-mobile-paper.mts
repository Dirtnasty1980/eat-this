import sharp from 'sharp';

// Static, cacheable variants. The CSS and preload must use the same URL.
for (const name of ['home/silver-hero/hero-paper', 'magazine-paper']) {
  await sharp(`public/pics/${name}-phone.webp`)
    .resize(480)
    .webp({ quality: 80, effort: 6 })
    .toFile(`public/pics/${name}-480.webp`);
}

// Tile the original grain at 1:1, preserving its density and transparency.
await sharp('public/pics/vintage/button-wear-soft.webp')
  .extract({ left: 60, top: 48, width: 80, height: 64 })
  .webp({ quality: 80, effort: 6 })
  .toFile('public/pics/vintage/button-grain.webp');
