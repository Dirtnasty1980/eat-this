import { Link } from '@/i18n/navigation';
import type { InitialMustEatsData } from '@/lib/map/initial-surface-data';
import { STARTER_PACK_CARDS } from '@/lib/starter-pack';
import MustEatsGallery from './MustEatsGallery';
import { MustEatCardZoomProvider } from './MustEatCardZoom';
import MustEatsOnboarding from './MustEatsOnboarding';
import MustEatsStarterButton from './MustEatsStarterButton';
import SiteFooter from './SiteFooter';
import PackPoster from './PackPoster';
import styles from './MustEatsSection.module.css';

interface Props {
  initialMapData: InitialMustEatsData;
  locale: 'de' | 'en';
}

// Seitentexte werden mit dem vollständigen Sanity-Katalog serverseitig gerendert.
const COPY = {
  de: {
    sub: (count: number) => `Unsere ${count > 1 ? count + ' ' : ''}Lieblingsgerichte in Berlin als Sammelkarten. Sie zeigen dir, was du wo bestellen kannst.`,
    accountNote: `${STARTER_PACK_CARDS} weitere Karten`,
    headGuestCta: 'Anmelden & sammeln',
    howItWorks: 'So funktioniert’s',
    closeGuestKicker: 'Dein Starter Pack',
    closeGuestTitle: `${STARTER_PACK_CARDS} Karten. Der Anfang deiner Sammlung.`,
    closeGuestBody:
      'Weitere Karten entdeckst du vor Ort.',
    closeGuestCta: 'Anmelden',
    // Mit Konto ist die Sammlung längst angefangen: Map und Booster Packs.
    closeKicker: 'Und jetzt',
    closeTitle: 'Hol sie dir.',
    closeBody:
      'Jedes Must Eat gehört zu einem Spot auf der Map. Weitere Karten sammelst du vor Ort oder mit Booster Packs. Nach und nach kommen neue Gerichte dazu, die du entdecken und als Karten sammeln kannst.',
    closeCta: 'Zur Map',
    closeSecondary: 'Booster Packs ansehen',
    headCta: 'Zur Map',
  },
  en: {
    sub: (count: number) => `Our ${count > 1 ? count + ' ' : ''}favourite Berlin dishes as collectible cards. They show you what to order and where.`,
    accountNote: `${STARTER_PACK_CARDS} more cards`,
    headGuestCta: 'Sign in & collect',
    howItWorks: 'How it works',
    closeGuestKicker: 'Your Starter Pack',
    closeGuestTitle: `${STARTER_PACK_CARDS} cards. The start of your collection.`,
    closeGuestBody:
      'Discover more cards at the spots themselves.',
    closeGuestCta: 'Sign in',
    closeKicker: 'Now go',
    closeTitle: 'Come and get them.',
    closeBody:
      'Every Must Eat belongs to a spot on the map. Collect more cards on site or with Booster Packs. More dishes will be added over time for you to discover and collect as cards.',
    closeCta: 'To the map',
    closeSecondary: 'See Booster Packs',
    headCta: 'To the map',
  },
} as const;

export default function MustEatsSection({ initialMapData, locale }: Props) {
  const c = COPY[locale];
  const mapHref = '/map';
  const packsHref = '/packs';

  return (
    <MustEatCardZoomProvider>
      <main className={`page ${styles.page}`} data-page="must-eats" data-must-eats="">
        <MustEatsGallery
          initialMapData={initialMapData}
          header={
            <header className={styles.head}>
              <h1 className={`et-page-title ${styles.title}`}>Must Eats</h1>
              <div className={styles.intro}>
                <p>{c.sub(initialMapData.mustEats.length)}</p>
                <MustEatsOnboarding initialMapData={initialMapData} tone="plain" triggerLabel={c.howItWorks} />
              </div>
              <div className={styles.offer} data-guest-only="">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/pics/map/starter-pack-450.webp" alt="Starter Pack" width={90} height={138} />
                <div>
                  <strong>{c.accountNote}</strong>
                  <MustEatsStarterButton label={c.headGuestCta} accent />
                </div>
              </div>
              <Link href={mapHref} className={`et-btn ${styles.map}`} data-auth-only="">
                {c.headCta}
              </Link>
            </header>
          }
        />

        {/* Beide Fassungen kommen vom Server; welche steht, entscheidet das
            Auth-Flag vor dem ersten Paint (globals.css) — kein Flackern. Gast:
            das Starter Pack, die Map als zweite Antwort. Konto: die Map vorn,
            Booster Packs dahinter. */}
        <PackPoster
          data-guest-only=""
          className={styles.close}
          offer="starter"
          compactArtwork
          kicker={c.closeGuestKicker}
          headline={c.closeGuestTitle}
          heading="h2"
          body={c.closeGuestBody}
          actions={
            <>
              <MustEatsStarterButton label={c.closeGuestCta} />
              <Link href={mapHref} className="et-btn et-btn-alt">
                {c.closeCta}
              </Link>
            </>
          }
        />
        <PackPoster
          data-auth-only=""
          className={styles.close}
          offer="booster"
          kicker={c.closeKicker}
          headline={c.closeTitle}
          heading="h2"
          body={c.closeBody}
          actions={
            <>
              <Link href={mapHref} className="et-btn">
                {c.closeCta}
              </Link>
              <Link href={packsHref} className="et-btn et-btn-alt">
                {c.closeSecondary}
              </Link>
            </>
          }
        />

        <SiteFooter />
      </main>
    </MustEatCardZoomProvider>
  );
}
