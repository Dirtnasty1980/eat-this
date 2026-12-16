'use client';

import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import type { CategoryRef, RestaurantCard } from '@/lib/types';
import { categoryArt } from '@/lib/categoryArt';
import { localizedCategoryName } from '@/lib/categories';
import { spotNameWithoutDistrict } from '@/lib/home/spotNameWithoutDistrict';
import { normalizeName } from '@/lib/normalizeName';
import CategoryPackLink from './CategoryPackLink';
import Image from './SiteImage';
import { sanityCroppedSources } from '@/lib/sanity-image-presets';
import section from './RestaurantSection.module.css';
import styles from './RestaurantCategories.module.css';

function RecommendationPhoto({ src }: { src: string }) {
  // The phone layout shows one wide crop. Keep the original framing for columns.
  const phone = sanityCroppedSources(src, [360, 480, 640, 672, 750, 828, 1080, 1200], 1.8, 75);
  return (
    <picture>
      {phone && <source media="(max-width: 599.98px)" srcSet={phone.srcSet} sizes="calc(100vw - 40px)" />}
      <Image src={src} fill sizes="(max-width: 599.98px) calc(100vw - 40px), (max-width: 900px) 46vw, 415px" alt="" />
    </picture>
  );
}

type Category = CategoryRef & {
  spots: Pick<RestaurantCard, 'slug' | 'name' | 'district' | 'photo'>[];
};

export default function RestaurantCategories({ categories, locale }: {
  categories: Category[];
  locale: 'de' | 'en';
}) {
  const [selected, setSelected] = useState(categories[0]?.slug);
  if (!categories.length) return null;
  const active = categories.find(category => category.slug === selected) ?? categories[0];
  const de = locale === 'de';
  const single = categories.length === 1;
  const heading = de
    ? (single ? 'Mehr in dieser Kategorie' : 'Mehr in diesen Kategorien')
    : (single ? 'More in this category' : 'More in these categories');

  return (
    <nav id="kategorien" className={styles.categories} aria-label={de ? 'Kategorien dieses Spots' : 'Categories of this spot'}>
      <h2 className={section.heading}>{heading}</h2>
      <div className={styles.packs}>
        {categories.map((category, index) => {
          const art = categoryArt(category.slug);
          const name = localizedCategoryName(category, locale);
          const content = <>
            {art && <Image src={art} alt="" width={945} height={1490} sizes="(max-width: 560px) 21vw, 118px" />}
            <span>{name}</span>
          </>;
          if (single) {
            return (
              <CategoryPackLink key={category.slug} slug={category.slug}>
                <span className={styles.pack}>{content}</span>
              </CategoryPackLink>
            );
          }
          return (
            <button type="button" className={styles.pack} key={category.slug}
              aria-pressed={category.slug === active.slug} aria-controls={`group-${category.slug}`}
              onClick={() => setSelected(category.slug)}
              onKeyDown={event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                const step = event.key === 'ArrowRight' ? 1 : -1;
                const next = (index + step + categories.length) % categories.length;
                event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
                setSelected(categories[next].slug);
              }}
            >{content}</button>
          );
        })}
      </div>
      {categories.map(category => {
        const name = localizedCategoryName(category, locale);
        return (
          <div key={category.slug} hidden={category.slug !== active.slug} id={`group-${category.slug}`}>
            {!!category.spots.length && (
              <div className={styles.spots}>
                {category.spots.map(spot => (
                  <Link key={spot.slug} href={`/restaurant/${spot.slug}`} prefetch={false} className={styles.spot}>
                    {spot.photo && <RecommendationPhoto src={spot.photo} />}
                    <strong className="et-label-title et-label-tape">{normalizeName(spotNameWithoutDistrict(spot.name, spot.district))}</strong>
                    {spot.district && <span className="et-label et-label-paper et-label-tape">{spot.district}</span>}
                  </Link>
                ))}
              </div>
            )}
            <Link href={`/kategorie/${category.slug}`} className="et-btn et-btn-square">
              {de ? `Alle ${name}-Spots` : `All ${name} spots`}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
