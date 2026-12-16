import 'server-only';
import { readFile } from 'node:fs/promises';

export type PreviewCard = { image: string; dish: string; spot: string };

// Lokale Druckmotive werden für die Vorschau separat bereitgestellt.
// Ohne Musterdatei bleiben ausschließlich öffentliche Karten sichtbar.
export async function cards(): Promise<PreviewCard[]> {
  const path = process.env.EAT_THIS_PREVIEW_CARDS;
  if (process.env.NODE_ENV === 'development' && path) {
    return JSON.parse(await readFile(path, 'utf8'));
  }
  return [
    { image: '/pics/home/must-eat-007.webp', dish: 'Sabich', spot: 'Kitten Deli' },
    { image: '/pics/home/must-eat-008.webp', dish: 'Rinder Schaufel', spot: 'Schüsseldienst' },
    { image: '/pics/home/must-eat-009.webp', dish: 'Classic Döner', spot: 'Hasir' },
    {
      image: '/pics/home/must-eat-010.webp',
      dish: 'Choco Chip Pecan Cookies',
      spot: 'Jones Ice Cream',
    },
    { image: '/pics/home/must-eat-011.webp', dish: 'ODB Sandwich', spot: 'Bar Basta' },
    { image: '/pics/home/must-eat-012.webp', dish: 'Cappuccino', spot: 'Jules Geisberg' },
  ];
}
