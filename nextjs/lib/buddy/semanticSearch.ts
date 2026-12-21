// Semantische Suche fuer Remy. Beide Bestaende sind vorab eingebettet
// (scripts/embed-restaurants.ts, scripts/embed-articles.ts); zur Laufzeit wird
// die Anfrage eingebettet und per Kosinus dagegen gerankt.
//
// Die beiden Aufrufer benutzen dasselbe Ranking verschieden:
//
//   - Spots: ein Signal ueber der GROQ-Suche. searchSpots filtert weiter, die
//     Punkte sortieren nur um.
//   - Artikel: das Ranking ist die Suche. Das GROQ-`match` trifft bei einer
//     ausformulierten Frage nie und ist nur der Rueckfallweg.
//
// Ohne Anfragevektor oder Index bleibt die Keyword-Reihenfolge. Fehlende
// Spots werden separat ergänzt. Fehler dabei lassen den Index nutzbar.
import { embed, cosine, VOYAGE_DIM } from './voyage';
import type { SpotCandidate } from './types';

interface EmbeddingsFile {
  model: string;
  dim: number;
  count: number;
  vectors: Record<string, number[]>;
}

/** Welcher Index gefragt ist. Die Spezifizierer stehen als Literale da, damit
 *  der Bundler sie findet — ein aus einer Variable gebauter Pfad wuerde zur
 *  Laufzeit ins Leere greifen. */
type SemanticIndexName = 'restaurants' | 'articles';

const LOADERS: Record<SemanticIndexName, () => Promise<{ default: unknown }>> = {
  restaurants: () => import('./restaurant-embeddings.json'),
  articles: () => import('./article-embeddings.json'),
};

const indexPromises: Partial<Record<SemanticIndexName, Promise<EmbeddingsFile | null>>> = {};

interface SemanticScore {
  slug: string;
  score: number;
}

/** True when an embeddings index is present (build-time asset was generated). */
async function getSemanticIndex(which: SemanticIndexName): Promise<EmbeddingsFile | null> {
  indexPromises[which] ??= LOADERS[which]()
    .then((mod) => {
      const index = mod.default as EmbeddingsFile;
      return index?.vectors && Object.keys(index.vectors).length > 0 ? index : null;
    })
    .catch(() => null);
  return indexPromises[which]!;
}

// Only public Sanity fields enter the document embedding. Concurrent searches
// share the same batch, including while its request is still in flight.
type SpotDocument = Pick<SpotCandidate, 'slug' | 'name' | 'cuisineType' | 'bezirk' | 'shortDescription' | 'tip'>;
const spotVectors = new Map<string, Promise<number[]>>();

async function completeSpots(index: EmbeddingsFile, spots: SpotDocument[]) {
  const missing = new Map<string, string>();
  for (const spot of spots) {
    if (!spot.slug || Object.hasOwn(index.vectors, spot.slug)) continue;
    const text = [spot.name, spot.cuisineType, spot.bezirk, spot.shortDescription, spot.tip]
      .filter(Boolean).join('. ');
    if (text) missing.set(spot.slug, text);
  }
  const fresh = [...new Set(missing.values())].filter((text) => !spotVectors.has(text));
  if (fresh.length) {
    const batch = embed(fresh, 'document', {
      signal: AbortSignal.timeout(1500),
    });
    fresh.forEach((text, i) => {
      const vector = batch.then((rows) => {
        const row = rows[i];
        if (row?.length !== VOYAGE_DIM || !row.every(Number.isFinite) || !row.some(Boolean)) {
          throw new Error('Invalid spot embedding');
        }
        return row;
      });
      spotVectors.set(text, vector);
      void vector.catch(() => {
        if (spotVectors.get(text) === vector) spotVectors.delete(text);
      });
    });
  }
  const entries = [...missing].map(async ([slug, text]) => [slug, await spotVectors.get(text)!] as const);
  // Keep the cache bounded even across many editorial changes.
  while (spotVectors.size > 256) spotVectors.delete(spotVectors.keys().next().value!);
  const results = await Promise.allSettled(entries);
  return results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
}

/**
 * Rank the catalog against a free-text query. Returns slug→score sorted desc,
 * or null when semantic search is unavailable (no key, no index, API error) so
 * the caller keeps the keyword ordering.
 */
export async function semanticRank(
  query: string,
  which: SemanticIndexName,
  spots: SpotDocument[] = []
): Promise<SemanticScore[] | null> {
  const q = query.trim();
  if (q.length < 3 || !process.env.VOYAGE_API_KEY) return null;
  const index = await getSemanticIndex(which);
  if (!index) return null;
  try {
    const [[qvec], extra] = await Promise.all([
      embed([q], 'query', { signal: AbortSignal.timeout(1500) }),
      which === 'restaurants' ? completeSpots(index, spots) : [],
    ]);
    if (!qvec || qvec.length !== VOYAGE_DIM || !qvec.every(Number.isFinite) || !qvec.some(Boolean)) return null;
    const vectors = [...Object.entries(index.vectors), ...extra];
    return vectors.map(([slug, vec]) => ({ slug, score: cosine(qvec, vec) }))
      .sort((a, b) => b.score - a.score);
  } catch {
    return null; // 429 / network / key issue → caller falls back to keyword order
  }
}

/**
 * Reorder candidate slugs by semantic score while keeping any not covered by
 * the index in their original relative order at the end. `semantic` is the
 * result of semanticRank (may be null → returns candidates unchanged).
 */
export function applySemanticOrder<T extends { slug?: string }>(
  candidates: T[],
  semantic: SemanticScore[] | null
): T[] {
  if (!semantic) return candidates;
  const rank = new Map(semantic.map((s, i) => [s.slug, i]));
  // Stable sort: items with a semantic rank come first (by rank); the rest keep
  // their original order behind them.
  return candidates
    .map((c, i) => ({ c, i, r: c.slug != null && rank.has(c.slug) ? rank.get(c.slug)! : Infinity }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.c);
}
