import { serializeJsonLd } from './serialize';
import { HOME_PREVIEW_IMAGE, SITE_URL } from '@/lib/constants';
import { localeUrl } from '@/lib/locale-url';
import type { LandingFaqEntry } from '@/lib/landing/faqs';

const IMAGE_ID = `${SITE_URL}/#squareimage`;

// Builds the home page JSON-LD graph: a WebPage node carrying the representative
// image, plus the FAQPage that mirrors the FAQ entries the hub renders so Google
// can pick them up for rich snippets. Organization + WebSite live in the
// site-wide `schema-org` graph emitted by app/[locale]/layout.tsx; we only
// reference the WebSite by @id here (don't redefine it — duplicate @ids).
export function buildHomeJsonLd(faqs: LandingFaqEntry[], locale: 'de' | 'en' = 'de'): string {
  const pageUrl = localeUrl(locale, '/');
  return serializeJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${pageUrl}#webpage`,
        url: pageUrl,
        name: 'eat this. – Food Map',
        inLanguage: locale === 'de' ? 'de-DE' : 'en-US',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        primaryImageOfPage: { '@id': IMAGE_ID },
        image: { '@id': IMAGE_ID },
      },
      {
        '@type': 'ImageObject',
        '@id': IMAGE_ID,
        ...HOME_PREVIEW_IMAGE,
        contentUrl: HOME_PREVIEW_IMAGE.url,
      },
      ...(faqs.length > 0
        ? [
            {
              '@type': 'FAQPage',
              mainEntity: faqs.map(({ q, a }) => ({
                '@type': 'Question',
                name: q,
                acceptedAnswer: { '@type': 'Answer', text: a },
              })),
            },
          ]
        : []),
    ],
  });
}
