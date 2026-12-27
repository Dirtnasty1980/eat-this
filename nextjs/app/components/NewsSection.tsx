import SiteFooter from './SiteFooter';
import MagazineCover, { formatMonth } from './MagazineCover';
import NewsFanImage from './NewsFanImage';
import { magazineTitle } from '@/lib/magazineEdition';
import MagazineLink from './MagazineLink';
import type { NewsArticle } from '@/lib/types';
import styles from './NewsSection.module.css';

interface NewsSectionProps {
  /** Newest first; issue numbers count back from the length of this list. */
  articles: NewsArticle[];
  locale: 'de' | 'en';
}

// Der Fächer steht innerhalb der Seitenränder und ist höchstens 940 px breit.
// MagazineCover uses the second width for the default source, scaled to each layer.
const FAN_WIDTHS = [320, 480, 540, 640, 800, 1200];
function fanSizes(front: boolean) {
  return [
    `(orientation: landscape) and (max-height: 500px) and (max-width: 1023.98px) min(${front ? 60 : 51}svh, calc((100vw - 56px) * ${front ? .36 : .306}))`,
    `(max-width: 599.98px) calc((100vw - 40px) * ${front ? .53 : .42})`,
    front ? '(min-width: 1024px) min(370px, 25vw)' : '(min-width: 1024px) min(300px, 20.25vw)',
    front ? 'min(376px, 38vw)' : 'min(319.6px, 31.7vw)',
  ].join(', ');
}

// The same two covers appear in the fan and in larger slots below it.
function recentSizes(index: number) {
  const first = index === 0;
  return [
    `(orientation: landscape) and (max-height: 500px) and (max-width: 1023.98px) ${first ? 50 : 46}svh`,
    `(max-width: 599.98px) min(${first ? 320 : 270}px, calc((100vw - 40px) * ${first ? 0.8 : 0.7}))`,
    `(max-width: 1023.98px) ${first ? 30 : 25.5}vw`,
    'min(290px, 20vw)',
  ].join(', ');
}

function archiveSizes(index: number) {
  return [
    '(max-width: 639px) min(320px, calc((100vw - 40px) * .8))',
    '(max-width: 1023px) 30vw',
    index % 5 < 3 ? 'min(372px, 25.5vw)' : 'min(290px, 20vw)',
  ].join(', ');
}

function IssueMeta({ article, issue, locale }: { article: NewsArticle; issue: number; locale: 'de' | 'en' }) {
  const month = formatMonth(article.date, locale);
  return <p className={styles.meta}>
    <span>Issue {issue}</span>
    {month && <><span aria-hidden="true"> · </span><time dateTime={article.date}>{month}</time></>}
  </p>;
}

/** A tangible, open issue fan leads into the two recent stories and the cover grid. */
export default function NewsSection({ articles, locale }: NewsSectionProps) {
  const de = locale === 'de';
  const titleOf = (article: NewsArticle) => magazineTitle(de && article.titleDe ? article.titleDe : article.title);
  const excerptOf = (article: NewsArticle) => (de
    ? article.previewExcerptDe || article.excerptDe || article.previewExcerpt || article.excerpt
    : article.previewExcerpt || article.excerpt) || '';
  const issueOf = (index: number) => articles.length - index;
  const [current] = articles;
  const recent = articles.slice(1, 3);
  const archive = articles.slice(3);
  const read = de ? 'Lesen' : 'Read';

  return (
    <div className={`app-page active ${styles.page}`} data-page="news">
      {/* Im Telefon-Hochformat steckt das Papier direkt im CSS. */}
      <link rel="preload" as="image" href="/pics/magazine-paper.webp" media="(min-width: 600px), (orientation: landscape)" fetchPriority="high" />
      {/* Die beiden Papiertexturen des Fächers schon vor dem CSS anfordern. */}
      {current && <link rel="preload" as="image" href="/pics/vintage/cover-wear-b.webp?v=1" fetchPriority="high" />}
      {recent.length > 0 && <link rel="preload" as="image" href="/pics/vintage/cover-wear-a.webp?v=1" fetchPriority="high" />}
      <main id="news" className={styles.shell} data-insight-content="">
        <header className={styles.hero} data-insight-header="">
          <h1 className="et-page-title">{de ? 'Magazin' : 'Magazine'}</h1>
          {current ? (
            <section className={styles.lead} aria-labelledby="news-current">
              <div className={styles.fan}>
                <MagazineLink href={`/news/${current.slug}`} className={styles.leadCover} data-current-issue="">
                  <MagazineCover
                    slug={current.slug} title={titleOf(current)} image={current.imageUrl} issue={issueOf(0)} date={current.date}
                    locale={locale} cover={current.cover} priority
                    sizes={fanSizes(true)} widths={FAN_WIDTHS} imageComponent={NewsFanImage}
                  />
                </MagazineLink>
                {recent.map((article, index) => <MagazineLink key={article.slug} href={`/news/${article.slug}`} className={`${styles.fanSide} ${index === 0 ? styles.fanLeft : styles.fanRight}`}>
                  <MagazineCover slug={article.slug} title={titleOf(article)} image={article.imageUrl} issue={issueOf(index + 1)} date={article.date}
                    locale={locale} cover={article.cover} loading="eager"
                    sizes={fanSizes(false)} widths={FAN_WIDTHS} imageComponent={NewsFanImage} />
                </MagazineLink>)}
              </div>
              <div className={styles.leadCopy}>
                <p className={styles.leadMeta}><span className="et-label">{de ? 'Aktuelle Ausgabe' : 'Current issue'} · Issue {issueOf(0)}</span></p>
                <h2 id="news-current" className={styles.currentTitle}>{titleOf(current)}</h2>
                {excerptOf(current) && <p className={styles.issueExcerpt}>{excerptOf(current)}</p>}
                <MagazineLink href={`/news/${current.slug}`} className={`et-btn et-btn-lg ${styles.read}`} coverFrom="[data-current-issue]" aria-label={`${read}: ${titleOf(current)}`}>
                  {read}
                </MagazineLink>
              </div>
            </section>
          ) : <p className={styles.empty}>{de ? 'Aktuell keine Artikel — schau bald wieder vorbei.' : 'No articles right now — check back soon.'}</p>}
        </header>

        {recent.length > 0 && <section className={styles.recent} data-recent-issues>
          <ul className={styles.featureList} role="list">
            {recent.map((article, index) => <li key={article.slug} className={styles.feature}>
              <MagazineLink href={`/news/${article.slug}`} className={styles.featureLink}>
                <span className={styles.featureMedia} aria-hidden="true">
                  <MagazineCover
                    slug={article.slug} title={titleOf(article)} image={article.imageUrl} issue={issueOf(index + 1)} date={article.date}
                    locale={locale} cover={article.cover}
                    loading="lazy" sizes={recentSizes(index)} widths={[320, 480, 540, 640, 800, 1200]}
                  />
                </span>
                <div>
                  <IssueMeta article={article} issue={issueOf(index + 1)} locale={locale} />
                  <h2 className={styles.featureTitle}>{titleOf(article)}</h2>
                  {excerptOf(article) && <p className={styles.featureExcerpt}>{excerptOf(article)}</p>}
                </div>
              </MagazineLink>
            </li>)}
          </ul>
        </section>}

        {archive.length > 0 && <section aria-labelledby="news-archive">
          <h2 id="news-archive" className={styles.archiveLabel}>{de ? 'Magazinarchiv' : 'Magazine archive'}</h2>
          <ul className={styles.archiveList} role="list">
            {archive.map((article, index) => <li key={article.slug} className={styles.archiveItem}>
              <MagazineLink href={`/news/${article.slug}`} className={styles.archiveLink}>
                <span className={styles.archiveCover} aria-hidden="true">
                  <MagazineCover
                    slug={article.slug} title={titleOf(article)} image={article.imageUrl} issue={issueOf(index + 3)} date={article.date}
                    locale={locale} cover={article.cover} sizes={archiveSizes(index)}
                    loading="lazy" widths={[160, 240, 320, 480, 640, 840]}
                  />
                </span>
                <div className={styles.archiveCopy}>
                  <IssueMeta article={article} issue={issueOf(index + 3)} locale={locale} />
                  <h3 className={styles.featureTitle}>{titleOf(article)}</h3>
                  {excerptOf(article) && <p className={styles.featureExcerpt}>{excerptOf(article)}</p>}
                </div>
              </MagazineLink>
            </li>)}
          </ul>
        </section>}
      </main>
      <SiteFooter />
    </div>
  );
}
