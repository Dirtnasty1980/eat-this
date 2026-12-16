import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

await sharp('public/pics/home/silver-hero/hero-paper-phone.webp')
  .resize(480)
  .webp({ quality: 80, effort: 6 })
  .toFile('public/pics/home/silver-hero/hero-paper-480.webp');

// Mirror a patch of the original paper for a seamless inline phone texture.
const patch = sharp('public/pics/magazine-paper-phone.webp')
  .extract({ left: 260, top: 320, width: 72, height: 72 });
const tile = await sharp({ create: { width: 144, height: 144, channels: 3, background: 'white' } })
  .composite([
    { input: await patch.clone().png().toBuffer(), top: 0, left: 0 },
    { input: await patch.clone().flop().png().toBuffer(), top: 0, left: 72 },
    { input: await patch.clone().flip().png().toBuffer(), top: 72, left: 0 },
    { input: await patch.clone().flip().flop().png().toBuffer(), top: 72, left: 72 },
  ])
  .webp({ quality: 80, effort: 6 })
  .toBuffer();
const file = 'app/components/NewsSection.module.css';
const css = await readFile(file, 'utf8');
const grain = /data:image\/webp;base64,[A-Za-z0-9+/=]+/;
if (!grain.test(css)) throw new Error('Missing inline news paper');
await writeFile(file, css.replace(grain, 'data:image/webp;base64,' + tile.toString('base64')));

// Tile the original grain at 1:1, preserving its density and transparency.
await sharp('public/pics/vintage/button-wear-soft.webp')
  .extract({ left: 60, top: 48, width: 80, height: 64 })
  .webp({ quality: 80, effort: 6 })
  .toFile('public/pics/vintage/button-grain.webp');
