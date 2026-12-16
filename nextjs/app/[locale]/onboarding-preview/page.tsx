import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { renderEmail } from '@/emails/render';
import SignupEmail from '@/emails/SignupEmail';
import Preview from './Preview';

export const metadata = { title: 'Eat This · Onboarding', robots: { index: false, follow: false } };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ step?: string; theme?: string; variant?: string }>;
}) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const { step, theme, variant } = await searchParams;
  const mail = await renderEmail(
    SignupEmail({ magicLink: '#confirm', appUrl: '', locale: locale === 'en' ? 'en' : 'de' })
  );
  const samples = await import('./samples');
  return (
    <Preview
      variant={variant === 'a' ? 'a' : 'b'}
      step={step}
      theme={theme}
      mail={mail}
      samples={await samples.cards()}
    />
  );
}
