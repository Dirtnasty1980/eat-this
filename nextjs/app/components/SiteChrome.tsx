import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import SiteChromeFrame from './SiteChromeFrame';
import SiteFooter from './SiteFooter';

type ChromeOptions = Omit<React.ComponentProps<typeof SiteChromeFrame>, 'children' | 'footer'> & { footer?: boolean };

function SiteChrome({ footer = true, ...props }: ChromeOptions & { children: React.ReactNode }) {
  return <SiteChromeFrame {...props} footer={footer && <SiteFooter />} />;
}

/** Ein ganzes Locale-Layout aus der Hülle: `export default siteLayout()`. */
export function siteLayout(options: ChromeOptions = {}) {
  return async function SiteLayout({
    children,
    params,
  }: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
  }) {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) notFound();
    setRequestLocale(locale);
    return <SiteChrome {...options}>{children}</SiteChrome>;
  };
}
