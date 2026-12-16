import type { RestaurantArticleCard } from '@/lib/types';
import { articleCardText } from '@/lib/articleCard';
import MagazineCover from './MagazineCover';
import MagazineLink from './MagazineLink';
import section from './RestaurantSection.module.css';
import styles from './RestaurantArticlesSection.module.css';

interface Props {
  articles: RestaurantArticleCard[];
  locale: 'de' | 'en';
}

function Issue({ article, locale, featured = false }: {
  article: RestaurantArticleCard;
  locale: Props['locale'];
  featured?: boolean;
}) {
  const de = locale === 'de';
  const { title, date, kicker } = articleCardText(article, locale);
  const number = article.issue ? `${de ? 'Ausgabe' : 'Issue'} ${article.issue}` : kicker;
  const summary = de ? article.summaryDe : article.summary;
  return (
    <MagazineLink href={`/news/${article.slug}`} className={featured ? styles.feature : styles.issue} scrollPeek={featured}>
      <span className={styles.cover} aria-hidden="true">
        <MagazineCover title={title} image={article.imageUrl} issue={article.issue}
          date={article.date} locale={locale} cover={article.cover}
          sizes={featured ? '(max-width: 480px) 74vw, 360px' : '96px'}
          widths={featured ? [320, 480, 720] : [160, 240]} />
      </span>
      <span className={styles.text}>
        {(number || date) && (
          <span className={styles.meta}>
            {number}{number && date ? ' · ' : ''}{date && <time dateTime={article.date}>{date}</time>}
          </span>
        )}
        <strong className={styles.title}>{title}</strong>
        {featured && <>
          {summary && <span className={styles.summary}>{summary}</span>}
          <span className="et-btn et-btn-square">{de ? 'Artikel lesen' : 'Read article'}</span>
        </>}
      </span>
    </MagazineLink>
  );
}

/** Die spezifischste Geschichte kommt zuerst, weitere Hefte folgen kompakt. */
export default function RestaurantArticlesSection({ articles, locale }: Props) {
  const [lead, ...others] = articles;
  if (!lead) return null;
  return (
    <section id="magazin" className={styles.magazine} aria-labelledby="spot-articles">
      <h2 id="spot-articles" className={section.heading}>
        {locale === 'de' ? 'Im Magazin' : 'In the magazine'}
      </h2>
      <Issue article={lead} locale={locale} featured />
      {!!others.length && (
        <div className={styles.others}>
          {others.map(article => <Issue key={article._id} article={article} locale={locale} />)}
        </div>
      )}
    </section>
  );
}
