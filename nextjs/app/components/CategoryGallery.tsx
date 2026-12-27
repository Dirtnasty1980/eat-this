import type { CSSProperties } from 'react';
import { categoryArt, categoryTile } from '@/lib/categoryArt';
import Image from './SiteImage';
import CategoryPackLink from './CategoryPackLink';
import styles from './CategoryGallery.module.css';

type CategoryItem = { slug: string; label: string; count?: number };

function CategoryPacks({ items, prioritize = false }: { items: CategoryItem[]; prioritize?: boolean }) {
  return (
    <ul className={styles.packs}>
      {items.map((item, index) => {
        const art = categoryArt(item.slug);
        const tone = categoryTile(item.slug);
        return (
          <li
            key={item.slug}
            data-ink={tone?.ink || undefined}
            style={tone ? ({ '--tile': tone.tile } as CSSProperties) : undefined}
          >
            <CategoryPackLink slug={item.slug}>
              <span className={styles.stage}>
                {art && <Image src={art} alt="" width={945} height={1490}
                  sizes={prioritize
                    ? '(max-width: 767px) 19vw, (max-width: 1500px) 9vw, 120px'
                    : '(max-width: 767px) 19vw, (max-width: 1500px) 11vw, 154px'}
                  priority={prioritize && index < 3} />}
              </span>
              <span className={styles.label}>{item.label}</span>
            </CategoryPackLink>
            {item.count !== undefined && (
              <span className={styles.count}>{item.count} {item.count === 1 ? 'Spot' : 'Spots'}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function CategoryGallery({ items, locale }: {
  items: CategoryItem[];
  locale: 'de' | 'en';
}) {
  const de = locale === 'de';
  return (
    <section className={styles.gallery} aria-labelledby="category-title">
      <header className={styles.header}>
        <h1 className="et-page-title" id="category-title">{de ? 'Kategorien' : 'Categories'}</h1>
      </header>
      <nav aria-label={de ? 'Alle Kategorien' : 'All categories'}>
        <CategoryPacks items={items} prioritize />
      </nav>
    </section>
  );
}

export function CategoryRecommendations({ items, heading }: { items: CategoryItem[]; heading: string }) {
  const order = ['pizza', 'coffee', 'drinks', 'sweets', 'breakfast', 'lunch', 'dinner', 'fast-food', 'fine-dining'];
  const picks = order.flatMap(slug => items.filter(item => item.slug === slug)).slice(0, 4);
  if (!picks.length) return null;
  return (
    <nav className={styles.recommendations} aria-labelledby="more-categories">
      <h2 id="more-categories">{heading}</h2>
      <CategoryPacks items={picks} />
    </nav>
  );
}
