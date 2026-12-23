import { venueIdentity } from './venue';
import { schemaImageUrl } from '../sanity-image-presets';
import type { PortableTextBlock, SpotCardBlock } from '../types';

interface BuildArticleSpotsItemListArgs {
  /** Die Blöcke der GERENDERTEN Sprachfassung — content bzw. contentDe. */
  blocks: PortableTextBlock[] | undefined;
  locale: string;
  /** Überschrift der Liste, üblicherweise der Artikeltitel. */
  name: string;
}

function isSpotCard(block: PortableTextBlock): block is PortableTextBlock & SpotCardBlock {
  return block._type === 'spotCard';
}

/**
 * `ItemList<Restaurant>` für einen Guide, gebaut aus seinen spotCard-Blöcken.
 *
 * Die Guides sind listenförmig (Restaurants mit Namen, Bezirk und Foto), und
 * die ItemList sagt das strukturiert, wie auf den Kategorie- und Bezirksseiten.
 * Mit `Article` + `BreadcrumbList` allein stünde dieselbe Liste für Google
 * einmal als Entität da und einmal als Fließtext.
 *
 * Die Reihenfolge ist die des Artikels, nicht alphabetisch: `position` ist eine
 * Rangbehauptung, und der Text stellt die Spots in einer gewollten Reihenfolge
 * vor.
 *
 * Gibt `null` zurück, wenn der Artikel keine spotCards hat. Ein Meinungsstück
 * ohne Spots ist keine Liste, und eine leere ItemList wäre eine Behauptung über
 * die Seite, die nicht stimmt.
 */
export function buildArticleSpotsItemList({
  blocks,
  locale,
  name,
}: BuildArticleSpotsItemListArgs): Record<string, unknown> | null {
  const spots = (blocks ?? []).filter(isSpotCard).filter(
    (s): s is typeof s & { restaurantSlug: string } => Boolean(s.restaurantSlug && s.restaurantName)
  );
  if (spots.length === 0) return null;

  return {
    '@type': 'ItemList',
    name,
    numberOfItems: spots.length,
    itemListElement: spots.map((spot, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        ...venueIdentity(locale, spot.restaurantSlug, spot.cuisineType),
        name: spot.restaurantName,
        // `restaurantPhoto` ist upstream auf eine publizierbare Lizenz gefiltert
        // (publishableRestaurantImageUrl) — fehlt sie, lassen wir den Key weg,
        // statt Google eine URL zu geben, die wir nicht zeigen dürfen.
        ...(spot.restaurantPhoto && { image: schemaImageUrl(spot.restaurantPhoto) }),
      },
    })),
  };
}
