import { beforeEach, expect, it, vi } from 'vitest';
import { GET } from './route';

const f = vi.hoisted(() => ({ auth: vi.fn(), allow: vi.fn(), coverage: vi.fn() }));
vi.mock('@/lib/firebase/bearerAuth', () => ({ verifyBearer: f.auth }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: f.allow }));
vi.mock('@/lib/pack/coverage.server', () => ({ packCoverage: f.coverage }));
const req = new Request('https://example.org/api/pack-coverage');

beforeEach(() => {
  vi.clearAllMocks();
  f.auth.mockResolvedValue({ status: 'ok', uid: 'test' });
  f.allow.mockResolvedValue(true);
});

it.each(['invalid', 'missing'])('keeps %s tokens out of private coverage', async (status) => {
  f.auth.mockResolvedValue({ status });
  expect((await GET(req)).status).toBe(401);
  expect(f.coverage).not.toHaveBeenCalled();
});

it('limits account reads before calculating the catalogue', async () => {
  f.allow.mockResolvedValue(false);
  expect((await GET(req)).status).toBe(429);
  expect(f.coverage).not.toHaveBeenCalled();
});

it('never caches personal totals publicly', async () => {
  const counts = { 'all-berlin': { total: 98, additional: 68 } };
  f.coverage.mockResolvedValue(counts);
  const response = await GET(req);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual(counts);
});
