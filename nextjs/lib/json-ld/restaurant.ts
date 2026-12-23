import { restaurantInstagramUrl, restaurantMenuUrl } from '@/lib/restaurantLinks';
import { safeHttpUrl } from '@/lib/safeHttpUrl';
import { venueIdentity } from './venue';
import { serializeJsonLd } from './serialize';
import { buildWebPageNodes } from './webpage';
import { restaurantMapHref } from '@/lib/map/restaurantMapHref';
import { localeUrl } from '@/lib/locale-url';
import type { Restaurant } from '@/lib/types';
import { formatPriceLabel } from '@/app/components/map/restaurantDetail.helpers';
import { berlinNow, buildOpeningHoursSpec, specialHoursSpec } from '@/lib/map/openingHours';

interface BuildRestaurantJsonLdArgs {
  restaurant: Restaurant;
  locale: string;
  slug: string;
  // Locale-resolved description copy from the page (shortDescription /
  // description / tip in the active locale, picked by the caller).
  description: string | undefined;
  // Localized label for the "Bezirke" / "Districts" breadcrumb hub.
  districtsLabel: string;
}

function buildPostalAddress(address: string): Record<string, string> {
  const clean = address.trim().replace(/,?\s*Deutschland$/i, '');
  const parts = clean
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const postalIndex = parts.findIndex((part) => /^\d{5}\s+\S/.test(part));
  const postalMatch = postalIndex >= 0 ? parts[postalIndex].match(/^(\d{5})\s+(.+)$/) : null;
  const streetAddress = postalIndex > 0 ? parts.slice(0, postalIndex).join(', ') : clean;
  const addressLocality = postalMatch?.[2]?.trim() || 'Berlin';

  return {
    '@type': 'PostalAddress',
    streetAddress,
    ...(postalMatch?.[1] && { postalCode: postalMatch[1] }),
    addressLocality,
    ...(addressLocality.toLocaleLowerCase('de').includes('berlin') && { addressRegion: 'Berlin' }),
    addressCountry: 'DE',
  };
}

// Builds the Restaurant + BreadcrumbList JSON-LD graph for a restaurant
// detail page and returns it as a sanitized string ready for inline
// `<script type="application/ld+json">` injection. The </ → <\/ escape
// inside `serializeJsonLd` is what makes this safe.
export function buildRestaurantJsonLd({
  restaurant: r,
  locale,
  slug,
  description,
  districtsLabel,
}: BuildRestaurantJsonLdArgs): string {
  const special = r.specialOpeningHours?.length ? specialHoursSpec(r, berlinNow()) : [];
  // Google liest 00:00 bis 00:00 als ganztägig geschlossen.
  const openingHours = buildOpeningHoursSpec(
    r.isClosed ? [{ days: 'daily', hours: '00:00-00:00' }] : (r.openingHours ?? [])
  );

  const venue = venueIdentity(locale, slug, r.cuisineType);
  const mapHref = restaurantMapHref(r);
  const menuUrl = restaurantMenuUrl(r);
  const sameAs = [...new Set([safeHttpUrl(r.website), restaurantInstagramUrl(r.instagramHandle)]
    .filter((url): url is string => Boolean(url)))];

  return serializeJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      // The Restaurant node already carries the same photo, but that is the
      // entity's picture, not a statement about this page — Google reads
      // primaryImageOfPage for the thumbnail. `r.photo` is the detailHero
      // projection (1200 px), so it is wide enough as it stands.
      ...buildWebPageNodes({
        pageUrl: venue.url,
        locale: locale === 'en' ? 'en' : 'de',
        image: r.photo,
        caption: r.name,
      }),
      {
        ...venue,
        mainEntityOfPage: { '@id': `${venue.url}#webpage` },
        name: r.name,
        description,
        image: r.photo,
        priceRange: formatPriceLabel(r, locale) || undefined,
        hasMap: mapHref ? localeUrl(locale, mapHref) : undefined,
        // Official menu URL — schema.org Restaurant.hasMenu accepts a URL.
        ...(menuUrl && { hasMenu: menuUrl }),
        // schema.org allows a reservation URL here, not just a boolean —
        // richer signal for crawlers when we have one.
        ...(r.reservationUrl && { acceptsReservations: r.reservationUrl }),
        ...(sameAs.length > 0 && { sameAs }),
        ...(r.address && {
          address: buildPostalAddress(r.address),
        }),
        ...(r.lat != null &&
          r.lng != null && {
            geo: {
              '@type': 'GeoCoordinates',
              latitude: r.lat,
              longitude: r.lng,
            },
          }),
        ...(openingHours.length > 0 && { openingHoursSpecification: openingHours }),
        ...(special.length > 0 && { specialOpeningHoursSpecification: special }),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'eat this.',
            item: localeUrl(locale, '/'),
          },
          ...(r.bezirk?.slug && r.bezirk?.name
            ? [
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: districtsLabel,
                  item: localeUrl(locale, '/bezirk'),
                },
                {
                  '@type': 'ListItem',
                  position: 3,
                  name: r.bezirk.name,
                  item: localeUrl(locale, `/bezirk/${r.bezirk.slug}`),
                },
                {
                  '@type': 'ListItem',
                  position: 4,
                  name: r.name,
                  item: venue.url,
                },
              ]
            : [
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: r.name,
                  item: venue.url,
                },
              ]),
        ],
      },
    ],
  });
}
