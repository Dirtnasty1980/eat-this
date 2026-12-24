'use client';

import { useState, type CSSProperties, type MouseEvent } from 'react';
import type { InitialMapData } from '@/lib/map/server-initial-map-data';
import { useVisibleMustEats } from '@/lib/must-eat/useVisibleMustEats';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';
import type { MapMustEat } from '@/lib/types';
import type { MustEatPreview } from '@/lib/sanity.server';
import { useRouter } from '@/i18n/navigation';
import MapIntentLink from './MapIntentLink';
import InViewArtwork from './InViewArtwork';
import { MustEatCardZoomProvider, MustEatZoomCard } from './MustEatCardZoom';
import styles from './MustEatTeaserSection.module.css';

type OpenCard = MapMustEat & { image: string };

interface Props {
  mustEats: MustEatPreview[];
  initialData: InitialMapData;
  mapHref: string;
  name: string;
  locale: 'de' | 'en';
}

function CardBack() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/pics/card-back-360.webp?v=20261104" alt="" width={360} height={495} loading="lazy" decoding="async" />;
}

export default function MustEatTeaserSection({ mustEats, initialData, mapHref, name, locale }: Props) {
  const [shakingId, setShakingId] = useState<string | null>(null);
  const router = useRouter();
  const visible = useVisibleMustEats(initialData);
  const revealed = new Set(visible.revealedMustEatIds);
  const byId = new Map(visible.mustEats
    .filter((card): card is OpenCard => revealed.has(card._id) && !!card.image)
    .map(card => [card._id, card]));
  const open = mustEats.map(card => byId.get(card._id)).filter(card => card !== undefined);
  const covered = mustEats.filter(card => !byId.has(card._id));
  const mixedPair = open.length === 1 && covered.length === 1;
  const listLayout = open.length > 1 || mixedPair;
  const count = mustEats.length;
  if (!count) return null;
  const de = locale === 'de';

  // Verdeckte Karten öffnen ihr eigenes Map-Detail. Modifizierte Klicks
  // bleiben native Links für neue Tabs oder Fenster.
  const handleClick = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    event.preventDefault();
    setShakingId(id);
    window.setTimeout(() => router.push(`/map?me=${encodeURIComponent(id)}`), 280);
  };

  const words = de
    ? ['Ein', 'Zwei', 'Drei', 'Vier', 'Fünf', 'Sechs']
    : ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  const countWord = words[count - 1] ?? String(count);
  const sentence = de
    ? count === 1
      ? `Ein Gericht von ${name} hat es auf unsere Karten geschafft.`
      : `${countWord} Gerichte von ${name} haben es auf unsere Karten geschafft.`
    : count === 1
      ? `One dish from ${name} made it onto our cards.`
      : `${countWord} dishes from ${name} made it onto our cards.`;

  const renderArt = (card: OpenCard) => {
    const title = card.dish?.trim() || 'Must Eat';
    return (
      <InViewArtwork once className={styles.art}>
        <MustEatZoomCard
          card={card}
          imageUrl={card.image}
          imageAlt={`${title} · ${name}`}
          aria-label={de ? `${title} vergrößern` : `Enlarge ${title}`}
          data-card-state="open"
        >
          {/* Die Bildroute prüft die Freigabe mit den Cookies dieses Browsers. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mustEatCardSrc(card.image, 440)} srcSet={mustEatCardSrcSet(card.image)}
            sizes={mixedPair
              ? '(max-width: 767px) min(37vw, 220px), min(30vw, 268px)'
              : listLayout
                ? '(max-width: 600px) 38vw, (max-width: 767px) 220px, (max-width: 1080px) 25vw, 268px'
                : '(max-width: 767px) 69vw, (max-width: 960px) 40vw, 342px'}
            width={760} height={1044} alt="" loading="lazy" decoding="async" />
        </MustEatZoomCard>
      </InViewArtwork>
    );
  };

  const renderCopy = (card: OpenCard) => {
    const dish = card.dish?.trim() || 'Must Eat';
    const parts = dish.split(/\s+/);
    const split = listLayout && parts.length > 1 ? Math.ceil(parts.length / 2) : parts.length - 1;
    const longestWord = Math.max(...parts.map(word => word.length), 1);
    const description = (de ? card.description : card.descriptionEn || card.description)?.trim();
    const Heading = listLayout ? 'h3' : 'h2';
    return (
      <div className={styles.copy}>
        {!listLayout && card.dish && <strong className="et-label et-label-must-eat">Must Eat.</strong>}
        <Heading id={listLayout ? undefined : 'spot-must-eats'} className={styles.dish}
          style={{ '--dish-fit': `${180 / longestWord}cqi` } as CSSProperties}>
          {split > 0 && <>{parts.slice(0, split).join(' ')}<br /></>}
          <span>{parts.slice(split).join(' ')}</span>
        </Heading>
        {description && <p>{/[.!?…]$/.test(description) ? description : description + '.'}</p>}
      </div>
    );
  };

  const hint = (
    <span className={styles.hint}>
      {de ? <>Auf der Map <span>aufdecken</span></> : <>Reveal on the <span>map</span></>}
    </span>
  );
  const backs = covered.map(({ _id }, index) => (
    <li key={_id}>
      <MapIntentLink
        href={`/map?me=${encodeURIComponent(_id)}`}
        rel="nofollow"
        className={styles.backLink}
        onClick={event => handleClick(event, _id)}
        data-card-state="covered"
        aria-label={de
          ? `Karte ${open.length + index + 1} von ${count} auf der Map aufdecken`
          : `Reveal card ${open.length + index + 1} of ${count} on the map`}
      >
        <InViewArtwork once className={styles.art}>
          <span className={shakingId === _id ? styles.shake : undefined}><CardBack /></span>
        </InViewArtwork>
        {covered.length === 1 && hint}
      </MapIntentLink>
    </li>
  ));
  const sharedHint = covered.length > 1 && (
    <MapIntentLink href={mapHref} rel="nofollow" className={styles.sharedHint}>{hint}</MapIntentLink>
  );
  const backGrid = !listLayout && backs.length > 0 && (
    <div className={styles.backs}>
      <ul className={styles.grid}>{backs}</ul>
      {sharedHint}
    </div>
  );

  const [first] = open;
  return (
    <section id="must-eat" className={styles.stage} aria-labelledby="spot-must-eats">
      {(!first || listLayout) && (
        <h2 id="spot-must-eats" className={`et-label et-label-must-eat ${styles.heading}`}>Must Eats.</h2>
      )}
      {!first ? (
        <>
          <p className={styles.sentence}>{sentence}</p>
          {backGrid}
        </>
      ) : (
        <MustEatCardZoomProvider>
          {listLayout ? (
            <>
              <ul className={styles.dishes} data-mixed-pair={mixedPair || undefined}>
                {open.map(card => (
                  <li key={card._id}>
                    {renderArt(card)}
                    {renderCopy(card)}
                  </li>
                ))}
                {backs}
              </ul>
              {sharedHint}
            </>
          ) : (
            <div className={styles.feature}>
              {renderCopy(first)}
              {renderArt(first)}
              {backGrid}
            </div>
          )}
        </MustEatCardZoomProvider>
      )}
    </section>
  );
}
