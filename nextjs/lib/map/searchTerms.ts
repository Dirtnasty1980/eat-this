export type Terms = Record<string, string>;

interface OpeningDocument extends Document {
  mapSearchTerms?: Promise<Terms>;
}

// Deep links without a query defer the terms until the first search.
// Reopening the search while the request is pending reuses the same response.
export function loadTerms(): Promise<Terms> {
  const page = document as OpeningDocument;
  if (page.mapSearchTerms) return page.mapSearchTerms;
  return page.mapSearchTerms = fetch('/api/map-search', { priority: 'high' })
    .then(response => {
      if (!response.ok) throw new Error('Map search unavailable');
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
