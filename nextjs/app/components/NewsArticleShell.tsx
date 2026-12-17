import { articleContent } from '@/lib/article-content';
import Image from '@/app/components/SiteImage';
import { PortableTextRenderer, extractHeadings } from '@/lib/PortableTextRenderer';
import { Link } from '@/i18n/navigation';
import type {
  NewsArticle,
  MustEatCardBlock,
  SpotCardBlock,
  ArticleImageBlock,
  ArticleCardBlock,
  PortableTextBlock,
} from '@/lib/types';
import RestaurantSpotCard from './RestaurantSpotCard';
import { articleCardText } from '@/lib/articleCard';
import { categoryArt } from '@/lib/categoryArt';
import { normalizeName } from '@/lib/normalizeName';
import SiteFooter from './SiteFooter';
import NewsArticleShare from './NewsArticleShare';
import ArticleMotion from './ArticleMotion';
import MagazineCover from './MagazineCover';
import MagazineLink from './MagazineLink';
import { articleHubLink, articleHubLabel } from '@/lib/seo/articleHubLinks';
import { chapterShortLabel } from '@/lib/headingDeck';
import { sanityImageSize } from '@/lib/sanity-image-presets';
import { safeHttpUrl } from '@/lib/safeHttpUrl';
import styles from './NewsArticleShell.module.css';
import { PhotoCredit, shownPhotoCredit } from './PhotoCredit';
import BerlinMapLink from './BerlinMapLink';
import sectionStyles from './RestaurantSection.module.css';
import geography from '@/lib/berlin-discovery-map.json';
import ArticleMustEatArtwork from './ArticleMustEatArtwork';

interface Props {
  article?: NewsArticle | null;
  relatedArticles?: NewsArticle[];
  locale?: string;
  isActive?: boolean;
}

function formatDate(iso: string | undefined, locale: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(locale === 'de' ? 'de-DE' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

type TextBlock = PortableTextBlock & { style?: string; children?: { text?: string }[] };

/** GIFs behalten am Telefon den Rahmen; Fotos laufen randlos (CSS `[data-gif]`). */
function isGif(url: string | undefined): boolean {
  return /\.gif(?:$|\?)/i.test(url ?? '');
}

function blockText(block: TextBlock): string {
  return (block.children ?? []).map((c) => c.text ?? '').join('');
}

function normalizeForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’‚“”„]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Share of `a` that also runs through `b`, in order — a longest-common-
 *  subsequence ratio. Unlike a prefix test it survives the word an editor swaps
 *  or the clause they drop when trimming a paragraph down to a teaser. */
function orderedOverlap(a: string[], b: string[]): number {
  if (!a.length) return 0;
  const row = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prevDiagonal = 0;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = a[i - 1] === b[j - 1] ? prevDiagonal + 1 : Math.max(row[j], row[j - 1]);
      prevDiagonal = above;
    }
  }
  return row[b.length] / a.length;
}

/** Everything up to the first full stop. A dash or a colon does not end a
 *  sentence — plenty of our openings run "Berlin ohne X ist undenkbar – die
 *  Stadt hat ...", and that whole clause is one thought. */
function firstSentence(text: string): string {
  return (text.match(/^[^.!?]+/) ?? [text])[0];
}

/** Zeichen im längsten Wort der Schlagzeile. Am Telefon wird sie nur so weit
 *  verkleinert, dass dieses Wort in die Spalte passt (`--title-longest` im
 *  CSS). Nach einem Bindestrich darf die Zeile ohnehin umbrechen, deshalb
 *  zählt „Bistro-Abende" als zwei Wörter. */
function longestTitleWord(title: string): number {
  return Math.max(1, ...title.split(/\s+/).flatMap((w) => w.split(/(?<=-)/)).map((w) => w.length));
}

/** How much of one opening sentence must run through the other, how far into
 *  the lede the article's opening sentence may reach, and how much of the first
 *  words must match when neither has a sentence to judge. */
const SENTENCE_OVERLAP = 0.7;
const OPENING_REACH = 1.5;
const LEDE_WINDOW = 10;
const LEDE_OVERLAP = 0.8;

/** The excerpt is authored as the article's opening line, so on most pieces it
 *  is word-for-word the first paragraph — printed as a bold lede and then again
 *  right below with a drop cap. When they overlap, the lede loses.
 *
 *  On the Ich-Kolumnen the excerpt is usually that opening *rewritten*: a word
 *  swapped, a sentence dropped, the paragraph after it stitched on. It reads
 *  just as doubled, so past the exact match we ask the question a reader would:
 *  does the lede open on the sentence the article opens on? Only the openings
 *  are compared — further down, a teaser may quote the body and keep its lede. */
function ledeDuplicatesOpening(excerpt: string, blocks: PortableTextBlock[]): boolean {
  if (!excerpt.trim()) return false;
  const first = (blocks as TextBlock[]).find(
    (b) => b._type === 'block' && (b.style ?? 'normal') === 'normal' && blockText(b).trim()
  );
  if (!first) return false;
  const openingText = blockText(first);
  const opening = normalizeForCompare(openingText);
  const lede = normalizeForCompare(excerpt);
  if (!opening || !lede) return false;
  if (opening.startsWith(lede) || lede.startsWith(opening)) return true;

  const ledeSentence = normalizeForCompare(firstSentence(excerpt)).split(' ');
  const openingSentence = normalizeForCompare(firstSentence(openingText)).split(' ');
  // Under four words it is a fragment — "Kein Ranking." lines up with anything.
  if (ledeSentence.length >= 4) {
    if (orderedOverlap(ledeSentence, openingSentence) >= SENTENCE_OVERLAP) return true;
  }
  // The same question from the article's side: a lede may weld the article's
  // short opening sentence to the next one. Measured from the lede's long
  // sentence the overlap is small, from the article's short one complete. Only
  // the lede's start is searched, at most half again as long as the sentence
  // looked for, so a lede that merely closes on that sentence keeps its own
  // opening.
  if (openingSentence.length >= 4) {
    const ledeStart = ledeSentence.slice(0, Math.ceil(openingSentence.length * OPENING_REACH));
    if (orderedOverlap(openingSentence, ledeStart) >= SENTENCE_OVERLAP) return true;
  }

  // Fallback for a lede that opens on a fragment but copies on from there.
  return (
    orderedOverlap(
      lede.split(' ').slice(0, LEDE_WINDOW),
      opening.split(' ').slice(0, LEDE_WINDOW)
    ) >= LEDE_OVERLAP
  );
}

// Sanity guides mark each spot with h2 → spotCard → description. In the
// reading column the description comes first, then the recommendations and spot.
// Keep narrative cards and other editorial blocks in their authored positions.
function articleReadingOrder(blocks: PortableTextBlock[]): PortableTextBlock[] {
  const ordered: PortableTextBlock[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    // Auch ein von Hand gesetztes Must Eat bekommt den Absatz vor der
    // Bildstrecke. Die Bilder einer Reihe bleiben dabei zusammen.
    if (block._type === 'mustEatCard' && ordered.at(-1)?._type === 'image') {
      let start = ordered.length - 1;
      while (ordered[start - 1]?._type === 'image') start--;
      if (ordered[start - 1]?._type === 'block') {
        ordered.splice(start, 0, block);
        continue;
      }
    }
    ordered.push(block);
    if (!('style' in block) || block.style !== 'h2' || blocks[i + 1]?._type !== 'spotCard') {
      continue;
    }
    const card = blocks[++i];
    const companions: PortableTextBlock[] = [];
    while (blocks[i + 1]?._type === 'mustEatCard'
      && blocks[i + 1]._key?.startsWith('auto-must-eat-')) {
      companions.push(blocks[++i]);
    }
    while (i + 1 < blocks.length) {
      const next = blocks[i + 1];
      if (next._type !== 'block' || (next.style && next.style !== 'normal' && next.style !== 'blockquote')) {
        break;
      }
      ordered.push(next);
      i++;
    }
    ordered.push(card, ...companions);
  }
  return ordered;
}

// Sanity liefert dasselbe Asset je nach Zuschnitt mit anderen Parametern.
function imageKey(src: unknown): string {
  return typeof src === 'string' ? src.split(/[?#]/, 1)[0] : '';
}

// Der Spot übernimmt das Porträtfoto mit Alternativtext und Bildnachweis.
function articleLayout(content: PortableTextBlock[], covers: NewsArticle[], hero?: string) {
  const seen = new Set<string>();
  function firstUse(src: unknown) {
    const asset = imageKey(src);
    if (!asset || seen.has(asset)) return false;
    seen.add(asset);
    return true;
  }
  const heroKey = imageKey(hero);
  if (heroKey) seen.add(heroKey);
  const heroDetail = !heroKey ? undefined : content.find(block => block._type === 'image'
    && imageKey(block.imageUrl) === heroKey);
  const last = content.at(-1);
  const portrait = last?._type === 'spotCard' && last.restaurantName && last.restaurantSlug
    && content.filter(block => block._type === 'spotCard').length === 1 ? last : undefined;
  const photo = imageKey(portrait?.restaurantPhoto);
  let portraitDetail: ArticleImageBlock | undefined;
  const editorial = content.filter(block => {
    if (block._type !== 'image') return true;
    if (photo && !seen.has(photo) && imageKey(block.imageUrl) === photo) {
      portraitDetail ??= block as ArticleImageBlock;
      return false;
    }
    return firstUse(block.imageUrl);
  });
  for (const cover of covers) firstUse(cover.imageUrl);
  const blocks: PortableTextBlock[] = [];
  const cards = new Map<SpotCardBlock, MustEatCardBlock[]>();
  // Im Porträt stehen die großen Karten verteilt im Text. Am Spot zählen
  // alle im Artikel sichtbaren Verweise auf dieses Restaurant jeweils einmal.
  const cardIds = new Map<string, Set<string>>();
  for (const block of articleReadingOrder(editorial)) {
    if (block._type === 'mustEatCard' && typeof block.restaurantSlug === 'string' && typeof block.mustEatId === 'string') {
      const ids = cardIds.get(block.restaurantSlug) ?? new Set<string>();
      ids.add(block.mustEatId);
      cardIds.set(block.restaurantSlug, ids);
    }
    const previous = blocks.at(-1);
    if (block._type === 'mustEatCard' && previous?._type === 'spotCard'
      && previous.restaurantName && previous.restaurantSlug && previous.restaurantSlug === block.restaurantSlug
      && (block.mustEatId || block.restaurantName)) {
      const spot = previous as SpotCardBlock;
      const group = cards.get(spot) ?? [];
      group.push(block as MustEatCardBlock);
      cards.set(spot, group);
    } else if (block._type === 'spotCard' && !firstUse(block.restaurantPhoto)) {
      blocks.push({ ...block, restaurantPhoto: undefined });
    } else {
      blocks.push(block);
    }
  }
  return { blocks, cards, cardIds, portrait, portraitDetail, heroDetail: heroDetail as ArticleImageBlock | undefined };
}

// Article detail, the inside of the issue: a tap on a cover opens the magazine
// and lands here (MagazineLink), so the cover does not appear again. Inline
// must-eat and spot cards come from mustEatCard / spotCard reference blocks in
// the body.
export default function NewsArticleShell({
  article,
  relatedArticles = [],
  locale = 'de',
  isActive = false,
}: Props) {
  if (!article) return null;

  const de = locale === 'de';
  const title = (de ? article.titleDe : article.title) || article.title || article.titleDe || '';
  // Der Aufmacher steht wie die Fotos im Text: in seinem eigenen Format,
  // Hochformate höchstens 4:5.
  const heroSize = sanityImageSize(article.imageUrl);
  const heroRatio = heroSize ? Math.max(0.8, Math.round((heroSize.width / heroSize.height) * 1000) / 1000) : 1.5;
  const excerpt = (de ? article.excerptDe : article.excerpt) || article.excerpt || article.excerptDe || '';
  const content = articleContent(article, locale);
  const dateFormatted = formatDate(article.date, locale);
  // Die Spots eines Guides für die Zeile unter dem Kopf: nur Überschriften, die
  // einen Spot eröffnen, direkt darunter steht seine Spot-Karte. Erzählende
  // Texte gliedern nach Themen („Als Berlin chinesisch essen lernte“), deren
  // Überschriften sind keine Spots; ebenso wenig das Fazit oder ein Essay mit
  // Zwischenüberschriften.
  const chapters = extractHeadings(
    content.filter(
      (block, i) =>
        'style' in block && block.style === 'h2' && content[i + 1]?._type === 'spotCard'
    )
  );
  const hubLink = articleHubLink(article.slug);
  // Nur Kategorie-Hubs haben ein Booster-Pack; Bezirke nicht.
  const hubPack = hubLink?.href.startsWith('/kategorie/')
    ? categoryArt(hubLink.href.replace('/kategorie/', ''))
    : null;
  const showLede = Boolean(excerpt) && !ledeDuplicatesOpening(excerpt, content);
  const shareLabel = de ? 'Teilen' : 'Share';
  const copiedLabel = de ? 'Kopiert' : 'Copied';
  const coverLocale = de ? 'de' : 'en';
  // `relatedArticles` is every article, newest first — the issue counts from
  // the oldest, as on the home page (getHomeData). The preview of an
  // unpublished draft is not in the list and carries no number.
  const issueOf = (slug: string) => {
    const at = relatedArticles.findIndex((a) => a.slug === slug);
    return at < 0 ? null : relatedArticles.length - at;
  };

  const inlineIssues = new Set(content.filter(block => block._type === 'articleCard').map(block => block.articleSlug));
  const covers = relatedArticles.filter(issue => issue.slug !== article.slug && inlineIssues.has(issue.slug));
  const { blocks, cards, cardIds, portrait, portraitDetail, heroDetail } = articleLayout(content, covers, article.imageUrl);
  const heroCredit = shownPhotoCredit(article.credit || heroDetail?.credit);
  const heroCreditUrl = article.credit ? article.creditUrl : heroDetail?.creditUrl;
  const districts = new Set(content.filter(block => block._type === 'spotCard').map(block => block.district).filter(Boolean));
  const mapDistrict = districts.size === 1 ? geography.regions.find(region => districts.has(region.name))?.slug : undefined;

  const renderMustEatCard = (block: MustEatCardBlock, paired = false, number?: number) => {
    if (!block.mustEatId && !block.restaurantName) return null;
    const restName = block.restaurantName ? normalizeName(block.restaurantName) : '';
    const href = block.mustEatId
      ? `/map?me=${encodeURIComponent(block.mustEatId)}`
      : block.restaurantSlug
        ? `/map?r=${block.restaurantSlug}`
        : '/must-eats';
    return (
      <Link
        key={block._key ?? block.mustEatId}
        href={href}
        rel={href === '/must-eats' ? undefined : 'nofollow'}
        className={styles.mustEat}
        aria-label={
          de
            ? `Must Eat${number ? ` ${number}` : ''}${restName ? ` bei ${restName}` : ''} ansehen`
            : `See the Must Eat${number ? ` ${number}` : ''}${restName ? ` at ${restName}` : ''}`
        }
      >
        <ArticleMustEatArtwork id={block.mustEatId} />
        {!number && <em className="et-label-must-eat">Must Eat.</em>}
        {!paired && restName && <span className={styles.mustEatName}>{restName}</span>}
      </Link>
    );
  };

  const renderSpotCard = (block: SpotCardBlock) => {
    if (!block.restaurantName || !block.restaurantSlug) return null;
    const group = cards.get(block);
    const detail = block === portrait ? portraitDetail : undefined;
    return (
      <div className={styles.spotNote} data-article-spot={block.restaurantSlug}>
        {group && (
          <div className={styles.spotCards}>
            {group.map((card, index) => renderMustEatCard(card, true, group.length > 1 ? index + 1 : undefined))}
            {group.length > 1 && <span className={styles.groupLabel}><em className="et-label-must-eat">Must Eats.</em></span>}
          </div>
        )}
        <figure>
          <RestaurantSpotCard
            spot={{
              slug: block.restaurantSlug,
              name: block.restaurantName,
              district: block.district,
              cuisineType: block.cuisineType,
              priceRange: block.priceRange,
              photo: block.restaurantPhoto,
              mustEatCount: cardIds.get(block.restaurantSlug)?.size ?? 0,
            }}
            locale={coverLocale}
            photoAlt={detail?.alt}
          />
          {detail && renderCaption({ credit: detail.credit, creditUrl: detail.creditUrl })}
        </figure>
      </div>
    );
  };

  // Bildunterschrift und Foto-Nachweis teilen sich die figcaption; der
  // Nachweis steht als eigene Zeile darunter.
  const renderCaption = (block: Pick<ArticleImageBlock, 'caption' | 'credit' | 'creditUrl'>) => {
    const credit = shownPhotoCredit(block.credit);
    if (!block.caption && !credit) return null;
    return (
      <figcaption>
        {block.caption}
        {credit && (
          <PhotoCredit text={credit} href={safeHttpUrl(block.creditUrl)} className={styles.imageCredit} />
        )}
      </figcaption>
    );
  };

  // Inline editorial photo. The projection only resolves URL + dimensions for
  // blocks that actually carry an asset, so a half-filled Studio block drops
  // out here instead of rendering an empty frame.
  const renderImage = (block: ArticleImageBlock) => {
    if (!block.imageUrl) return null;
    const dimensions = sanityImageSize(block.imageUrl);
    const width = dimensions?.width || block.imageWidth || 1440;
    const height = dimensions?.height || block.imageHeight || 1080;
    return (
      <figure className={styles.inlineImage} data-gif={isGif(block.imageUrl) ? '' : undefined}>
        <Image
          src={block.imageUrl}
          alt={block.alt || ''}
          width={width}
          height={height}
          sizes="(max-width: 767.98px) 100vw, 768px"
        />
        {renderCaption(block)}
      </figure>
    );
  };

  const renderImageGroup = (blocks: ArticleImageBlock[]) => {
    const images = blocks.filter((block) => block.imageUrl);
    if (images.length < 2) return images[0] ? renderImage(images[0]) : null;
    const rows: React.ReactNode[] = [];
    // Four images form two pairs; larger runs form rows of two or three.
    for (let index = 0; index < images.length;) {
      const remaining = images.length - index;
      const count = remaining === 4 ? 2 : Math.min(3, remaining);
      const row = images.slice(index, index + count);
      rows.push(
        <div className={styles.imageRow} data-article-image-row="" key={row[0]._key ?? index}>
          {row.map((block, imageIndex) => {
            const dimensions = sanityImageSize(block.imageUrl);
            const width = dimensions?.width || block.imageWidth || 1440;
            const height = dimensions?.height || block.imageHeight || 1080;
            return (
            <figure key={block._key ?? imageIndex} data-gif={isGif(block.imageUrl) ? '' : undefined}
              style={{ '--img-ratio': width / height } as React.CSSProperties}>
              <Image src={block.imageUrl!} alt={block.alt || ''}
                width={width} height={height}
                sizes="(max-width: 767.98px) 100vw, (max-width: 1023.98px) 50vw, 70vw" />
              {renderCaption(block)}
            </figure>
          ); })}
        </div>
      );
      index += count;
    }
    return <div className={styles.imageSpread}>{rows}</div>;
  };

  // Verweis auf einen anderen Artikel: das Heft wie unter „Weitere Ausgaben“,
  // daneben Rubrik · Datum und Titel wie „Im Magazin“ auf der Spot-Seite.
  // Titel, Bild und Cover kommen aus `relatedArticles` – so stimmt der Titel
  // auch dann, wenn der andere Artikel umbenannt wird. Ein Verweis auf einen
  // unveröffentlichten oder gelöschten Artikel fällt weg.
  const renderArticleCard = (block: ArticleCardBlock) => {
    if (!block.articleSlug || block.articleSlug === article.slug) return null;
    const target = relatedArticles.find((a) => a.slug === block.articleSlug);
    if (!target) return null;
    const { title: targetTitle, kicker, date } = articleCardText(target, coverLocale);
    return (
      <MagazineLink
        href={`/news/${target.slug}`}
        className={styles.inlineIssue}
        scrollPeek={target === covers[0]}
        data-motion="issue"
      >
        <span className={styles.inlineIssueCover} data-motion-part="cover">
          <MagazineCover
            title={targetTitle}
            image={target.imageUrl}
            issue={issueOf(target.slug)}
            date={target.date}
            locale={coverLocale}
            cover={target.cover}
            sizes="(max-width: 767.98px) 130px, 180px"
            widths={[320, 480]}
          />
        </span>
        <span className={styles.inlineIssueText}>
          <span className={styles.inlineIssueMeta}>
            {[kicker, date].filter(Boolean).join(' · ')}
          </span>
          <span className={styles.inlineIssueTitle}>{targetTitle}</span>
        </span>
      </MagazineLink>
    );
  };

  const recommendations = relatedArticles.filter((a) => a.slug !== article.slug && !inlineIssues.has(a.slug)).slice(0, 3);
  // Darunter liegen Hefte, also „Weitere Ausgaben".
  const moreLabel = de ? 'Weitere Ausgaben' : 'More issues';
  // Nicht „Kapitel": Die Zeile zählt die Spots auf.
  const chaptersLabel = de ? 'Die Spots' : 'The spots';

  // Das Datum; Hell/Dunkel stellt man im Menü um.
  const byline = (
    <div className={styles.byline}>
      {dateFormatted && (
        <time className={styles.bylineMeta} dateTime={article.date}>{dateFormatted}</time>
      )}
    </div>
  );

  return (
    <div
      className={`app-page news-article-page${isActive ? ' active' : ''} ${styles.page}`}
      data-page="news-article"
      data-article-slug={article.slug}
      id="newsModal"
    >
      {/* Der Lesefortschritt: ein gelber Strich unter der Kopfleiste, der mit
          dem Scrollen wächst — reines CSS, nur ab Tablet. */}
      <ArticleMotion slug={article.slug} />
      <main className={styles.article}>
        <article>
          {/* Der Kopf wie bei Kaleidoscope (manifesto.kaleidoscope.media):
              mittig Rubrik, die Schlagzeile groß, klein die Credits; darunter
              das Foto randlos mit schmalem Rahmen, dann der Vorspann als
              Auftakt. */}
          <header className={styles.header} data-insight-header="">
            {/* Keine Brotkrume: der Artikeltitel brach als dritte Krume um, und
                „/" und „/news" stehen im Burger. Das BreadcrumbList-JSON-LD in
                `news/[slug]/page.tsx` bleibt. */}
            <div className={styles.introCopy}>
              <h1
                className={styles.heroTitle}
                style={{ '--title-longest': longestTitleWord(title) } as React.CSSProperties}
              >
                {title}
              </h1>
              {byline}
            </div>
            {article.imageUrl && (
              <div
                className={styles.heroMedia}
                style={{ '--hero-ratio': heroRatio } as React.CSSProperties}
              >
                <Image
                  src={article.imageUrl}
                  alt={article.alt || heroDetail?.alt || title}
                  fill
                  priority
                  sizes="(max-width: 700px) 100vw, 768px"
                  className={styles.hero}
                />
              </div>
            )}
            {article.imageUrl && (heroCredit || heroDetail?.caption) && (
              <p className={styles.heroCredit}>
                {heroDetail?.caption}
                {heroCredit && <PhotoCredit text={heroCredit} href={safeHttpUrl(heroCreditUrl)} className={styles.imageCredit} />}
              </p>
            )}
            {showLede && <p className={styles.lede}>{excerpt}</p>}
            {/* Die Spots als eine Zeile unter dem Kopf, wie die Namenslisten
                bei Kaleidoscope, mittig wie alles andere und auch am Telefon.
                Nur der Name, nicht die ganze Überschrift; ein Tipp springt zum
                Spot. */}
            {chapters.length > 1 && (
              <nav className={styles.chapters} aria-label={chaptersLabel}>
                <span className={styles.chaptersLabel}>{chaptersLabel}</span>
                <ol className={styles.chapterList}>
                  {chapters.map((chapter) => (
                    <li key={chapter.id}>
                      <a href={`#${chapter.id}`} title={chapter.text}>
                        {chapterShortLabel(chapter.text)}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
          </header>

          <div className={styles.column}>
            <div
              className={styles.content}
              data-reading-content
              data-article-content=""
              data-insight-content=""
              data-lede={showLede ? '' : undefined}
            >
              <PortableTextRenderer
                blocks={blocks}
                renderMustEatCard={renderMustEatCard}
                renderSpotCard={renderSpotCard}
                renderImage={renderImage}
                renderImageGroup={renderImageGroup}
                renderArticleCard={renderArticleCard}
              />
            </div>

            <div className={styles.shareRow}>
              <NewsArticleShare
                title={title}
                excerpt={excerpt}
                label={shareLabel}
                copiedLabel={copiedLabel}
              />
            </div>

            {hubLink && !hubPack && (
              <Link href={hubLink.href} className={`et-paper-link ${styles.hubLink}`}>
                <span className={styles.hubLinkKicker}>
                  {de ? 'Der ganze Katalog' : 'The full catalogue'}
                </span>
                <span className={styles.hubLinkLabel}>
                  {articleHubLabel(hubLink, de ? 'de' : 'en')}
                </span>
                <span className={`et-btn ${styles.hubLinkCta}`} aria-hidden="true">
                  {de ? 'Ansehen' : 'View'}
                </span>
              </Link>
            )}
          </div>

          {hubLink && hubPack && (
            <Link href={hubLink.href} className={`et-paper-link ${styles.packFeature}`} data-motion="toss">
              <Image src={hubPack} alt="" width={550} height={813} sizes="(max-width: 488px) 50vw, 244px"
                className={styles.packArt} data-motion-part="pack" />
              <span className={styles.packTitle}>{articleHubLabel(hubLink, coverLocale)}</span>
            </Link>
          )}

          {recommendations.length > 0 && (
            <section className={`${sectionStyles.band} ${sectionStyles.magazine}`}>
              <h2 className={sectionStyles.heading}>{moreLabel}</h2>
              <ul className={styles.relatedGrid} role="list">
                {recommendations.map((rec, index) => {
                  const recTitle = (de ? rec.titleDe : rec.title) || rec.title || '';
                  return (
                    <li key={rec.slug}>
                      <MagazineLink href={`/news/${rec.slug}`} className={styles.relatedCard} scrollPeek={index === 0}>
                        <MagazineCover
                          title={recTitle}
                          image={rec.imageUrl}
                          issue={issueOf(rec.slug)}
                          date={rec.date}
                          locale={coverLocale}
                          cover={rec.cover}
                          sizes="(max-width: 767.98px) min(68vw, 240px), 280px"
                          widths={[320, 480, 800]}
                        />
                      </MagazineLink>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <section className={`${sectionStyles.band} ${sectionStyles.districtMap}`} data-article-map="">
            <h2 className={sectionStyles.heading}>{de ? 'Berlin auf der Map' : 'Berlin on the map'}</h2>
            <BerlinMapLink
              href="/map"
              activeSlug={mapDistrict}
              label={de ? 'Map öffnen' : 'Open map'}
            />
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
