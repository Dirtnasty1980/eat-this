import { verifyBearer } from '@/lib/firebase/bearerAuth';
import { packCoverage } from '@/lib/pack/coverage.server';
import { checkRateLimit } from '@/lib/rateLimit';

export async function GET(request: Request) {
  const auth = await verifyBearer(request);
  const headers = { 'Cache-Control': 'private, no-store' };
  if (auth.status !== 'ok') return new Response(null, { status: 401, headers });
  if (!(await checkRateLimit('pack-coverage:' + auth.uid, 60, 60_000))) {
    return new Response(null, { status: 429, headers });
  }
  return Response.json(await packCoverage(auth), { headers });
}
