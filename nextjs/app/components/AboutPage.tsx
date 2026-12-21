import { getPublicCards } from '@/lib/map/server-initial-map-data';
import { HOME_CARD_ART } from './homeCardArt';
import { MustEatCardZoomProvider, MustEatZoomCard } from './MustEatCardZoom';
import SiteImage from './SiteImage';
import FounderPortrait from './FounderPortrait';
import MapDemo from './MapDemo';
import { PortableTextRenderer } from '@/lib/PortableTextRenderer';
import type { PortableTextBlock, StaticPageDoc } from '@/lib/types';
import HubFragRemy from './HubFragRemy';
import SiteFooter from './SiteFooter';
import styles from './AboutPage.module.css';

type Locale = 'de' | 'en';

type Block = PortableTextBlock & {
  style?: string;
  listItem?: string;
  children?: { text?: string }[];
};

function blockText(block: Block): string {
  return (block.children ?? []).map((c) => c.text ?? '').join('');
}

function isHeading(block: PortableTextBlock): boolean {
  const b = block as Block;
  return b._type === 'block' && !b.listItem && (b.style === 'h2' || b.style === 'h3');
}

function isPlainParagraph(block: PortableTextBlock | undefined): boolean {
  if (!block) return false;
  const b = block as Block;
  return b._type === 'block' && !b.listItem && (b.style ?? 'normal') === 'normal';
}

/** Everything before the first heading is the intro; each heading opens a
 *  section that runs until the next one. */
function splitSections(blocks: PortableTextBlock[]) {
  const intro: PortableTextBlock[] = [];
  const sections: { title: string; blocks: PortableTextBlock[] }[] = [];
  for (const block of blocks) {
    if (isHeading(block)) {
      sections.push({ title: blockText(block as Block), blocks: [] });
      continue;
    }
    if (sections.length) sections[sections.length - 1].blocks.push(block);
    else intro.push(block);
  }
  return { intro, sections };
}

/** Keep the contact copy in Sanity, but give its address a dedicated link.
 * Slicing spans preserves the surrounding copy's marks and annotations. */
function CodaContent({ blocks }: { blocks: PortableTextBlock[] }) {
  const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const index = blocks.findIndex(
    (block) => isPlainParagraph(block) && emailPattern.test(blockText(block as Block))
  );
  if (index < 0) {
    return (
      <div className={styles.body}>
        <PortableTextRenderer blocks={blocks} />
      </div>
    );
  }

  const block = blocks[index] as Block;
  const text = blockText(block);
  const match = text.match(emailPattern)!;
  const start = match.index!;
  const end = start + match[0].length;
  // A sentence-ending dot belongs to the inline address, not the next paragraph.
  const afterStart = end + (text.slice(end).match(/^\.\s*/)?.[0].length ?? 0);
  const slice = (from: number, to: number, suffix: string): PortableTextBlock[] => {
    let offset = 0;
    const children = (block.children ?? []).flatMap((span) => {
      const value = span.text ?? '';
      const part = value.slice(Math.max(0, from - offset), Math.max(0, to - offset));
      offset += value.length;
      return part ? [{ ...span, text: part }] : [];
    });
    return children.some((span) => span.text.trim())
      ? [{ ...block, _key: `${block._key ?? index}-${suffix}`, children }]
      : [];
  };
  const before = [...blocks.slice(0, index), ...slice(0, start, 'before-email')];
  const after = [...slice(afterStart, text.length, 'after-email'), ...blocks.slice(index + 1)];

  return (
    <>
      {before.length > 0 && (
        <div className={styles.body}>
          <PortableTextRenderer blocks={before} />
        </div>
      )}
      <a className={`et-btn et-btn-lg ${styles.email}`} href={`mailto:${match[0]}`}>
        {match[0]}
      </a>
      {after.length > 0 && (
        <div className={styles.body}>
          <PortableTextRenderer blocks={after} />
        </div>
      )}
    </>
  );
}

async function AboutCards({ locale }: { locale: Locale }) {
  const { mustEats, revealedMustEatIds } = await getPublicCards();
  // Pair the four contrasting card colors, then fill vacancies from other open cards.
  const preferred = new Set(['mustead-main-14', 'mustead-main-13', 'mustead-main-10', 'mustead-main-9']);
  const cards = mustEats
    .filter(
      (card) => revealedMustEatIds.includes(card._id) && card.image && card.dish && HOME_CARD_ART[card._id]
    )
    .sort((a, b) => Number(preferred.has(b._id)) - Number(preferred.has(a._id)))
    .slice(0, 4);
  if (!cards.length) return null;

  return (
    <div className={styles.collection} role="group" aria-label="Must Eats">
      <MustEatCardZoomProvider>
        {cards.map((card) => {
          const image = HOME_CARD_ART[card._id];
          const caption = card.dish + ' · ' + card.restaurant.name;
          return (
            <MustEatZoomCard
              key={card._id}
              className={styles.card}
              card={card}
              imageUrl={image}
              imageAlt={caption}
              aria-label={locale === 'de' ? caption + ' vergrößern' : 'Enlarge ' + caption}
            >
              <SiteImage
                src={image}
                alt=""
                width={720}
                height={989}
                sizes="(max-width: 699px) 42vw, (max-width: 1210px) 19vw, 230px"
              />
            </MustEatZoomCard>
          );
        })}
      </MustEatCardZoomProvider>
    </div>
  );
}

export default function AboutPage({ doc, locale }: { doc: StaticPageDoc; locale: Locale }) {
  const de = locale === 'de';
  const { intro, sections } = splitSections(doc.body ?? []);
  // Sanity keeps the intro, two origin chapters, Must Eats and contact in reading order.
  const [lead, quote, ...bridge] = intro;
  const [origin, selection, mustEats, ...closing] = sections;

  return (
    <main className={styles.page} data-page="about" id="staticPageAbout">
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <h1 className={styles.title} id="staticPageAbout-title">
            {de ? 'Über' : 'About'} <span>{de ? 'mich' : 'me'}</span>
          </h1>
          {lead && (
            <div className={styles.lede}>
              <PortableTextRenderer blocks={[lead]} />
            </div>
          )}
        </div>
        <FounderPortrait locale={locale} />
      </header>

      {quote && (
        <blockquote className={styles.quote}>
          <PortableTextRenderer blocks={[quote]} />
        </blockquote>
      )}
      <div className={styles.story}>
        {bridge.length > 0 && (
          <div className={styles.bridge}>
            <PortableTextRenderer blocks={bridge} />
          </div>
        )}
        {origin && (
          <section className={styles.chapter}>
            <h2 className={styles.heading}>{origin.title}</h2>
            <div className={styles.body}>
              <PortableTextRenderer blocks={origin.blocks} />
            </div>
          </section>
        )}
        {selection && (
          <section className={styles.map}>
            <div>
              <h2 className={styles.heading}>{selection.title}</h2>
              <div className={styles.body}>
                <PortableTextRenderer blocks={selection.blocks} />
              </div>
            </div>
            <div className={styles.demo}>
              <MapDemo locale={locale} />
            </div>
          </section>
        )}
      </div>

      {mustEats && (
        <>
          <section className={styles.feature}>
            <h2 className={styles.heading}>{mustEats.title}</h2>
            <AboutCards locale={locale} />
            <div className={styles.body}>
              <PortableTextRenderer blocks={mustEats.blocks} />
            </div>
          </section>
          <HubFragRemy compact />
        </>
      )}

      {closing.length > 0 && (
        <div className={styles.closing}>
          {closing.map((section) => (
            <section key={section.title}>
              <h2 className={styles.heading}>{section.title}</h2>
              <CodaContent blocks={section.blocks} />
            </section>
          ))}
        </div>
      )}
      <SiteFooter />
    </main>
  );
}
