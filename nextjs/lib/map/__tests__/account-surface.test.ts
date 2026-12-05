import { describe, expect, it } from 'vitest';
import type { MapMustEat, MapRestaurant } from '@/lib/types';

import { composeAccountSurface } from '../visible-restaurants.server';
import { REVEALED_TARGET } from '../revealed-must-eats';

function restaurant(id: string, categories?: { slug: string }[]): MapRestaurant {
  return {
    _id: id,
    _createdAt: '2026-01-01',
    name: `Spot ${id}`,
    slug: `spot-${id}`,
    lat: 52.5,
    lng: 13.4,
    mustEatCount: 1,
    ...(categories ? { categories: categories as MapRestaurant['categories'] } : {}),
  } as MapRestaurant;
}

function mustEat(id: string, restaurantId: string): MapMustEat {
  return {
    _id: id,
    restaurant: {
      _id: restaurantId,
      name: `Spot ${restaurantId}`,
      slug: `spot-${restaurantId}`,
      lat: 52.5,
      lng: 13.4,
    },
  };
}

/* Zwoelf Spots mit je einer Karte: mehr als das Schaufenster (acht) fasst,
   damit „verdeckt" ueberhaupt ein Zustand ist, den dieser Test sehen kann. */
const IDS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const ALL = IDS.map((n) => restaurant(`r${n}`));
const ALL_MUST_EATS = IDS.map((n) => mustEat(`m${n}`, `r${n}`));
/** Was das Schaufenster nicht mehr fasst (stabile _id-Ordnung). */
const COVERED = IDS.slice(REVEALED_TARGET).map((n) => `m${n}`);

const EMPTY_ENT = {
  isAdmin: false,
  hasAllBerlin: false,
  categorySlugs: new Set<string>(),
  mustEatIds: new Set<string>(),
  cardGrantedAt: new Map(),
  packGrantedAt: new Map(),
};

function compose(over: Record<string, unknown> = {}) {
  return composeAccountSurface({
    all: ALL,
    allMustEats: ALL_MUST_EATS,
    ent: EMPTY_ENT,
    unlockedIds: new Set<string>(),
    today: '2026-08-31',
    ...over,
  } as Parameters<typeof composeAccountSurface>[0]);
}

/* Diese Ableitung gibt es genau einmal, für /api/map-data und für
   publicDeck.server.ts; hier steht die eine Definition fest. */
describe('composeAccountSurface', () => {
  /* Es gibt keine gesperrten Spots, für niemanden. Gestaffelt ist nur der
     Kartenstapel. */
  it('gibt jedem jeden Spot — auch ohne Konto', async () => {
    const s = await compose();

    expect(s.restaurants).toHaveLength(ALL.length);
    expect(s.fullCatalog).toBe(false);
  });

  /* Ein Konto ohne alles (frisch, das Starter Pack noch nicht da) hat offen
     nur das Schaufenster — der Stapel selbst liegt ihm trotzdem ganz vor,
     als Ruecken (siehe den Kommentar am Ende von composeAccountSurface). */
  it('oeffnet einem Konto ohne alles nur das Schaufenster', async () => {
    const s = await compose();

    expect(s.faceUpIds.size).toBe(REVEALED_TARGET);
    for (const id of COVERED) expect(s.faceUpIds.has(id)).toBe(false);
  });

  it('gibt dem Admin den ganzen Katalog, und zwar offen', async () => {
    const s = await compose({ ent: { ...EMPTY_ENT, isAdmin: true } });

    expect(s.fullCatalog).toBe(true);
    expect(s.restaurants).toHaveLength(ALL.length);
    expect(s.faceUpIds.size).toBe(ALL_MUST_EATS.length);
  });

  /* All-Berlin ist gekauft, nicht vergeben, muss aber dasselbe ergeben wie der
     Admin. */
  it('behandelt all-berlin wie den Admin', async () => {
    const admin = await compose({ ent: { ...EMPTY_ENT, isAdmin: true } });
    const allBerlin = await compose({ ent: { ...EMPTY_ENT, hasAllBerlin: true } });

    expect(allBerlin.fullCatalog).toBe(admin.fullCatalog);
    expect([...allBerlin.faceUpIds].sort()).toEqual([...admin.faceUpIds].sort());
    expect(allBerlin.restaurants.length).toBe(admin.restaurants.length);
  });

  /* Ein leeres Face-up-Set waere hier still falsch: die Sammlung faellt sonst
     auf `m.image` zurueck, und das haengt an einer Hydration, die nicht jeder
     Aufrufer macht. */
  it('laesst das Face-up-Set des Admins nie leer', async () => {
    const s = await compose({ ent: { ...EMPTY_ENT, isAdmin: true } });

    expect(s.faceUpIds.size).toBe(ALL_MUST_EATS.length);
  });

  it('vereinigt eigene Aufdeckungen und gekaufte Karten', async () => {
    const s = await compose({
      ent: { ...EMPTY_ENT, mustEatIds: new Set(['m11']) },
      unlockedIds: new Set(['m12']),
    });

    expect(s.fullCatalog).toBe(false);
    expect(s.faceUpIds.has('m11')).toBe(true); // gekauft
    expect(s.faceUpIds.has('m12')).toBe(true); // vor Ort aufgedeckt
  });

  /* Ein Kategorie-Pack wird live gegen den Katalog aufgeloest, nicht aus dem
     Schnappschuss im Entitlement gelesen: wer das Pizza-Pack kauft und drei
     Wochen spaeter eine neue Pizza-Karte erscheinen sieht, hat sie mitgekauft.
     `mustEatIds` ist hier bewusst leer — genau das ist der Fall, den ein
     Schnappschuss nicht abdeckt. */
  it('loest ein gekauftes Kategorie-Pack gegen den heutigen Katalog auf', async () => {
    const all = [...ALL.slice(0, 11), restaurant('r12', [{ slug: 'pizza' }])];
    const s = await compose({
      all,
      ent: { ...EMPTY_ENT, categorySlugs: new Set(['pizza']) },
    });

    expect(s.faceUpIds.has('m12')).toBe(true);
    // Die Kategorie oeffnet NUR ihre eigenen Karten.
    expect(s.faceUpIds.has('m11')).toBe(false);
  });

  it('meldet fuer ein Konto ohne alles keinen vollen Katalog', async () => {
    expect((await compose()).fullCatalog).toBe(false);
  });
});
