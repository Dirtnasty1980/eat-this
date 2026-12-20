import type { ComponentProps } from 'react';
import { Link } from '@/i18n/navigation';
import MagazineCover from './MagazineCover';
import MagazineLink from './MagazineLink';
import styles from './MagazineShelf.module.css';

type Issue = Pick<ComponentProps<typeof MagazineCover>, 'title' | 'date' | 'issue' | 'cover'> & {
  slug: string;
  imageUrl?: string;
};

export default function MagazineShelf({ issues, heading, locale }: {
  issues: Issue[];
  heading: string;
  locale: 'de' | 'en';
}) {
  if (!issues.length) return null;
  const sizes = issues.length === 1
    ? '(max-width: 767px) min(46vw, 230px), 220px'
    : issues.length === 2
      ? '(max-width: 767px) min(40vw, 206px), 220px'
      : '(max-width: 767px) min(30vw, 154px), 164px';

  return (
    <section className={styles.shelf} aria-labelledby="more-issues">
      <h2 className={styles.title} id="more-issues">{heading}</h2>
      <ul className={styles.fan} role="list">
        {issues.map(({ slug, imageUrl, ...issue }, index) => (
          <li key={slug}>
            <MagazineLink href={`/news/${slug}`} className={styles.card} scrollPeek={index === 0}>
              <MagazineCover {...issue} image={imageUrl} locale={locale} sizes={sizes} widths={[320, 480, 800]} />
            </MagazineLink>
          </li>
        ))}
      </ul>
      <Link className={`et-btn et-btn-sm et-btn-square ${styles.archive}`} href="/news">
        {locale === 'de' ? 'Zum Magazin' : 'View magazine'}
      </Link>
    </section>
  );
}
