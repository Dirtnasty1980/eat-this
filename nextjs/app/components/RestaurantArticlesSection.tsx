import type { RestaurantArticleCard } from '@/lib/types';
import type { GuideTeaser } from '@/lib/sanity.server';
import { articleCardText } from '@/lib/articleCard';
import { MagazineStory } from './MagazineShelf';
import section from './RestaurantSection.module.css';
import styles from './RestaurantArticlesSection.module.css';

export default function RestaurantArticlesSection({ articles, guide, locale }: {
  articles: RestaurantArticleCard[];
  guide?: GuideTeaser | null;
  locale: 'de' | 'en';
}) {
  const issues = articles.length
    ? articles.map(article => ({ ...article, title: articleCardText(article, locale).title }))
    : guide && !guide.noIndex ? [guide] : [];
  if (!issues.length) return null;
  return (
    <section id="magazin" className={`${section.band} ${styles.magazine}`} aria-labelledby="spot-articles">
      <h2 id="spot-articles" className={section.heading}>
        {locale === 'de' ? 'Im Magazin' : 'In the magazine'}
      </h2>
      <div className={styles.issue}>
        {issues.map(({ slug, title, imageUrl, issue, date, cover }) => (
          <MagazineStory key={slug} locale={locale} issue={{ slug, title, imageUrl, issue, date, cover }} />
        ))}
      </div>
    </section>
  );
}
