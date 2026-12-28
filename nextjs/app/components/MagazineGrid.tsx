'use client';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Link } from '@/i18n/navigation';
import type { HubArticle } from '@/lib/home/getHomeData';
import MagazineCover from './MagazineCover';
import { magazineTitle } from '@/lib/magazineEdition';
import MagazineLink from './MagazineLink';
import styles from './MagazineGrid.module.css';

const MOBILE = '(max-width: 599.98px) and (orientation: portrait)';

/* Am Telefon liegen die Hefte als Stapel wie auf einem Couchtisch: das oberste
   gerade, die übrigen schauen verdreht darunter hervor. Man zieht das oberste
   zur Seite, es kippt mit dem Finger, fliegt beim Loslassen weg und schiebt
   sich unten wieder unter den Stapel. */
const POSES = [
  { x: 0, y: 0, rotation: 0, scale: 1 },
  { x: -19, y: 0, rotation: -7, scale: 0.95 },
  { x: 19, y: 2, rotation: 7, scale: 0.95 },
  { x: 0, y: 12, rotation: 1, scale: 0.95 },
];

const depthOf = (index: number, top: number, count: number) => (index - top + count) % count;

function pose(depth: number, count: number) {
  return { ...POSES[Math.min(depth, POSES.length - 1)], zIndex: count - depth };
}

// SSR und Wischgeste benutzen dieselben Positionen und dieselbe Stapelreihenfolge.
function stackStyle(index: number, count: number): CSSProperties {
  const { x, y, rotation, scale, zIndex } = pose(index, count);
  return {
    '--stack-order': zIndex,
    '--stack-pose': index === 0 ? 'none' : `translate(${x}px, ${y}px) rotate(${rotation}deg) scale(${scale})`,
  } as CSSProperties;
}

type DatedIssue = HubArticle & { month: string };

function Story({ article, locale, compact = false }: {
  article: DatedIssue;
  locale: 'de' | 'en';
  compact?: boolean;
}) {
  const { month, excerpt } = article;
  const teaser = compact && excerpt && excerpt.length > 140
    ? excerpt.split(/(?<=[.!?])\s+(?=\p{Lu})/u, 1)[0]
    : excerpt;
  const title = magazineTitle(article.title);
  const read = locale === 'en' ? 'Read' : 'Lesen';
  return (
    <>
      <p className={styles.metadata}>
        <span className="et-label">Issue {String(article.issue).padStart(2, '0')}</span>
        {month && <time dateTime={article.date!}>{month}</time>}
      </p>
      <h3 className={styles.title}>{title}</h3>
      {teaser && <p className={styles.excerpt}>{teaser}</p>}
      {!compact && <MagazineLink
        href={`/news/${article.slug}`}
        coverFrom={`[data-home-issue="${article.issue}"]`}
        className="et-btn"
        aria-label={`${read}: ${title}`}
      >
        {read}
      </MagazineLink>}
    </>
  );
}

/** The link keeps its full hit area while the cover pivots at the spine. */
function Issue({ article, locale, layout }: {
  article: DatedIssue;
  locale: 'de' | 'en';
  layout: 'lead' | 'stack' | 'row';
}) {
  const compact = layout !== 'lead';
  // On phones the stack hides its captions. Keep them as the links’ accessible names.
  const captionId = layout === 'stack' ? `home-issue-${article.issue}` : undefined;
  return (
    <MagazineLink
      href={`/news/${article.slug}`}
      className={styles.cover}
      data-home-issue={article.issue}
      aria-labelledby={captionId}
      aria-label={compact ? undefined : magazineTitle(article.title)}
    >
      <span className={styles.art} aria-hidden="true">
        <MagazineCover
          slug={article.slug}
          title={article.title} image={article.image} issue={article.issue} month={article.month}
          locale={locale} cover={article.cover}
          sizes={layout === 'row'
            ? '(max-width: 599px) 35vw, (max-width: 899px) 22vw, min(15vw, 218px)'
            : compact
              ? '(max-width: 599px) 72vw, min(25vw, 365px)'
              : '(max-width: 599px) 72vw, min(38vw, 440px)'}
          widths={compact ? [240, 480, 800] : [480, 800, 1200]}
        />
      </span>
      {compact && <div id={captionId} className={styles.caption}><Story article={article} locale={locale} compact /></div>}
    </MagazineLink>
  );
}

export default function MagazineGrid({ articles, locale }: { articles: DatedIssue[]; locale: 'de' | 'en' }) {
  const [selected, setSelected] = useState(0);
  const coversRef = useRef<HTMLOListElement>(null);
  const shown = useRef(0);
  // Richtung und Tempo des letzten Wischs, damit der Wegflug den Finger
  // nahtlos übernimmt (px/ms).
  const flick = useRef<{ dir: number; speed: number } | null>(null);
  const list = articles.slice(0, 4);
  const more = articles.slice(4, 8);
  const count = list.length;

  // Der Stapel selbst: Posen setzen, Ziehen anbinden. Nur am Telefon; am
  // Desktop räumt matchMedia alle Transforms wieder ab. Die verdeckten Hefte
  // bleiben echte Links für Tastatur und Vorlesen — bekommt eins den Fokus,
  // wandert es nach oben (onFocus). Antippen lässt sich nur das oberste.
  useEffect(() => {
    const ol = coversRef.current;
    if (!ol || count < 2) return;
    const mm = gsap.matchMedia();
    mm.add(MOBILE, () => {
      const items = Array.from(ol.children) as HTMLElement[];
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const top = () => items[shown.current];
      items.forEach((item, i) => gsap.set(item, pose(depthOf(i, shown.current, count), count)));

      // Der erste Wisch darf nicht auf ein nachgeladenes Skript warten.
      // touch-action überlässt Scrollen und Zoomen dem Browser.
      let press: { id: number; x: number; y: number; time: number } | null = null;
      let dragged = false;
      let lastX = 0;
      let velocity = 0;

      const down = (event: PointerEvent) => {
        if (!event.isPrimary || event.button !== 0) return;
        press = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
        dragged = false;
        lastX = velocity = 0;
        // Auch außerhalb des Hefts weiterziehen. Ein Tipp bleibt beim ursprünglichen Link.
        if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId);
      };

      const move = (event: PointerEvent) => {
        if (!press || event.pointerId !== press.id) return;
        const dx = event.clientX - press.x;
        if (!dragged) {
          const dy = event.clientY - press.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
          if (Math.abs(dy) >= Math.abs(dx)) {
            press = null;
            return;
          }
          dragged = true;
          gsap.killTweensOf(top());
        }
        // Glätten, damit ein einzelner kurzer Schritt am Ende den Wurf nicht abbremst.
        velocity = velocity * 0.4 + ((dx - lastX) / Math.max(1, event.timeStamp - press.time)) * 0.6;
        lastX = dx;
        press.time = event.timeStamp;
        const progress = Math.min(1, Math.abs(dx) / (ol.clientWidth * 0.5));
        gsap.set(top(), { x: dx, rotation: dx * 0.05, y: -Math.abs(dx) * 0.04 });
        const next = items[(shown.current + 1) % count];
        const from = POSES[1];
        gsap.set(next, {
          x: from.x * (1 - progress), y: from.y * (1 - progress),
          rotation: from.rotation * (1 - progress), scale: from.scale + (1 - from.scale) * progress,
        });
      };

      const end = (event: PointerEvent) => {
        if (!press || event.pointerId !== press.id) return;
        const dx = event.clientX - press.x;
        press = null;
        if (!dragged) return;
        const far = Math.abs(dx) > ol.clientWidth * 0.36
          || (Math.abs(dx) > 60 && Math.abs(velocity) > 0.9);
        if (event.type === 'pointerup' && far) {
          flick.current = { dir: Math.sign(dx), speed: Math.abs(velocity) };
          setSelected(s => (s + 1) % count);
          return;
        }
        // Abgebrochene und kurze Züge legen das Heft zurück.
        items.forEach((item, i) => gsap.to(item, {
          ...pose(depthOf(i, shown.current, count), count),
          duration: reduced ? 0.15 : 0.5, ease: reduced ? 'power1.out' : 'elastic.out(1, 0.6)',
        }));
      };

      const listeners = new AbortController();
      const { signal } = listeners;
      ol.addEventListener('pointerdown', down, { signal });
      ol.addEventListener('pointermove', move, { signal });
      ol.addEventListener('pointerup', end, { signal });
      ol.addEventListener('pointercancel', end, { signal });
      ol.addEventListener('lostpointercapture', end, { signal });
      ol.addEventListener('dragstart', event => event.preventDefault(), { signal });
      ol.addEventListener('click', event => {
        if (!dragged || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
        dragged = false;
      }, { capture: true, signal });

      return () => {
        listeners.abort();
        gsap.set(items, { clearProps: 'transform,zIndex,opacity,visibility' });
      };
    });
    return () => mm.revert();
  }, [count]);

  // Ein neues oberstes Heft: die darüber fliegen nacheinander zur Seite weg
  // und schieben sich hinten wieder unter den Stapel — ein Wisch blättert
  // eins weiter, der Fokus blättert bis zu seinem Heft durch.
  useEffect(() => {
    const ol = coversRef.current;
    const from = shown.current;
    shown.current = selected;
    if (!ol || !window.matchMedia(MOBILE).matches) return;
    const items = Array.from(ol.children) as HTMLElement[];
    if (from === selected) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const steps = depthOf(selected, from, count);
    const swipe = flick.current;
    flick.current = null;
    const dir = swipe?.dir ?? -1;
    // Ohne Bewegung: das alte Heft blendet aus, der Stapel legt sich neu,
    // dann ist es hinten wieder da — kein Sprung, aber auch kein Flug.
    if (reduced) {
      const old = items[from];
      const tl = gsap.timeline()
        .to(old, { autoAlpha: 0, duration: 0.18, ease: 'power1.out' })
        .add(() => items.forEach((item, i) => gsap.set(item, pose(depthOf(i, selected, count), count))))
        .to(old, { autoAlpha: 1, duration: 0.25, ease: 'power1.in' });
      return () => { tl.progress(1).kill(); };
    }
    const tl = gsap.timeline();
    for (let step = 0; step < steps; step++) {
      const top = (from + step) % count;
      const card = items[top];
      // Nach einem Wisch übernimmt der Wegflug das Tempo des Fingers und läuft
      // aus (power2.out beginnt mit doppelter Durchschnittsgeschwindigkeit).
      // Ein ease-in bremste das Heft beim Loslassen auf null und risse es dann
      // weg.
      const fromSwipe = swipe && step === 0;
      const at = fromSwipe ? 0 : step * 0.16;
      const distance = ol.clientWidth * 1.15 - Math.abs(Number(gsap.getProperty(card, 'x')) || 0);
      const fly = fromSwipe
        ? gsap.utils.clamp(0.35, 0.6, (2 * distance) / (Math.max(swipe.speed, 0.6) * 1000))
        : 0.4;
      tl.set(card, { zIndex: count + 1 }, at)
        .to(card, {
          x: dir * ol.clientWidth * 1.15, y: -30, rotation: dir * 24,
          duration: fly, ease: fromSwipe ? 'power2.out' : 'power2.inOut',
        }, at)
        .set(card, { zIndex: 0 }, at + fly)
        .to(card, { ...POSES[POSES.length - 1], duration: 0.55, ease: 'power3.out' }, at + fly);
      // Das nächste Heft rückt sofort nach — es hob sich beim Ziehen schon an.
      items.forEach((item, i) => {
        if (i === top) return;
        tl.to(item, { ...pose(depthOf(i, (top + 1) % count, count), count), duration: 0.5, ease: 'power3.out' }, fromSwipe ? at : at + 0.12);
      });
    }
    // Zum Schluss liegt jedes Heft genau auf seinem Platz — beim Durchblättern
    // überlagern sich sonst die Wege einzelner Hefte.
    const end = tl.duration();
    items.forEach((item, i) => tl.to(item, { ...pose(depthOf(i, selected, count), count), duration: 0.35, ease: 'power2.out' }, end - 0.2));
    return () => { tl.progress(1).kill(); };
  }, [selected, count]);

  if (!count) return null;
  const en = locale === 'en';
  return (
    <section className={styles.section} id="hub-magazine" data-hub-magazine="" aria-labelledby="home-magazine-title">
      <div className={styles.inner}>
        <h2 className={`et-title-dot ${styles.heading}`} id="home-magazine-title">{en ? 'Magazine' : 'Magazin'}</h2>
        <div className={styles.shelf}>
          <ol ref={coversRef} className={styles.covers} aria-label={en ? 'Magazine' : 'Magazin'}>
            {list.map((a, index) => (
              <li key={a.slug} style={stackStyle(index, count)} data-selected={index === selected} onFocus={() => setSelected(index)}>
                <Issue article={a} locale={locale} layout={index === 0 ? 'lead' : 'stack'} />
                {index === 0 && <div className={styles.lead}><Story article={a} locale={locale} /></div>}
              </li>
            ))}
          </ol>
          <div className={styles.selected} aria-live="polite">
            {list.map((article, index) => (
              <div key={article.slug} data-active={index === selected} aria-hidden={index !== selected} inert={index !== selected}>
                <Story article={article} locale={locale} />
              </div>
            ))}
          </div>
          {more.length > 0 && (
            <ol className={styles.more} aria-label={en ? 'Earlier issues' : 'Frühere Ausgaben'}>
              {more.map(a => <li key={a.slug}><Issue article={a} locale={locale} layout="row" /></li>)}
            </ol>
          )}
        </div>
        <Link href="/news" className={`et-btn ${styles.archive}`}>{en ? 'All issues' : 'Alle Ausgaben'}</Link>
      </div>
    </section>
  );
}
