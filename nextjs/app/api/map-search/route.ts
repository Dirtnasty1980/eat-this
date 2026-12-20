import { getCachedSpots } from '@/lib/map/cached-sanity';
import { SANITY_LIVE_SURFACE_SECONDS } from '@/lib/constants';

// The same published spots as the anonymous map, without card or account data.
export async function GET() {
  const { restaurants } = await getCachedSpots();
  return Response.json(Object.fromEntries(restaurants.map(r => [r._id, r.searchText])), {
    headers: { 'Cache-Control': 'public, max-age=' + SANITY_LIVE_SURFACE_SECONDS },
  });
}
