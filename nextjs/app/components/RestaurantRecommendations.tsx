import { Link } from '@/i18n/navigation';
import type { RestaurantRecommendation } from '@/lib/types';
import { spotNameWithoutDistrict } from '@/lib/home/spotNameWithoutDistrict';
import { pickLocale } from '@/lib/i18n/pickLocale';
import RestaurantSpotCard from './RestaurantSpotCard';
import SpotFavorite from './SpotFavorite';
import section from './RestaurantSection.module.css';
import styles from './RestaurantRecommendations.module.css';

export default function RestaurantRecommendations({ variant, heading, spots, href, label, locale }: {
  variant: 'featured' | 'nearby';
  heading: string;
  spots: RestaurantRecommendation[];
  href?: string;
  label: string;
  locale: 'de' | 'en';
}) {
  if (!spots.length) return null;
  const featured = variant === 'featured';
  const headingId = featured ? 'category-next' : 'discovery-next';
  return (
    <section id={featured ? 'kategorien' : undefined} aria-labelledby={headingId}
      className={featured ? styles.categories : section.band}>
      <h2 className={section.heading} id={headingId}>{heading}</h2>
      <ul className={featured ? styles.featured : styles.nearby} role="list">
        {spots.map(spot => (
          <li key={spot._id} data-spot-card="">
            <RestaurantSpotCard
              variant={variant}
              locale={locale}
              spot={{
                ...spot,
                name: spotNameWithoutDistrict(spot.name, spot.district),
                district: featured ? spot.district : undefined,
              }}
              description={featured ? pickLocale(spot.shortDescription, spot.shortDescriptionEn, locale) : undefined}
              heart={featured && <SpotFavorite spot={spot} locale={locale} />}
            />
          </li>
        ))}
      </ul>
      {href && <Link href={href} className="et-btn et-btn-sm et-btn-square">{label}</Link>}
    </section>
  );
}
