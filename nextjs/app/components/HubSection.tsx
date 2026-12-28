import type { HomeData } from '@/lib/home/getHomeData';
import type { HomeRecommendation } from '@/lib/map/initial-surface-data';
import HubFaq from './HubFaq';
import HubFragRemy from './HubFragRemy';
import HubHeroCopy from './HubHeroCopy';
import HeroHeaderLogo from './HeroHeaderLogo';
import HubHashScroll from './HubHashScroll';
import HomeHeatTracker from './HomeHeatTracker';
import HubMotion from './HubMotion';
import HomeDistricts from './HomeDistricts';
import { formatMonth } from './MagazineCover';
import MagazineGrid from './MagazineGrid';
import StarterPackSignup from './StarterPackSignup';
import heroPreviews from './heroPreviews.generated.json';
import { HOME_CARD_ART } from './homeCardArt';
import FooterCards from './FooterCards';
import SiteFooter from './SiteFooter';
import PaperPhoto from './PaperPhoto';
import styles from './HubSection.module.css';

const previews: Record<string, string> = heroPreviews;

interface Props {
  initialData: HomeData;
  recommendations: HomeRecommendation[];
  locale: 'de' | 'en';
}

export default function HubSection({ initialData, recommendations, locale }: Props) {
  // Einmal pro Heft auf dem Server, auch wenn der Monat auf Cover und in beiden Ansichten steht.
  const issues = initialData.magazine.map(article => ({
    ...article,
    month: formatMonth(article.date, locale),
  }));

  const heroCards = recommendations.map((card, index) => ({
    ...card,
    image: HOME_CARD_ART[card.id] ?? card.image,
    preview: index < 3 ? previews[card.id] : undefined,
  }));
  const cards = recommendations
    .filter(card => HOME_CARD_ART[card.id])
    .slice(0, 5)
    .map(({ id, dish }) => ({ id, dish, src: HOME_CARD_ART[id] }));

  return (
    <main className={`homeV2 ${styles.page}`} data-hub="" data-cassette-home="">
      {/* Keine Suspense-Grenze um die Seite: Ändert sich die Anmeldung, bevor
          React die Grenze übernommen hat, wirft es den Inhalt weg und baut ihn
          neu, und auf dem Telefon verschwindet die Seite dafür kurz
          (e2e/home-hydration.spec.ts). */}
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
          <HubHeroCopy locale={locale} cards={heroCards} />
        </div>
      </section>
      <HeroHeaderLogo />
      <HubMotion />
      <MagazineGrid articles={issues} locale={locale} />
      <HubFragRemy cards={cards} />
      <HomeDistricts locale={locale} />
      <div className={styles.paperEnd}>
        <PaperPhoto mirrored />
        <StarterPackSignup />
      </div>
      <HubFaq locale={locale} />
      <SiteFooter artwork={<FooterCards cards={cards} />} />
    </main>
  );
}
