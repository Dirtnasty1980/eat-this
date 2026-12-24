import { readFile, writeFile } from 'node:fs/promises';

// Eine noch ladende Maskenebene macht in Chromium und WebKit das ganze Heft transparent.
const edges = await Promise.all(['top', 'bottom', 'left', 'right'].map(async side => {
  const edge = await readFile(`public/pics/vintage/edge-${side}.webp`);
  return `  --cover-edge-${side}: url("data:image/webp;base64,${edge.toString('base64')}");`;
}));

await writeFile('app/components/MagazineEdges.generated.module.css',
  `/* npx tsx scripts/build-magazine-edges.mts */\n.edges {\n${edges.join('\n')}\n}\n`);
