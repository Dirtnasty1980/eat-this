'use client';

import { useState, type CSSProperties, type MouseEvent } from 'react';
import type { InitialMapData } from '@/lib/map/server-initial-map-data';
import { useVisibleMustEats } from '@/lib/must-eat/useVisibleMustEats';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';
import type { MustEatPreview } from '@/lib/sanity.server';
import { useRouter } from '@/i18n/navigation';
import MapIntentLink from './MapIntentLink';
import InViewArtwork from './InViewArtwork';
import { MustEatCardZoomProvider, MustEatZoomCard } from './MustEatCardZoom';
import styles from './MustEatTeaserSection.module.css';

interface Props {
  mustEats: MustEatPreview[];
  initialData: InitialMapData;
  name: string;
  locale: 'de' | 'en';
  mapHref: string;
}

function CardBack() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/pics/card-back-360.webp?v=20261104" alt="" width={360} height={495} loading="lazy" decoding="async" />;
}

export default function MustEatTeaserSection({ mustEats, initialData, name, locale, mapHref }: Props) {
  const [shakingId, setShakingId] = useState<string | null>(null);
  const router = useRouter();
  const visible = useVisibleMustEats(initialData);
  const revealed = new Set(visible.revealedMustEatIds);
  const open = new Map(visible.mustEats
    .filter(card => revealed.has(card._id) && card.image)
    .map(card => [card._id, card]));
  const featured = mustEats.map(card => open.get(card._id)).find(Boolean);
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

  if (!featured?.image) {
    return (
      <section id="must-eat" className={styles.stage} aria-labelledby="spot-must-eats">
        <h2 id="spot-must-eats" className={styles.heading}>Must Eats</h2>
        <p className={styles.sentence}>{sentence}</p>
        <ul className={styles.grid}>
          {mustEats.map(({ _id }) => (
            <li key={_id}>
              <InViewArtwork once className={styles.art}>
                <MapIntentLink
                  href={`/map?me=${encodeURIComponent(_id)}`}
                  className={shakingId === _id ? styles.shake : undefined}
                  onClick={event => handleClick(event, _id)}
                  data-card-state="covered"
                  aria-label={de ? 'Karte auf der Map aufdecken' : 'Reveal this card on the map'}
                >
                  <CardBack />
                </MapIntentLink>
              </InViewArtwork>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const dish = featured.dish?.trim() || 'Must Eat';
  const lastWord = dish.lastIndexOf(' ');
  const longestWord = Math.max(...dish.split(/\s+/).map(word => word.length), 1);
  const description = (de ? featured.description : featured.descriptionEn || featured.description)?.trim();
  const more = count - 1;
  const otherCards = mustEats.filter(card => card._id !== featured._id);
  return (
    <section id="must-eat" className={styles.stage} aria-labelledby="spot-must-eats">
      <div className={styles.feature}>
        <div className={styles.copy}>
          {featured.dish && <strong className="et-label et-label-must-eat">Must Eat.</strong>}
          <h2 id="spot-must-eats" className={styles.dish}
            style={{ '--dish-fit': `${180 / longestWord}cqi` } as CSSProperties}>
            {lastWord > 0 && <>{dish.slice(0, lastWord)}<br /></>}
            <span>{dish.slice(lastWord + 1)}</span>
          </h2>
          {description && <p>{/[.!?…]$/.test(description) ? description : description + '.'}</p>}
        </div>
        <InViewArtwork once className={styles.art}>
          <MustEatCardZoomProvider>
            <MustEatZoomCard
              card={featured}
              imageUrl={featured.image}
              imageAlt={`${dish} · ${name}`}
              aria-label={de ? `${dish} vergrößern` : `Enlarge ${dish}`}
              data-card-state="open"
            >
              {/* Die Bildroute prüft die Freigabe mit den Cookies dieses Browsers. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mustEatCardSrc(featured.image, 440)} srcSet={mustEatCardSrcSet(featured.image)}
                sizes="(max-width: 767px) 69vw, (max-width: 960px) 40vw, 342px" width={760} height={1044}
                alt="" loading="lazy" decoding="async" />
            </MustEatZoomCard>
          </MustEatCardZoomProvider>
        </InViewArtwork>
        {more > 0 && (
          <MapIntentLink href={mapHref} rel="nofollow" className={styles.more}>
            <span aria-hidden="true">
              {otherCards.slice(0, 2).map(card => {
                const image = open.get(card._id)?.image;
                return image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={card._id} src={mustEatCardSrc(image, 180)} alt="" loading="lazy" />
                ) : <CardBack key={card._id} />;
              })}
            </span>
            {de
              ? `${more} weitere ${more === 1 ? 'Karte' : 'Karten'} auf der Map`
              : `${more} more ${more === 1 ? 'card' : 'cards'} on the map`}
          </MapIntentLink>
        )}
      </div>
    </section>
  );
}
