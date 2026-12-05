// Server-only: build the public map data at request time so the SPA renders
// WITH spots already in the HTML, avoiding the "0 spots" flash.
//
// Used by app/[locale]/(spa)/[...slug]/page.tsx for /map.
// Anon visitors are served entirely from here — they never fetch /api/map-data
// — so anything the anon map needs has to be in this payload. Signed-in users
// still refetch on mount for their own face-up cards.

import { getCachedMapData, getCachedMustEats } from './cached-sanity';
import { composeRevealedMustEats } from './revealed-must-eats';
import { stripCoveredMustEats } from './stripCoveredMustEats';
import {
  selectHomeInitialMapData,
  selectMustEatsCatalog,
  type InitialMustEatsData,
} from './initial-surface-data';
import { unstable_cache } from 'next/cache';
import { hydrateAuthorizedMustEats, readPrivateMustEatContent } from '@/lib/must-eat/private-store';
import type { MapRestaurant, MapMustEat } from '@/lib/types';
import type { CategoryDef } from '@/lib/categories';
import { mustEatContentKey } from '@/lib/must-eat/contentKey';

export interface InitialMapData {
  restaurants: MapRestaurant[];
  mustEats: MapMustEat[];
  categories: CategoryDef[];
  totalCount: number;
  // Serialisable: array form so the RSC → client boundary doesn't break.
  // Client converts to Set on hydration.
  revealedMustEatIds: string[];
}

async function composeInitialAnonMapMetadata(): Promise<InitialMapData> {
  const { restaurants: all, mustEats: allMustEats, categories } = await getCachedMapData();

  // Jeder Spot, die Spots sind frei. Vom Kartenstapel sieht ein Besucher ohne
  // Konto jede Karte, aber offen nur das Schaufenster. Dieselbe Regel wie
  // composeAccountSurface für ein Konto ohne alles: Die SSR-Nutzlast und der
  // spätere Fetch müssen dasselbe meinen, sonst springt die Karte beim
  // Hydrieren. Die Rücken sind der Anlass zur Anmeldung; was darunter liegt,
  // bleibt auf dem Server (getInitialAnonMapData strippt).
  const revealedMustEatIds = composeRevealedMustEats(allMustEats);

  return {
    restaurants: all,
    mustEats: allMustEats,
    categories,
    totalCount: all.length,
    revealedMustEatIds: Array.from(revealedMustEatIds),
  };
}

/**
 * The face-up set below is the curated shop window: the same cards for every
 * visitor, and the same cards whose premium fields ship in the anonymous HTML.
 * So this read has no per-viewer component, and caching it publishes nothing
 * that isn't published already. The per-viewer path (/api/map-data,
 * entitlements + on-site unlocks + purchases) keeps the uncached default
 * reader.
 *
 * Publishing a card selects an immutable content key in Sanity. That key is
 * part of the cache arguments; the `mustEat` webhook also invalidates the tag.
 * Base cards without a selected revision use the same bounded cache.
 */
const readPublicMustEatContent = unstable_cache(
  readPrivateMustEatContent,
  ['public-must-eat-content'],
  { tags: ['mustEat'], revalidate: 300 }
);

let publicMustEatIdsInFlight: Promise<Set<string>> | null = null;

/**
 * Welche Karten offen liegen, für die Bild-Route vor jedem einzelnen Bild.
 *
 * Liest nur die Karten statt des ganzen Spot-Katalogs, und gleichzeitige
 * Aufrufe teilen sich eine Anfrage: Nexts Data Cache legt nichts zusammen,
 * solange sein Eintrag leer ist, und viele Bilder auf einer frischen Instanz
 * liefen sonst ins Zeitlimit des Clients.
 */
export function getPublicMustEatIds(): Promise<Set<string>> {
  publicMustEatIdsInFlight ??= getCachedMustEats()
    .then(composeRevealedMustEats)
    .finally(() => {
      publicMustEatIdsInFlight = null;
    });
  return publicMustEatIdsInFlight;
}

/** Image requests may select only the content referenced by published metadata. */
export async function getPublishedMustEatContentKey(id: string): Promise<string | null> {
  const card = (await getCachedMustEats()).find((candidate) => candidate._id === id);
  return card ? mustEatContentKey(card._id, card.cardVersion) : null;
}

/**
 * Payload für den öffentlichen /must-eats-Katalog — der GANZE Stapel.
 *
 * Bewusst ungestaffelt, als einzige Fläche. Die Map und das Album zeigen, was
 * jemandem gehört; diese Seite zeigt, was es GIBT — eine Wand aus
 * Kartenrücken, aus der ein paar Motive herausstechen. Gestaffelt wäre sie
 * für einen Fremden fünf Karten und sonst nichts, und damit hätte die Seite,
 * die für den Stapel wirbt, den Stapel nicht mehr.
 *
 * Verraten wird dabei nichts: eine verdeckte Karte trägt hier weder Gericht
 * noch Bild (stripCoveredMustEats); von ihrem Spot nur Name, Bezirk und Slug
 * (trimCoveredSpot) — welcher Spot eine Karte hält, zeigt die Map ohnehin.
 *
 * `getInitialAnonMapData()` entscheidet, welche Karten offen liegen, und
 * hydriert nur die; der Rest kommt als bloße Metadaten aus dem Katalog dazu.
 */
export async function getMustEatsCatalogData(): Promise<InitialMustEatsData> {
  const [anon, { mustEats: catalog }] = await Promise.all([
    getInitialAnonMapData(),
    getCachedMapData(),
  ]);
  return composeMustEatsCatalog(anon, catalog);
}

function composeMustEatsCatalog(anon: InitialMapData, catalog: MapMustEat[]): InitialMustEatsData {
  const faceUp = new Set(anon.revealedMustEatIds);
  const hydrated = new Map(anon.mustEats.map((m) => [m._id, m]));
  const complete = catalog.map((m) => hydrated.get(m._id) ?? m);
  const ordered = selectMustEatsCatalog({ ...anon, mustEats: complete });

  return {
    ...ordered,
    // The strip is what makes "covered cards carry no paid fields" a property
    // of this function rather than of a query somewhere else.
    mustEats: stripCoveredMustEats(ordered.mustEats, faceUp),
  };
}

/** Homepage payload: five public cards and one covered preview. */
export async function getHomeInitialMapData(): Promise<InitialMapData> {
  const [anon, { mustEats: catalog }] = await Promise.all([
    getInitialAnonMapData(), getCachedMapData(),
  ]);
  const { mustEats } = composeMustEatsCatalog(anon, catalog);
  return selectHomeInitialMapData({ ...anon, mustEats });
}

export async function getInitialAnonMapData(): Promise<InitialMapData> {
  const metadata = await composeInitialAnonMapMetadata();
  const faceUpIds = new Set(metadata.revealedMustEatIds);
  const hydrated = await hydrateAuthorizedMustEats(
    metadata.mustEats,
    faceUpIds,
    readPublicMustEatContent
  );

  return {
    ...metadata,
    // Anonymous HTML receives only the curated set.
    // Covered cards are metadata-only and premium fields come exclusively
    // from the private store after this server-side authorization decision.
    mustEats: stripCoveredMustEats(hydrated, faceUpIds),
  };
}
