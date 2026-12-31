import { describe, it, expect, beforeEach, vi } from 'vitest'

// Mock the sanity client + the two map queries before the module under test loads.
vi.mock('@/lib/sanity', () => ({
  client: { fetch: vi.fn() },
}))
vi.mock('@/lib/map/queries', () => ({
  mapRestaurantsQuery: 'RESTAURANTS',
  mapMustEatsQuery:    'MUSTEATS',
}))
vi.mock('@/lib/queries', () => ({
  allCategoriesQuery: 'CATEGORIES',
}))
vi.mock('@/lib/map/search-terms.json', () => ({
  default: { indexed: { h: 'x', t: ['döner', 'kebab', 'wine bar'] } },
}))

import { client } from '@/lib/sanity'
import { getCachedMapData } from '@/lib/map/cached-sanity'
import { SANITY_LIVE_SURFACE_SECONDS } from '@/lib/constants'
import { buildSearchIndex, matchesSearch, parseQuery } from '@/lib/map/spotSearch'

const fetchSpy = vi.mocked(client.fetch)

function mockFetchReturns(restaurants: any[], mustEats: any[], categories: any[]) {
  // `client.fetch` is heavily overloaded; cast the impl to `any` so the mock
  // matches its signature without re-stating every overload here.
  fetchSpy.mockImplementation(((query: string) => {
    if (query === 'RESTAURANTS') return Promise.resolve(restaurants)
    if (query === 'MUSTEATS')    return Promise.resolve(mustEats)
    if (query === 'CATEGORIES')  return Promise.resolve(categories)
    throw new Error(`unexpected query: ${query}`)
  }) as any)
}

beforeEach(() => {
  fetchSpy.mockReset()
})

describe('getCachedMapData', () => {
  it('sends compact public search words instead of full descriptions', async () => {
    mockFetchReturns([{ _id: 'r1', name: 'Lunchlokal', searchText: 'Döner und Suppe. Suppe und noodles! Queue' }], [], [])
    const data = await getCachedMapData()
    expect(data.restaurants[0].searchText).toBe('döner und suppe noodles queue')
    const entry = buildSearchIndex(data.restaurants, []).get('r1')!
    for (const query of ['doener', 'soup', 'queue']) {
      expect(matchesSearch(entry, parseQuery(query)), query).toBe(true)
    }
  })
  it('takes the search words from the index instead of the description', async () => {
    mockFetchReturns(
      [{ _id: 'indexed', name: 'Bar', searchText: 'Der Londoner Gründer, nebenan ein Eisladen' }],
      [],
      []
    )
    const data = await getCachedMapData()
    expect(data.restaurants[0].searchText).toBe('döner | kebab | wine bar')
    const entry = buildSearchIndex(data.restaurants, []).get('indexed')!
    for (const query of ['döner', 'wine bar']) {
      expect(matchesSearch(entry, parseQuery(query)), query).toBe(true)
    }
    for (const query of ['eis', 'londoner']) {
      expect(matchesSearch(entry, parseQuery(query)), query).toBe(false)
    }
  })
  it('only includes short category-specific tips in the public map projection', async () => {
    mockFetchReturns([{
      _id: 'cafe', name: 'Common', categories: [{ slug: 'pizza', name: 'Pizza' }],
      tip: 'Abends Pizza im Hof holen.', tipEn: 'Ask for a table by the window.',
    }], [], [])
    const { restaurants: [spot] } = await getCachedMapData()
    expect(spot.categoryTips).toEqual([{ slug: 'pizza', de: 'Abends Pizza im Hof holen.' }])
    expect(spot).not.toHaveProperty('tip')
    expect(spot).not.toHaveProperty('tipEn')
  })
  it('fetches all three queries through the tagged shared Next cache', async () => {
    mockFetchReturns([{ _id: 'r1' }], [{ _id: 'm1' }], [{ slug: 'pizza' }])
    const data = await getCachedMapData()
    expect(data).toEqual({
      restaurants: [{ _id: 'r1', categoryTips: null }],
      mustEats:    [{ _id: 'm1' }],
      categories:  [{ slug: 'pizza' }],
    })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
    const cacheOptions = { next: { revalidate: SANITY_LIVE_SURFACE_SECONDS, tags: ['map-data'] } }
    expect(fetchSpy).toHaveBeenCalledWith('RESTAURANTS', {}, cacheOptions)
    expect(fetchSpy).toHaveBeenCalledWith('MUSTEATS', {}, cacheOptions)
    expect(fetchSpy).toHaveBeenCalledWith('CATEGORIES', {}, cacheOptions)
  })
})
