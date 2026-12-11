import { PortableTextRenderer } from '@/lib/PortableTextRenderer';
import type { StaticPageDoc } from '@/lib/types';
import { Link } from '@/i18n/navigation';
import InfoPage from './InfoPage';

const TITLES: Record<string, { de: string; en: string }> = {
  impressum: { de: 'Impressum', en: 'Imprint' },
  datenschutz: { de: 'Datenschutz', en: 'Privacy' },
  agb: { de: 'AGB', en: 'Terms' },
};

export default function LegalPage({ doc, locale }: { doc: StaticPageDoc; locale: 'de' | 'en' }) {
  const title = TITLES[doc.slug]?.[locale] ?? doc.title;
  return (
    <InfoPage slug={doc.slug} title={title}>
      {doc.slug === 'agb' && (
        <p>
          <Link href="/widerruf">
            {locale === 'de' ? 'Vertrag widerrufen' : 'Withdraw from a contract'}
          </Link>
        </p>
      )}
      <PortableTextRenderer blocks={doc.body ?? []} />
    </InfoPage>
  );
}
