import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { HOME_CARD_ART } from '../app/components/homeCardArt';

// Die Fotos laden über den Vorschauen in der zur Bildschirmdichte passenden Auflösung.
const dir = 'public/pics/home/silver-hero';
// Kopfzeile, Startseite und Magazin teilen sich eine eingebettete Wortmarke.
const mark = await sharp('public/pics/eat-this-crumpled-wordmark.webp')
  .resize(1120).webp({ quality: 80, alphaQuality: 50, effort: 6 }).toBuffer();
await writeFile('app/components/Wordmark.generated.css',
  `/* npx tsx scripts/build-hero-art.mts */\n[data-nav-logo], [data-hero-mark], [data-cover-look] {\n  --et-wordmark-ratio: 2600 / 645;\n  --et-wordmark: url("data:image/webp;base64,${mark.toString('base64')}");\n  --et-wordmark-background: var(--et-wordmark) center / contain no-repeat;\n}\n`);

const assets = [
  ['slogan', `${dir}/slogan-desktop.webp`, 1086, 80],
  ['paper', `${dir}/hero-paper.webp`, 400, 70],
] as const;

const variables = await Promise.all(assets.map(async ([name, path, width, quality]) => {
  const image = await sharp(path).resize(width).webp({ quality, alphaQuality: 50, effort: 6 }).toBuffer();
  return `  --hero-${name}: url("data:image/webp;base64,${image.toString('base64')}");`;
}));

const previews = await Promise.all(Object.entries(HOME_CARD_ART).map(async ([id, url]) => {
  const image = await sharp('public' + url.split('?')[0]).resize(96).webp({ quality: 55, effort: 6 }).toBuffer();
  return [id, `data:image/webp;base64,${image.toString('base64')}`];
}));

// Der Server gibt nur die Vorschaubilder der gewählten offenen Karten weiter.
await writeFile('app/components/heroPreviews.generated.json',
  JSON.stringify(Object.fromEntries(previews), null, 2) + '\n');

await writeFile('app/components/HeroArtwork.generated.module.css',
  `/* npx tsx scripts/build-hero-art.mts */\n.artwork {\n${variables.join('\n')}\n}\n`);
