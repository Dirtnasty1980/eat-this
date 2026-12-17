'use client';

import { Fragment, useEffect, useMemo, useRef, type MouseEvent, type PointerEvent } from 'react';
import gsap from 'gsap';
import { useLoginModal } from '@/lib/auth';
import { armMustEatsDeal } from '@/lib/home/mustEatsDeal';
import { guardSwipeClick } from '@/lib/home/guardSwipeClick';
import { Link } from '@/i18n/navigation';
import MapIntentLink from './MapIntentLink';
import PreviewImage from './PreviewImage';
import { GUEST_SHAKE_MS, prefersReducedMotion } from '@/lib/guestCardShake';
import { useTranslation } from '@/lib/i18n';
import { normalizeName } from '@/lib/normalizeName';
import { spotNameWithoutDistrict } from '@/lib/home/spotNameWithoutDistrict';
import { mustEatCardSrc } from '@/lib/must-eat/cardImage';
import { optimizedImageSrc, optimizedImageSrcSet } from '@/lib/optimizedImage';
import { useHomeMapData } from './HomeMapDataContext';
import { HOME_CARD_ART } from './homeCardArt';
import styles from './HubMustEatsTeaser.module.css';

const TEASER_COUNT = 5;
const CARD_WIDTHS = [180, 360, 440, 540, 720] as const;

function cardSrcSet(url: string): string {
  // Die eigenen Karten sind 720 px breit; kleinere Breiten liefert der Optimierer.
  if (url.startsWith('/pics/home/')) return `${optimizedImageSrcSet(url, [256, 288, 384, 432, 480, 640])}, ${url} 720w`;
  return CARD_WIDTHS.map((w) => `${mustEatCardSrc(url, w)} ${w}w`).join(', ');
}

const CARD_BACK = '/pics/card-back.webp?v=20261028';
const CARD_BACK_SRC = optimizedImageSrc(CARD_BACK, 480);
const CARD_BACK_SRCSET = optimizedImageSrcSet(CARD_BACK, [256, 288, 384, 432, 480, 640, 750]);
// The deck has two columns on phones, three on tablets and a capped grid on desktop.
const CARD_SIZES = [
  '(orientation: landscape) and (max-height: 500px) and (max-width: 1023.98px) 130px',
  '(max-width: 599.98px) calc((100vw - 64px) / 2)',
  '(max-width: 899px) min(220px, calc((91.1vw - 48px) / 3))',
  'min(275px, calc(19.81vw - 29.9px))',
].join(', ');

// Keep the hit area stationary while the foil and the card tilt together.
function followLight(event: PointerEvent<HTMLUListElement>) {
  if (event.pointerType !== 'mouse' || prefersReducedMotion()) return;
  const link = (event.target as Element).closest<HTMLElement>('[data-card-surface]');
  if (!link) return;
  const box = link.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  link.style.setProperty('--light-x', `${100 * x}%`);
  link.style.setProperty('--light-y', `${100 * y}%`);
  link.style.setProperty('--pitch', `${(0.5 - y) * 17}deg`);
  link.style.setProperty('--yaw', `${(x - 0.5) * 21}deg`);
}

export default function HubMustEatsTeaser() {
  const { visibleMapData, uid } = useHomeMapData();
  const { open: openLoginModal } = useLoginModal();
  const covered = visibleMapData.mustEats.find(
    (card) => !visibleMapData.revealedMustEatIds.includes(card._id)
  ) ?? visibleMapData.mustEats[TEASER_COUNT] ?? visibleMapData.mustEats.at(-1);
  const { lang, t } = useTranslation();
  const mustEatAria = lang === 'de' ? 'auf der Map anzeigen' : 'show on the map';
  const restaurantAria = lang === 'de' ? 'Restaurantseite öffnen' : 'open restaurant page';

  // Die gezeigten Karten folgen den bestätigten Freigaben des aktuellen Kontos.
  const cards = useMemo(() => {
    const publicIds = new Set(visibleMapData.revealedMustEatIds);
    return visibleMapData.mustEats
      .filter((card) => publicIds.has(card._id) && card.image)
      .slice(0, TEASER_COUNT);
  }, [visibleMapData]);

  const clickAnimation = useRef<gsap.core.Timeline | null>(null);
  useEffect(
    () => () => {
      clickAnimation.current?.kill();
    },
    []
  );

  const animateCoveredClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!covered || clickAnimation.current?.isActive()) return;
    const open = () => openLoginModal({ kind: 'card', mustEatId: covered._id });
    if (prefersReducedMotion()) {
      open();
      return;
    }
    const photo = event.currentTarget.querySelector('[data-stack-photo]');
    if (!photo) return;
    clickAnimation.current = gsap
      .timeline({
        onComplete: () => {
          gsap.set(photo, { clearProps: 'transform' });
          open();
        },
      })
      .to(photo, { xPercent: -5, rotation: -6, duration: GUEST_SHAKE_MS / 1000 / 8 })
      .to(photo, {
        xPercent: 5,
        rotation: 6,
        duration: GUEST_SHAKE_MS / 1000 / 8,
        repeat: 5,
        yoyo: true,
      })
      .to(photo, { xPercent: 0, rotation: 0, duration: GUEST_SHAKE_MS / 1000 / 8 });
  };

  const sectionRef = useRef<HTMLElement>(null);
  // Das Austeilen bewegt feste Plätze. Nachgeladene Kontodaten tauschen
  // deren Motive und Links aus, ohne die laufende Animation zu unterbrechen.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const media = gsap.matchMedia();
    media.add(
      {
        motion: '(prefers-reduced-motion: no-preference)',
        desk: '(min-width: 768px)',
        landscape: '(orientation: landscape) and (max-height: 500px)',
      },
      (context) => {
        if (context.conditions?.motion) return armMustEatsDeal(section);
      }
    );
    return () => media.revert();
  }, [cards.length]);

  const deckRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const deck = deckRef.current;
    if (!deck) return;
    return guardSwipeClick(deck);
  }, [cards.length]);

  if (!cards.length) return null;

  const coveredCard = covered ? (
    <li className={styles.slide}>
      <article className={styles.cardShell}>
        {uid ? (
          <MapIntentLink
            href={`/map?me=${covered._id}`}
            className={styles.cardLink} data-card-surface=""
            aria-label={
              lang === 'de'
                ? 'Verdecktes Must Eat auf der Map öffnen'
                : 'Open face-down Must Eat on the map'
            }
          >
            <span className={styles.photo} data-stack-photo="covered">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={styles.card}
                src={CARD_BACK_SRC}
                srcSet={CARD_BACK_SRCSET}
                sizes={CARD_SIZES}
                loading="lazy"
                decoding="async"
                alt=""
                width={760}
                height={1044}
                draggable={false}
              />
            </span>
          </MapIntentLink>
        ) : (
          <button
            type="button"
            className={styles.cardLink} data-card-surface=""
            onClick={animateCoveredClick}
            aria-label={
              lang === 'de'
                ? 'Verdecktes Must Eat — anmelden und aufdecken'
                : 'Face-down Must Eat — sign in to reveal'
            }
          >
            <span className={styles.photo} data-stack-photo="covered">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={styles.card}
                src={CARD_BACK_SRC}
                srcSet={CARD_BACK_SRCSET}
                sizes={CARD_SIZES}
                loading="lazy"
                decoding="async"
                alt=""
                width={760}
                height={1044}
                draggable={false}
              />
            </span>
          </button>
        )}
        <span className={styles.meta} data-stack-caption="">
          <span>{t('mustEats.teaserMystery')}</span>
          <span>{t('mustEats.teaserTap')}</span>
        </span>
      </article>
    </li>
  ) : null;

  return (
    <section
      ref={sectionRef}
      className={styles.section}
      data-hub-musteats=""
      aria-labelledby="home-musteats-title"
    >
      <div>
        <div className={styles.stage}>
          <div className={styles.intro}>
            <div className="hv-head">
              <h2 className="hv-title" id="home-musteats-title">
                Must Eats.
              </h2>
            </div>
            <p className={styles.lead}>{t('mustEats.teaserSub')}</p>
          </div>
          <div className={styles.collection}>
            <ul
              ref={deckRef}
              onPointerMove={followLight}
              data-deal-state="spread"
              className={styles.deck}
              role="list"
              aria-label={t('mustEats.teaserTitle')}
            >
              {cards.map((m, index) => {
                const restaurant = spotNameWithoutDistrict(
                  normalizeName(m.restaurant.name),
                  m.restaurant.district
                );
                const dish = normalizeName(m.dish ?? '');
                const image = HOME_CARD_ART[m._id] ?? m.image!;
                const cardAria = `${dish} ${mustEatAria}`;
                return (
                  <Fragment key={index}>
                    <li className={styles.slide}>
                      <article className={styles.cardShell}>
                        <MapIntentLink
                          href={`/map?me=${m._id}`}
                          className={styles.cardLink} data-card-surface=""
                          aria-label={cardAria}
                        >
                          <span data-stack-photo="open" className={styles.photo}>
                            <PreviewImage
                              key={m._id}
                              previewSrc={image.startsWith('/pics/home/') ? optimizedImageSrc(image, 128) : undefined}
                              className={styles.card}
                              src={mustEatCardSrc(image, 360)}
                              srcSet={cardSrcSet(image)}
                              sizes={CARD_SIZES}
                              alt={dish}
                              draggable={false}
                              width={760}
                              height={1044}
                              loading="lazy"
                              decoding="async"
                            />

                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              className={styles.dealBack}
                              data-deal-back=""
                              src={CARD_BACK_SRC}
                              srcSet={CARD_BACK_SRCSET}
                              sizes={CARD_SIZES}
                              alt=""
                              aria-hidden="true"
                              width={760}
                              height={1044}
                              loading="lazy"
                              decoding="async"
                            />
                          </span>
                        </MapIntentLink>
                        <span className={styles.meta} data-stack-caption="">
                          <MapIntentLink
                            href={`/map?me=${m._id}`}
                            aria-label={cardAria}
                          >
                            <span>{dish}</span>
                          </MapIntentLink>
                          {m.restaurant.name && m.restaurant.slug && (
                            <Link
                              href={`/restaurant/${m.restaurant.slug}`}
                              aria-label={`${restaurant} ${restaurantAria}`}
                            >
                              <span className="hv-sub">{restaurant}</span>
                            </Link>
                          )}
                        </span>
                      </article>
                    </li>
                    {index === 0 && coveredCard}
                  </Fragment>
                );
              })}
            </ul>
          </div>
          <div className={styles.foot}>
            <MapIntentLink href="/must-eats" className="et-btn">
              {t('mustEats.teaserCta')}
            </MapIntentLink>
          </div>
        </div>
      </div>
    </section>
  );
}
