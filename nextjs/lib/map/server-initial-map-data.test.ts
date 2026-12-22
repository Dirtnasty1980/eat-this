import { beforeEach, describe, expect, it, vi } from 'vitest';

const getCachedSpots = vi.fn();
const getCachedMustEats = vi.fn();
vi.mock('./cached-sanity', () => ({
  getCachedSpots: () => getCachedSpots(),
  getCachedMustEats: () => getCachedMustEats(),
}));
vi.mock('next/cache', () => ({ unstable_cache: <T,>(fn: T) => fn }));
vi.mock('@/lib/must-eat/private-store', () => ({
  hydrateAuthorizedMustEats: vi.fn(),
  readPrivateMustEatContent: vi.fn(),
}));

import { hydrateAuthorizedMustEats } from '@/lib/must-eat/private-store';
import {
  getInitialAnonMapData,
  getMustEatsCatalogData,
  getPublicCards,
  getPublicMustEatIds,
} from './server-initial-map-data';

const CARD = { _id: 'card-a', restaurant: { _id: 'spot-a' }, revealedForAnon: true };

describe('öffentliche Kartenflächen', () => {
  const covered = {
    _id: 'card-b',
    order: 1,
    dish: 'Verdeckt',
    image: 'private',
    restaurant: { _id: 'spot-a', name: 'Spot', address: 'Teststraße', lat: 1, lng: 2 },
  };
  const cards = [covered, { ...CARD, order: 2, dish: 'Offen' }];

  beforeEach(() => {
    vi.clearAllMocks();
    getCachedMustEats.mockResolvedValue(cards);
    vi.mocked(hydrateAuthorizedMustEats).mockImplementation(async (metadata) => metadata);
  });

  it('holt den Stapel einmal und liefert auch bei unvollständiger Projektion nur erlaubte Felder', async () => {
    const catalog = await getMustEatsCatalogData();
    expect(getCachedMustEats).toHaveBeenCalledTimes(1);
    expect(getCachedSpots).not.toHaveBeenCalled();
    expect(hydrateAuthorizedMustEats).toHaveBeenCalledExactlyOnceWith(
      cards, new Set(['card-a']), expect.any(Function)
    );
    expect(catalog.revealedMustEatIds).toEqual(['card-a']);
    expect(catalog.mustEats[0].dish).toBe('Offen');
    expect(catalog.mustEats[1]).toEqual({
      _id: 'card-b', order: 1, restaurant: { _id: 'spot-a', name: 'Spot', lat: 0, lng: 0 },
    });
  });

  it('sendet für die Kartenfilter nur den Slug und beide Namen', async () => {
    const category = { slug: 'sweets', name: 'Süßes', nameEn: 'Sweets' };
    getCachedSpots.mockResolvedValueOnce({
      restaurants: [], categories: [{ ...category, description: 'DE', descriptionEn: 'EN' }],
    });
    expect((await getInitialAnonMapData()).categories).toStrictEqual([category]);
  });

  it('lädt öffentliche Kartendetails bereits während der Spot-Abfrage', async () => {
    let finish!: () => void;
    getCachedSpots.mockReturnValueOnce(new Promise((resolve) => {
      finish = () => resolve({ restaurants: [], categories: [] });
    }));
    const result = getInitialAnonMapData();
    await vi.waitFor(() => expect(hydrateAuthorizedMustEats).toHaveBeenCalledOnce());
    finish();
    expect((await result).revealedMustEatIds).toEqual(['card-a']);
  });

  it('behält für die Packvorschau die Abfragefolge und die Freigaben der Map', async () => {
    const preview = await getPublicCards();
    expect(getCachedSpots).not.toHaveBeenCalled();
    expect(getCachedMustEats).toHaveBeenCalledTimes(1);
    expect(preview.mustEats.map((card) => card._id)).toEqual(['card-b', 'card-a']);
    expect(preview.mustEats[0]).not.toHaveProperty('dish');
    getCachedSpots.mockResolvedValue({ restaurants: [CARD.restaurant], categories: [] });
    expect(await getInitialAnonMapData()).toEqual({
      ...preview, restaurants: [CARD.restaurant], categories: [], totalCount: 1,
    });
  });
});

describe('getPublicMustEatIds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCachedMustEats.mockResolvedValue([CARD]);
  });

  it('liest nur die Karten, nicht den Spot-Katalog', async () => {
    await expect(getPublicMustEatIds()).resolves.toEqual(new Set(['card-a']));
    expect(getCachedSpots).not.toHaveBeenCalled();
  });

  // Rund 80 Bilder auf einer frischen Instanz, jedes mit eigenen
  // Sanity-Abfragen: Alle liefen ins Zeitlimit und endeten als 500.
  it('teilt sich eine Anfrage, solange sie läuft', async () => {
    const results = await Promise.all(Array.from({ length: 80 }, () => getPublicMustEatIds()));

    expect(getCachedMustEats).toHaveBeenCalledTimes(1);
    for (const ids of results) expect(ids.has('card-a')).toBe(true);
  });

  it('fragt nach dem Ende einer Anfrage neu, damit Änderungen ankommen', async () => {
    await getPublicMustEatIds();
    getCachedMustEats.mockResolvedValue([{ ...CARD, _id: 'card-b' }]);

    await expect(getPublicMustEatIds()).resolves.toEqual(new Set(['card-b']));
    expect(getCachedMustEats).toHaveBeenCalledTimes(2);
  });

  it('merkt sich keinen Fehlschlag', async () => {
    getCachedMustEats.mockRejectedValueOnce(new Error('Socket timed out'));
    await expect(getPublicMustEatIds()).rejects.toThrow('Socket timed out');

    await expect(getPublicMustEatIds()).resolves.toEqual(new Set(['card-a']));
  });
});
