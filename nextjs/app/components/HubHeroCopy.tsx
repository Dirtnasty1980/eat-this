import { Link } from '@/i18n/navigation';
import type { HomeRecommendation } from '@/lib/map/initial-surface-data';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';
import { HOME_CARD_ART } from './homeCardArt';
import previews from './heroPreviews.generated.json';
import MapIntentLink from './MapIntentLink';
import styles from './HubSection.module.css';

const picks = [
  ['beef', 'mustead-main-13'],
  ['lamb', 'mustead-main-2'],
  ['sabich', 'mustead-main-14'],
  ['tokoroten', 'must-eat-oukan-tokoroten'],
  ['croissant', '80307ebe-5142-4421-b615-93200a5cfb55'],
] as const;

const sizes = '(max-aspect-ratio: 6/5) min(45.75vw, 23.4svh), min(17.3vw, 30.5svh)';
const thumbnails: Record<string, string> = previews;

const back = '/pics/card-back.webp';
const fish = '/pics/home/silver-hero/fish.webp';
const artworkWidths = new Map([
  [HOME_CARD_ART['mustead-main-13'], 720],
  [HOME_CARD_ART['mustead-main-14'], 720],
  [back, 1026],
  [fish, 1026],
]);

function heroSrcSet(src: string) {
  const width = artworkWidths.get(src);
  if (!width) return mustEatCardSrcSet(src);
  const variant = (size: number) => src.replace('.webp', `-${size}.webp`) + ` ${size}w`;
  return [variant(360), variant(540), `${src} ${width}w`].join(', ');
}

interface Tile {
  position: string;
  href: string;
  label: string;
  src: string;
  preview?: string;
}

function Card({ position, href, label, src, preview }: Tile) {
  return (
    <Link href={href} prefetch={false} draggable={false} aria-label={label}
      className={styles.heroCard} data-hero-card={position}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={mustEatCardSrc(src, 440)} srcSet={heroSrcSet(src)} sizes={sizes}
        width={720} height={989} draggable={false} alt=""
        loading={position === 'croissant' ? 'lazy' : 'eager'}
        fetchPriority={position === 'lamb' ? 'high' : 'auto'}
        style={preview ? { backgroundImage: `url("${preview}")` } : undefined} />
    </Link>
  );
}

export default function HubHeroCopy({ locale, cards }: { locale: 'de' | 'en'; cards: HomeRecommendation[] }) {
  return (
    <div className={styles.heroInner}>
      <div className={styles.heroActions} data-hero-actions="">
        <span className={styles.heroMark} data-hero-mark="" role="img" aria-label="Eat This" />
        <h1 className={styles.heroHeadline}>
          <span className={styles.heroAccessible}>We tell you what to eat</span>
          <span className={styles.heroSlogan} aria-hidden="true" />
        </h1>
        <MapIntentLink href="/map" className="et-btn">
          {locale === 'de' ? 'Map öffnen' : 'Explore the map'}
        </MapIntentLink>
      </div>
      <div className={styles.heroWall} data-hero-wall="" role="group" aria-label="Must Eats">
        {picks.map(([position, id]) => {
          const card = cards.find(item => item.id === id);
          return card && (
            <Card key={id} position={position} href={card.mapHref} label={`${card.dish} · ${card.spot}`}
              src={HOME_CARD_ART[id] ?? card.image} preview={thumbnails[id]} />
          );
        })}
        <Card position="back" href="/must-eats" label="Must Eats" src={back} preview={previews.back} />
        <Card position="fish" href="/map?r=november-brasserie" label="Kinmedai Sashimi · NOVEMBER Brasserie"
          src={fish} preview={previews.fish} />
      </div>
    </div>
  );
}
