import { setRequestLocale } from 'next-intl/server';
import InfoPage from '@/app/components/InfoPage';
import { CATALOG } from '@/lib/stripe-catalog';
import Withdrawal from './Withdrawal';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  return {
    title: locale === 'de' ? 'Vertrag widerrufen' : 'Withdraw from a contract',
    robots: { index: false, follow: true },
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const de = locale === 'de';
  return (
    <InfoPage slug="widerruf" title={de ? 'Vertrag widerrufen' : 'Withdraw from a contract'}>
      <Withdrawal de={de} packs={Object.values(CATALOG).map(({ packId, displayName }) => ({ packId, displayName }))} />
      <p>
        {de ? 'Du kannst deinen Widerruf auch per E-Mail erklären.' : 'You can also withdraw by email.'}{' '}
        <a href="mailto:hello@eatthisdot.com">hello@eatthisdot.com</a>
      </p>
    </InfoPage>
  );
}
