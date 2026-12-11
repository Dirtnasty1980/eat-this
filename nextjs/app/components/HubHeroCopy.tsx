import MapIntentLink from './MapIntentLink';
import SiteImage from './SiteImage';
import styles from './HubSection.module.css';
import BrandSlogan from './BrandSlogan';
import { BRAND_WORDMARK } from '@/lib/constants';
import { optimizedImageSrc, optimizedImageSrcSet } from '@/lib/optimizedImage';

interface Props {
  locale: 'de' | 'en';
}
const ART = '/pics/home/silver-hero';
const EMPTY_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const SLOGAN = `${ART}/slogan-mobile.webp?v=20261028`;

/** One server-rendered hero for guests and members, independent of auth hydration. */
export default function HubHeroCopy({ locale }: Props) {
  return (
    <div className={styles.heroCopy}>
      <div className={styles.heroBrandGroup}>
      <div className={styles.heroBrand}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.heroMark}
          data-hero-mark=""
          src={optimizedImageSrc(BRAND_WORDMARK.src, 1200)}
          srcSet={optimizedImageSrcSet(BRAND_WORDMARK.src, [384, 640, 828, 1200])}
          sizes="(max-width: 1023px) 370px, 560px"
          width={BRAND_WORDMARK.width}
          height={BRAND_WORDMARK.height}
          alt="Eat This"
          fetchPriority="high"
          decoding="async"
        />
      </div>
      <h1 className={styles.heroHeadline}>
        <span className={styles.heroAccessible}>We tell you what to eat</span>
        <span className={styles.heroSloganDesktop} aria-hidden="true">
          <BrandSlogan />
        </span>
        {/* Ab 768 px ist dieses Bild immer ausgeblendet; die leere Quelle spart den Download. */}
        <picture className={styles.heroSloganPicture}>
          <source media="(min-width: 768px)" srcSet={EMPTY_IMAGE} />
          <img
            className={styles.heroSloganMobile}
            src={optimizedImageSrc(SLOGAN, 750)}
            srcSet={optimizedImageSrcSet(SLOGAN, [256, 480, 750])}
            sizes="240px"
            width={1200}
            height={468}
            alt=""
            aria-hidden="true"
          />
        </picture>
      </h1>
      </div>
      <div className={styles.heroActions} data-hero-actions="">
        <p className={styles.heroSummary}>
          <strong className={styles.heroSummaryLead}>
            {locale === 'de' ? 'Berlins' : 'Berlin’s'}{' '}
            <em className={styles.heroSummaryAccent}>Must Eats.</em>
          </strong>{' '}
          <span>
            {locale === 'de'
              ? 'Auf der Map entdecken, vor Ort probieren und als Sammelkarten verewigen.'
              : 'Discover them on the map, try them in person and collect the cards.'}
          </span>
        </p>
        <MapIntentLink href="/map" className="et-btn et-btn-lg">
          {locale === 'de' ? 'Map öffnen' : 'Explore the map'}
        </MapIntentLink>
      </div>
      <MapIntentLink
        href="/must-eats"
        className={styles.heroArt}
        aria-label={locale === 'de' ? 'Must Eats entdecken' : 'Discover Must Eats'}
      >
        <span className={styles.heroFan}>
          {[
            [styles.heroCardLeft, 'sausage.webp?v=20261028', 'Spicy Thai Sausage · Bar Basta'],
            [styles.heroCardRight, 'sabich.webp?v=20261028', 'Sabich · Kitten Deli'],
            [styles.heroCardFront, 'fish.webp?v=20261028', 'Kinmedai Sashimi · November Brasserie'],
          ].map(([position, file, alt]) => (
            <span key={file} className={`${styles.heroCard} ${position}`} data-hero-card="">
              <SiteImage
                src={`${ART}/${file}`}
                width={1026}
                height={1410}
                sizes="(max-width: 767px) 137px, 17vw"
                alt={alt}
                priority
                quality={75}
                fetchPriority="high"
              />
            </span>
          ))}
        </span>
      </MapIntentLink>
    </div>
  );
}
