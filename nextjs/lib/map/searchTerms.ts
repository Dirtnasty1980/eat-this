export type Terms = Record<string, string>;

interface OpeningDocument extends Document {
  mapSearchResponse?: Promise<Response | null>;
  mapSearchTerms?: Promise<Terms>;
}

// Both the independent controls and React read the same published search data.
// Scope the promise to this page and release it on failure or handover.
export function loadTerms(): Promise<Terms> {
  const page = document as OpeningDocument;
  if (page.mapSearchTerms) return page.mapSearchTerms;
  const request = page.mapSearchResponse ?? fetch('/api/map-search', { priority: 'high' });
  delete page.mapSearchResponse;
  return page.mapSearchTerms = request
    .then(response => {
      if (!response?.ok) throw new Error('Map search unavailable');
      return response.json();
    })
    .catch(error => {
      delete page.mapSearchTerms;
      throw error;
    });
}

export function releaseTerms() {
  delete (document as OpeningDocument).mapSearchTerms;
}
