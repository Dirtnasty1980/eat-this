import Image from '@/app/components/SiteImage';
import { categoryArt } from '@/lib/categoryArt';
import PackCheckout from './PackCheckout';
import { CATALOG } from '@/lib/stripe-catalog';
import styles from './AllBerlinBoard.module.css';

/* Shared offer: a visual hero on /packs and a compact upgrade on detail pages.
   Details and checkout stay on the page. */

// Shared color order for the wide fan and its two-row mobile version.
const FAN: string[] = [
  'breakfast',
  'fine-dining',
  'pizza',
  'coffee',
  'drinks',
  'lunch',
  'dinner',
  'sweets',
  'fast-food',
];

interface Props {
  locale: 'de' | 'en';
  /** Layout for the overview or the inset offer on pack details. */
  variant: 'hero' | 'upsell';
  headingLevel: 'h1' | 'h2';
  /** Erste Ansicht der Seite: alle neun Packs laden ohne Lazy-Loading. */
  priority?: boolean;
}

const kickerUpsell = {
  de: 'Lieber alles auf einmal',
  en: 'Want it all?',
} as const;

export default function AllBerlinBoard({
  locale,
  variant,
  headingLevel,
  priority = false,
}: Props) {
  const Heading = headingLevel;
  const hero = variant === 'hero';
  const pack = CATALOG['all-berlin'];
  const benefits = locale === 'de' ? [
    ['Alle Packs', 'Alle Kategorie-Packs für Berlin – von Frühstück bis Fine Dining.'],
    ['Sofort offen', 'Alle Must Eats sind direkt auf deiner Map aufgedeckt.'],
    ['Wächst mit', 'Neue Packs und Must Eats kommen ohne weiteren Kauf dazu.'],
  ] : [
    ['Every pack', 'Every category pack for Berlin, from breakfast to fine dining.'],
    ['Already revealed', 'Every Must Eat is revealed on your map right away.'],
    ['Keeps growing', 'New packs and Must Eats are added at no extra cost.'],
  ];

  return (
    <section
      className={hero ? styles.board : `${styles.board} ${styles.boardUpsell}`}
      aria-labelledby="all-berlin-board-title"
    >
      <div className={styles.copy}>
        {!hero && <p className={`et-label ${styles.kicker}`}>{kickerUpsell[locale]}</p>}
        <Heading id="all-berlin-board-title" className={styles.title}>
          All Berlin
        </Heading>

        <p className={styles.lead}>
          {locale === 'de'
            ? 'Was du wo bestellen solltest. In ganz Berlin.'
            : 'What to order and where. Across Berlin.'}
        </p>


      </div>

      <div className={styles.stage} aria-hidden="true">
        <div className={styles.fan}>
          {FAN.map((slug) => {
            const art = categoryArt(slug);
            return art ? (
              <Image
                key={slug}
                src={art}
                alt=""
                width={420}
                height={656}
                sizes="(max-width: 479px) 34vw, (max-width: 767.98px) 150px, 220px"
                priority={priority}
                className={styles.fanPack}
              />
            ) : null;
          })}
        </div>
      </div>
      <div className={styles.benefits}>
        {benefits.map(([title, body]) => <div key={title}>
          <h3>{title}</h3><p>{body}</p>
        </div>)}
      </div>
      <div className={styles.actions}>
        <PackCheckout pack={pack} locale={locale} />
      </div>
    </section>
  );
}
