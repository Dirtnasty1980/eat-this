import { describe, expect, it } from 'vitest';
import {
  starterCover,
  STARTER_PACK_CARDS,
  placeWantedFirst,
  starterPackPool,
} from './starter-pack';

const POOL = Array.from({ length: 30 }, (_, i) => `m${i + 1}`);

describe('placeWantedFirst', () => {
  /* Die Anmelde-Tafel verspricht „diese ist dabei" — die Karte steht vorn,
     also in der offenen Haelfte, und die Ziehung bleibt so gross wie vorher. */
  it('legt die gewuenschte Karte an den Anfang, ohne die Ziehung zu vergroessern', () => {
    const drawn = POOL.slice(0, 20);
    const out = placeWantedFirst(drawn, POOL, 'm25');

    expect(out[0]).toBe('m25');
    expect(out).toHaveLength(20);
    expect(new Set(out).size).toBe(20);
    expect(out[0]).toBe('m25');
  });

  it('verdoppelt eine Karte nicht, die ohnehin gezogen war', () => {
    const drawn = POOL.slice(0, 20);
    const out = placeWantedFirst(drawn, POOL, 'm15');

    expect(out[0]).toBe('m15');
    expect(out.filter((id) => id === 'm15')).toHaveLength(1);
    expect(out).toHaveLength(20);
  });

  /* Was nicht im Pool liegt — unbekannt, schon offen — bleibt aussen vor;
     das Pack wird gezogen wie immer. */
  it('ignoriert eine Karte ausserhalb des Pools und ohne Wunsch', () => {
    const drawn = POOL.slice(0, 20);
    expect(placeWantedFirst(drawn, POOL, 'nope')).toEqual(drawn);
    expect(placeWantedFirst(drawn, POOL, null)).toEqual(drawn);
  });

  it('behaelt die angetippte Karte auch bei einem kleinen Stapel', () => {
    const smallPool = POOL.slice(0, 4);
    const drawn = smallPool.slice(0, 4);
    const out = placeWantedFirst(drawn, smallPool, 'm4');

    expect(out).toEqual(['m4', 'm1', 'm2', 'm3']);
    expect(out).toHaveLength(Math.min(4, STARTER_PACK_CARDS));
  });
});

describe('starterPackPool', () => {
  it('nimmt nur, was das Konto noch nicht sieht', () => {
    expect(starterPackPool(['a', 'b', 'c', 'a'], new Set(['b']))).toEqual(['a', 'c']);
  });
});

it('opens all twenty starter cards', () => {
  expect(STARTER_PACK_CARDS).toBe(20);
});

describe('starterCover', () => {
  it('uses the exact card to the left, right and front including both ends', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(starterCover(ids)).toEqual(['d', 'b', 'a']);
    expect(starterCover(ids, 1)).toEqual(['a', 'c', 'b']);
    expect(starterCover(ids, 3)).toEqual(['c', 'a', 'd']);
    expect(starterCover(ids, -1)).toEqual(['d', 'b', 'a']);
  });
  it('leaves unavailable positions face down for partial packs', () => {
    expect(starterCover([])).toEqual([null, null, null]);
    expect(starterCover(['a'])).toEqual([null, null, 'a']);
    expect(starterCover(['a', 'b'], 1)).toEqual([null, 'a', 'b']);
  });
});
