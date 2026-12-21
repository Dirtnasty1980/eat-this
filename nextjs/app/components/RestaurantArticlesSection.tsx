import type { RestaurantArticleCard } from '@/lib/types';
import type { GuideTeaser } from '@/lib/sanity.server';
import { articleCardText } from '@/lib/articleCard';
import { MagazineStory } from './MagazineShelf';
import section from './RestaurantSection.module.css';
import styles from './RestaurantArticlesSection.module.css';

export default function RestaurantArticlesSection({ article, guide, locale }: {
  article?: RestaurantArticleCard;
  guide?: GuideTeaser | null;
  locale: 'de' | 'en';
}) {
  const issue = article ?? (guide?.noIndex ? null : guide);
  if (!issue) return null;
  const title = article ? articleCardText(article, locale).title : issue.title;
  return (
    <section id="magazin" className={styles.magazine} aria-labelledby="spot-articles">
      <h2 id="spot-articles" className={section.heading}>
        {locale === 'de' ? 'Im Magazin' : 'In the magazine'}
      </h2>
      <div className={styles.issue}>
        <MagazineStory locale={locale} issue={{
          slug: issue.slug, title, imageUrl: issue.imageUrl, issue: issue.issue, date: issue.date, cover: issue.cover,
        }} />
      </div>
    </section>
  );
}
