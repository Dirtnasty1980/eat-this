import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

// Die Fotos laden über den Vorschauen in der zur Bildschirmdichte passenden Auflösung.
const dir = 'public/pics/home/silver-hero';
// Kopfzeile, Startseite und Magazin teilen sich eine eingebettete Wortmarke.
const mark = await sharp('public/pics/eat-this-crumpled-wordmark.webp')
  .resize(1120).webp({ quality: 80, alphaQuality: 50, effort: 6 }).toBuffer();
await writeFile('app/components/Wordmark.generated.css',
  `/* npx tsx scripts/build-hero-art.mts */\n[data-nav-logo], [data-hero-mark], [data-cover-look] {\n  --et-wordmark-ratio: 2600 / 645;\n  --et-wordmark: url("data:image/webp;base64,${mark.toString('base64')}");\n  --et-wordmark-background: var(--et-wordmark) center / contain no-repeat;\n}\n`);

const assets = [
  ['desktop', `${dir}/slogan-desktop.webp`, 1086, 80],
  ['mobile', `${dir}/slogan-mobile.webp`, 544, 80],
  ['paper', `${dir}/hero-paper.webp`, 400, 70],
  ['sausage', `${dir}/sausage.webp`, 96, 55],
  ['sabich', `${dir}/sabich.webp`, 96, 55],
  ['fish', `${dir}/fish.webp`, 96, 55],
] as const;

const variables = await Promise.all(assets.map(async ([name, path, width, quality]) => {
  const image = await sharp(path).resize(width).webp({ quality, alphaQuality: 50, effort: 6 }).toBuffer();
  return `  --hero-${name}: url("data:image/webp;base64,${image.toString('base64')}");`;
}));

// The preload scanner gives only the matching slogan render priority.
// Keep the original webp bytes at both breakpoints, including on rotation.
const shared = variables.filter((_, i) => !['desktop', 'mobile'].includes(assets[i][0]));
for (const variant of ['desktop', 'mobile']) {
  const variable = variables[assets.findIndex(([name]) => name === variant)];
  await writeFile(`public/hero-${variant}.css`,
    `/* npx tsx scripts/build-hero-art.mts */\n[data-hub-hero] {\n${variable}\n}\n`);
}

await writeFile('app/components/HeroArtwork.generated.module.css',
  `/* npx tsx scripts/build-hero-art.mts */\n.artwork {\n${shared.join('\n')}\n}\n`);
