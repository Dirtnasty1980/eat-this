import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

// Nur der zur Bildschirmform passende Schriftzug blockiert das erste Bild.
// Die Fotos laden über den Vorschauen in der zur Bildschirmdichte passenden Auflösung.
const dir = 'public/pics/home/silver-hero';
const assets = [
  ['mark', 'public/pics/eat-this-crumpled-wordmark.webp', 1120, 80],
  ['desktop', `${dir}/slogan-desktop.webp`, 1086, 80],
  ['mobile', `${dir}/slogan-mobile.webp`, 544, 80],
  ['paper', `${dir}/hero-paper.webp`, 400, 70],
  ['sausage', `${dir}/sausage.webp`, 96, 55],
  ['sabich', `${dir}/sabich.webp`, 96, 55],
  ['fish', `${dir}/fish.webp`, 96, 55],
] as const;

const variables = await Promise.all(assets.map(async ([name, path, width, quality]) => {
  const image = await sharp(path).resize(width).webp({ quality, alphaQuality: 50, effort: 6 }).toBuffer();
  return [name, `  --hero-${name}: url("data:image/webp;base64,${image.toString('base64')}");`] as const;
}));

const header = '/* npx tsx scripts/build-hero-art.mts */\n';
const shared: string[] = [];
for (const [name, declaration] of variables) {
  if (name === 'desktop' || name === 'mobile') {
    await writeFile(`${dir}/slogan-${name}.css`, `${header}[data-hub-hero] {\n${declaration}\n}\n`);
  } else {
    shared.push(declaration);
  }
}
await writeFile('app/components/HeroArtwork.generated.module.css',
  `${header}.artwork {\n${shared.join('\n')}\n}\n`);
