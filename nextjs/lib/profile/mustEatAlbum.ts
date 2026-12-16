// MapMustEat, not MustEatPreview: that type is deliberately content-free
// (dish/photo fields would leak through the public restaurant page's RSC
// payload), and the album needs the face-up content shape.
import type { MapMustEat } from '@/lib/types';
import { sortByCardNumber } from '@/lib/map/cardOrder';

export interface AlbumSlot {
  /** Gedruckte Nummer aus Sanity für die Reihenfolge der Bezirke im Heft. */
  no: string | null;
  id: string;
  collected: boolean;
  mustEat: MapMustEat | null;
}

/** Ein Bezirk bildet ein Kapitel mit einer oder mehreren Seiten. */
interface AlbumGroup {
  group: string;
  slots: AlbumSlot[];
}

interface Album {
  /** Alle Plaetze in Kartenreihenfolge — 001, 002, 003 …, wie der Stapel
   *  selbst. Das Raster laeuft durch, die Bezirke filtern nur. */
  slots: AlbumSlot[];
  /** Dieselben Plaetze nach Bezirk, alphabetisch, fuer die Reiterleiste. */
  groups: AlbumGroup[];
}

/* MapMustEat.restaurant traegt ein district — das reicht als Rueckfall, wenn
   der Aufrufer nichts Besseres weiss. */
/* Ein Spot ohne gepflegten Bezirk faellt nicht raus, er sammelt sich unter der Stadt. */
export const FALLBACK_DISTRICT = 'Berlin';

const defaultGroupOf = (m: MapMustEat): string => m.restaurant?.district ?? FALLBACK_DISTRICT;

function isAlbumMustEatCollected(mustEat: MapMustEat, faceUpIds: ReadonlySet<string>): boolean {
  return faceUpIds.has(mustEat._id) || Boolean(mustEat.image);
}

export function buildAlbum(
  all: MapMustEat[],
  faceUpIds: Set<string>,
  groupOf: (m: MapMustEat) => string = defaultGroupOf
): Album {
  /* Nach der Kartennummer, nicht nach Bezirk: das Raster ist ein Stapel, die
     Bezirke sind Reiter. `_id` ist der letzte Notnagel, damit ein Must-Eat ohne
     `order` trotzdem fest liegt. */
  // Beim Schließen können Katalog und Archiv kurz unterschiedliche Stände liefern.
  // Der Archivplatz steht zuletzt in der Eingabe und gewinnt für dieselbe Karte.
  const sorted = sortByCardNumber([...new Map(all.map((card) => [card._id, card])).values()]);

  const slots: AlbumSlot[] = sorted.map((m) => {
    const collected = isAlbumMustEatCollected(m, faceUpIds);
    return {
      no: m.order == null ? null : String(m.order).padStart(3, '0'),
      id: m._id,
      collected,
      mustEat: collected ? m : null,
    };
  });

  const byGroup = new Map<string, AlbumSlot[]>();
  sorted.forEach((m, i) => {
    const name = groupOf(m);
    const bucket = byGroup.get(name);
    if (bucket) bucket.push(slots[i]);
    else byGroup.set(name, [slots[i]]);
  });

  const groups = [...byGroup.entries()]
    .map(([group, groupSlots]) => ({ group, slots: groupSlots }))
    .sort((a, b) => a.group.localeCompare(b.group, 'de'));

  return { slots, groups };
}
