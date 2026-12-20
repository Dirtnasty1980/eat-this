import type { HomeData } from '@/lib/home/getHomeData';
import type { InitialMapData } from '@/lib/map/server-initial-map-data';
import HubFaq from './HubFaq';
import HubFragRemy from './HubFragRemy';
import HubHeroCopy, { HERO_ART } from './HubHeroCopy';
import HeroHeaderLogo from './HeroHeaderLogo';
import HubHashScroll from './HubHashScroll';
import HomeHeatTracker from './HomeHeatTracker';
import HubMotion from './HubMotion';
import HubMapIntro from './HubMapIntro';
import HubMustEatsTeaser from './HubMustEatsTeaser';
import HomeDistricts from './HomeDistricts';
import MagazineGrid from './MagazineGrid';
import StarterPackSignup from './StarterPackSignup';
import { HOME_CARD_ART } from './homeCardArt';
import FooterCards from './FooterCards';
import SiteFooter from './SiteFooter';
import PaperPhoto from './PaperPhoto';
import { HomeMapDataProvider } from './HomeMapDataContext';
import styles from './HubSection.module.css';

interface Props {
  initialData: HomeData;
  initialMapData: InitialMapData;
  locale: 'de' | 'en';
}

export default function HubSection({ initialData, initialMapData, locale }: Props) {
  // Only draw from the published, face-up artwork shown on the homepage.
  const cards = initialMapData.mustEats
    .filter(m => initialMapData.revealedMustEatIds.includes(m._id) && m.image && m.dish && HOME_CARD_ART[m._id])
    .map(m => ({ id: m._id, dish: m.dish!, src: HOME_CARD_ART[m._id] }));

  return (
    <main className={`homeV2 ${styles.page}`} data-hub="" data-cassette-home="">
      {/* Keine Suspense-Grenze um die Seite: Ändert sich die Anmeldung, bevor
          React die Grenze übernommen hat, wirft es den Inhalt weg und baut ihn
          neu, und auf dem Telefon verschwindet die Seite dafür kurz
          (e2e/home-hydration.spec.ts). */}
      {/* Media richtet sich nach dem sichtbaren Schriftzug in HubSection.module.css.
          React hebt beide Links in den Head, nur der passende blockiert. */}
      <link rel="stylesheet" precedence="hero" href={`${HERO_ART}/slogan-mobile.css`}
        media="(width < 600px) and (orientation: portrait), (max-width: 767.98px) and (orientation: landscape) and (height > 500px)" />
      <link rel="stylesheet" precedence="hero" href={`${HERO_ART}/slogan-desktop.css`}
        media="(width > 767.98px), (min-width: 600px) and (orientation: portrait), (max-height: 500px) and (orientation: landscape)" />
      <HubHashScroll />
      <HomeHeatTracker />
      <section
        className={styles.hero}
        aria-label={
          locale === 'de'
            ? 'Eat This — die Food-Map für Berlin'
            : 'Eat This — the food map for Berlin'
        }
        data-hub-hero=""
      >
        <div className={styles.heroInner}>
          <HubHeroCopy locale={locale} />
        </div>
      </section>
      <HeroHeaderLogo />
      <HubMotion />
      <HubMapIntro locale={locale} />
      <HomeMapDataProvider initialMapData={initialMapData}>
        <HubMustEatsTeaser />
        <MagazineGrid articles={initialData.magazine} locale={locale} />
        <HubFragRemy cards={cards} />
        <HomeDistricts locale={locale} />
      </HomeMapDataProvider>
      <div className={styles.paperEnd}>
        <PaperPhoto mirrored />
        <StarterPackSignup />
      </div>
      <HubFaq locale={locale} />
      <SiteFooter artwork={<FooterCards cards={cards} />} />
    </main>
  );
}
