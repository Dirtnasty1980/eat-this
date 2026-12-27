import HeroRemy from './HeroRemy';
import MapIntentLink from './MapIntentLink';
import SiteImage from './SiteImage';
import styles from './HubSection.module.css';

interface Props {
  locale: 'de' | 'en';
}
const ART = '/pics/home/silver-hero';

/** One server-rendered hero for guests and members, independent of auth hydration. */
export default function HubHeroCopy({ locale }: Props) {
  return (
    <div className={styles.heroCopy}>
      <div className={styles.heroBrandGroup}>
        <div className={styles.heroBrand}>
          <span className={styles.heroMark} data-hero-mark="" role="img" aria-label="Eat This" />
        </div>
        <h1 className={styles.heroHeadline}>
          <span className={styles.heroAccessible}>We tell you what to eat</span>
          <span className={styles.heroSloganDesktop} aria-hidden="true" />
          <span className={styles.heroSloganMobile} aria-hidden="true" />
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
      <div className={styles.heroArt}>
        <div className={styles.heroFan}>
          <HeroRemy locale={locale} />
          <MapIntentLink
            href="/must-eats"
            className={styles.heroDeck}
            aria-label={locale === 'de' ? 'Must Eats entdecken' : 'Discover Must Eats'}
          >
            {[
              [styles.heroCardLeft, 'sausage.webp?v=20261028', 'Spicy Thai Sausage · Bar Basta'],
              [styles.heroCardRight, 'sabich.webp?v=20261028', 'Sabich · Kitten Deli'],
              [styles.heroCardFront, 'fish.webp?v=20261028', 'Kinmedai Sashimi · November Brasserie'],
            ].map(([position, file, alt]) => (
              <span key={file} className={`${styles.heroCard} ${position}`} data-hero-card="">
                <span className={styles.heroFace}>
                  <SiteImage
                    src={`${ART}/${file}`}
                    width={1026}
                    height={1410}
                    sizes="(max-width: 767px) 137px, 17vw"
                    alt={alt}
                    quality={75}
                    {...(position === styles.heroCardFront || position === styles.heroCardRight
                      ? { priority: true, fetchPriority: 'high' as const }
                      : { loading: 'eager' as const, fetchPriority: 'auto' as const })}
                  />
                </span>
              </span>
            ))}
          </MapIntentLink>
        </div>
      </div>
    </div>
  );
}
