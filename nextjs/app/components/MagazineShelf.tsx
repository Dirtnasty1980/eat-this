import type { ComponentProps } from 'react';
import { formatArticleDate } from '@/lib/articleDate';
import { Link } from '@/i18n/navigation';
import MagazineCover from './MagazineCover';
import { magazineTitle } from '@/lib/magazineEdition';
import MagazineLink from './MagazineLink';
import styles from './MagazineShelf.module.css';

type Issue = Pick<ComponentProps<typeof MagazineCover>, 'title' | 'date' | 'issue' | 'cover'> & {
  slug: string;
  imageUrl?: string;
};

type Locale = 'de' | 'en';

export function MagazineStory({ issue, locale, compact = false }: {
  issue: Issue;
  locale: Locale;
  compact?: boolean;
}) {
  const { slug, imageUrl, ...cover } = issue;
  const date = formatArticleDate(cover.date, locale);
  const number = cover.issue ? `Issue ${cover.issue}` : '';
  return (
    <MagazineLink
      href={`/news/${slug}`}
      className={compact ? `${styles.story} ${styles.compact}` : styles.story}
    >
      <span className={styles.cover} aria-hidden="true">
        <MagazineCover slug={slug} {...cover} image={imageUrl} locale={locale}
          sizes="(max-width: 600px) 22vw, 132px" widths={[160, 240, 320, 480]} />
      </span>
      <span className={styles.text}>
        {(number || date) && (
          <span className={styles.meta}>
            {number && <span>{number}</span>}
            {number && date && ' · '}
            {date && <time dateTime={cover.date ?? undefined}>{date}</time>}
          </span>
        )}
        <strong className={styles.caption}>{magazineTitle(cover.title)}</strong>
      </span>
    </MagazineLink>
  );
}

export default function MagazineShelf({ issues, heading, locale, inArticle = false }: {
  inArticle?: boolean;
  issues: Issue[];
  heading: string;
  locale: Locale;
}) {
  if (!issues.length) return null;
  return (
    <section className={inArticle ? `${styles.rows} ${styles.article}` : styles.rows} aria-labelledby="more-issues">
      <h2 className={styles.title} id="more-issues">{heading}</h2>
      <ul className={styles.issues} role="list">
        {issues.map(issue => (
          <li key={issue.slug}>
            <MagazineStory issue={issue} locale={locale} compact={inArticle} />
          </li>
        ))}
      </ul>
      <Link className={`et-btn et-btn-sm ${styles.archive}`} href="/news">
        {locale === 'de' ? 'Zum Magazin' : 'View magazine'}
      </Link>
    </section>
  );
}
