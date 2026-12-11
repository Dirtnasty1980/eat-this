import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { routing } from '@/i18n/routing';
import { OG_CARD_VERSION } from '@/lib/constants';
import SiteChrome from '@/app/components/SiteChrome';

const SITE_URL = 'https://www.eatthisdot.com';

// "Berlin" gehört in den Titel, nicht nur in die Description: "eat this" allein
// gehört einem gleichnamigen Food-Blog, und der Zusatz macht die Marke für
// Google und für den Leser unterscheidbar.
const TITLE = 'eat this. – Restaurants & Geheimtipps in Berlin';
const DESCRIPTION =
  'Die kuratierte Food-Map mit Berlins besten Restaurants, Cafés und Bars — plus exklusive Must Eats. Frag Remy, er kennt jeden Spot auf der Map.';
const OG_IMAGE = `${SITE_URL}/pics/og-card.png?v=${OG_CARD_VERSION}`;

export const metadata: Metadata = {
  // `absolute` bypasses the root '%s | eat this.' template — the brand
  // title already carries "Berlin"; the suffix would just duplicate it. The
  // template re-establishes the compact suffix for child segments (news, about, …)
  // because `absolute` would otherwise null it out for the whole subtree.
  title: { absolute: TITLE, template: '%s | eat this.' },
  description: DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: 'eat this.',
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    images: [
      { url: OG_IMAGE, width: 1200, height: 630, alt: 'eat this. – We tell you what to eat' },
    ],
    locale: 'de_DE',
  },
  twitter: {
    card: 'summary_large_image',
    site: '@eatthisdotcom',
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
};

export default async function SPALayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <>
      <link rel="manifest" href="/manifest.json" />

      {/* Den Fuß bringen die Seiten selbst mit, im Scroll-Container. */}
      <SiteChrome appPages footer={false}>
        {children}
      </SiteChrome>
    </>
  );
}
