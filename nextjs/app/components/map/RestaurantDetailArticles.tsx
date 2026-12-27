'use client';
import MagazineCover from '../MagazineCover';
import { magazineTitle } from '@/lib/magazineEdition';
import MagazineLink from '../MagazineLink';
import type { RestaurantArticleCard } from '@/lib/types';
import { articleCardText } from '@/lib/articleCard';
import styles from './RestaurantDetailArticles.module.css';

interface Props {
  articles: RestaurantArticleCard[];
  locale: 'de' | 'en';
}

/** The same magazine covers and opening interaction as the restaurant page,
 * sized for the map detail's narrow column. */
export default function RestaurantDetailArticles({ articles, locale }: Props) {
  if (articles.length === 0) return null;
  const heading = locale === 'de' ? 'Im Magazin' : 'In the magazine';

  return (
    <section className={styles.articles} aria-label={heading}>
      <h3 className="et-label">{heading}</h3>
      <ul className={styles.list}>
        {articles.map((article, index) => {
          const { title, kicker, date } = articleCardText(article, locale);
          return (
            <li key={article._id}>
              <MagazineLink href={`/news/${article.slug}`} className={styles.issue} scrollPeek={index === 0}>
                <span className={styles.cover}>
                  <MagazineCover
                    slug={article.slug}
                    title={title}
                    image={article.imageUrl}
                    issue={article.issue}
                    date={article.date}
                    locale={locale}
                    cover={article.cover}
                    sizes="112px"
                    widths={[128, 240, 360, 480]}
                    loading={index === 0 ? 'eager' : 'lazy'}
                  />
                </span>
                <span className={styles.copy}>
                  {(kicker || date) && (
                    <span className={styles.meta}>{[kicker, date].filter(Boolean).join(' · ')}</span>
                  )}
                  <span className={styles.title}>{magazineTitle(title)}</span>
                </span>
              </MagazineLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
