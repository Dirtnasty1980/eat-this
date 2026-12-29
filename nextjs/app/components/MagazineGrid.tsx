import { Link } from '@/i18n/navigation';
import type { HubArticle } from '@/lib/home/getHomeData';
import { magazineTitle } from '@/lib/magazineEdition';
import MagazineCover from './MagazineCover';
import MagazineLink from './MagazineLink';
import styles from './MagazineGrid.module.css';

type DatedIssue = HubArticle & { month: string };
type Locale = 'de' | 'en';
const sentenceBreak = /(?<=[.!?])\s+(?=\p{Lu})/u;

function Folio({ article, label, plain = false }: { article: DatedIssue; label: string; plain?: boolean }) {
  return (
    <>
      <span className={plain ? undefined : 'et-label'}>{label} {String(article.issue).padStart(2, '0')}</span>
      {article.month && <time dateTime={article.date ?? undefined}>{article.month}</time>}
    </>
  );
}

function Excerpt({ text, compact = false }: { text?: string; compact?: boolean }) {
  if (!text) return null;
  const [intro, ...rest] = text.split(sentenceBreak);
  const showRest = rest.length > 0 && (!compact || text.length <= 140);
  return (
    <p className={styles.excerpt}>
      {intro}{showRest && <span> {rest.join(' ')}</span>}
    </p>
  );
}

function Issue({ article, locale, index }: { article: DatedIssue; locale: Locale; index: number }) {
  const title = magazineTitle(article.title);
  const { excerpt } = article;
  const caption = article.restaurantName || title;
  const published = index > 0 && article.date && article.month
    ? new Date(article.date).toLocaleDateString(locale === 'de' ? 'de-DE' : 'en-US', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
      })
    : null;
  const sizes = index === 0
    ? '(max-width: 599px) min(65vw, 320px), min(38vw, 440px)'
    : index <= 3
      ? '(max-width: 599px) 42vw, min(25vw, 365px)'
      : '(max-width: 599px) 42vw, (max-width: 899px) 22vw, min(15vw, 218px)';
  return (
    <MagazineLink
      href={`/news/${article.slug}`}
      className={styles.cover}
      data-home-issue={article.issue}
      aria-label={index === 0 ? title : undefined}
      aria-description={index > 0 && caption !== title ? title : undefined}
    >
      <span className={styles.art} aria-hidden="true">
        <MagazineCover
          slug={article.slug}
          title={article.title} image={article.image} issue={article.issue} month={article.month}
          locale={locale} cover={article.cover}
          sizes={sizes}
          widths={index === 0 ? [480, 800, 1200] : [240, 480, 800]}
        />
      </span>
      {index > 0 && (
        <div className={styles.caption}>
          <div className={styles.short}>
            <h4>
              {caption}<sup>&nbsp;<span>{locale === 'en' ? 'Issue' : 'Ausgabe'} </span>{String(article.issue).padStart(2, '0')}</sup>
            </h4>
            {published && <time dateTime={article.date ?? undefined}>{published}</time>}
          </div>
          <p className={styles.metadata}><Folio article={article} label="Issue" /></p>
          <h3 className={styles.title}>{title}</h3>
          <Excerpt text={excerpt} compact />
        </div>
      )}
    </MagazineLink>
  );
}

export default function MagazineGrid({ articles, locale }: { articles: DatedIssue[]; locale: Locale }) {
  const [current, ...earlier] = articles.slice(0, 8);
  if (!current) return null;
  const en = locale === 'en';
  const read = en ? 'Read article' : 'Artikel lesen';
  const heading = en ? 'Earlier issues' : 'Frühere Ausgaben';
  const title = magazineTitle(current.title);
  return (
    <section className={styles.section} id="hub-magazine" data-hub-magazine="" aria-labelledby="home-magazine-title">
      <div className={styles.inner}>
        <header className={styles.header}>
          <h2 className={`et-title-dot ${styles.heading}`} id="home-magazine-title">{en ? 'Magazine' : 'Magazin'}</h2>
          <p className={styles.folio}><Folio article={current} label={en ? 'Issue' : 'Ausgabe'} plain /></p>
        </header>
        <div className={styles.feature}>
          <Issue article={current} locale={locale} index={0} />
          <div className={styles.lead}>
            <p className={styles.metadata}><Folio article={current} label="Issue" /></p>
            <h3 className={styles.title}>{title}</h3>
            <Excerpt text={current.excerpt} />
            <MagazineLink
              href={`/news/${current.slug}`}
              coverFrom={`[data-home-issue="${current.issue}"]`}
              className="et-btn"
              aria-label={`${read}: ${title}`}
            >
              {read}
            </MagazineLink>
          </div>
        </div>
        {earlier.length > 0 && (
          <>
            <h3 className={styles.earlier}>{heading}</h3>
            <ol className={styles.shelf} aria-label={heading}>
              {earlier.map((article, i) => (
                <li key={article.slug}><Issue article={article} locale={locale} index={i + 1} /></li>
              ))}
            </ol>
          </>
        )}
        <Link href="/news" className={`et-btn ${styles.archive}`}>{en ? 'All issues' : 'Alle Ausgaben'}</Link>
      </div>
    </section>
  );
}
