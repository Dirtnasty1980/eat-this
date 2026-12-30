'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadBuddyWidget } from './buddy/loadBuddyWidget';
import { appScroller } from '@/lib/dom/appScroller';
import { useLocale } from 'next-intl';
import { dispatchBuddyAsk } from '@/lib/buddy/homeStage';
import BuddyAvatar, { type BuddyMood } from './buddy/BuddyAvatar';
import MapIntentLink from './MapIntentLink';
import type { HomeCard } from './homeCardArt';
import Image from './SiteImage';
import styles from './HubFragRemy.module.css';

const reactions = ['pizza', 'date', 'surprise'] as const;
// Separate drawings are deliberate cuts on tap. Only the registered
// portraits play automatically. The four short studies play once each.
const studies = [
  { animation: 'fries', still: 21, duration: 5745 },
  { animation: 'shrug', still: 9, duration: 4000 },
  { animation: 'espresso', still: 4, duration: 2870 },
  { animation: 'turn', still: 3, duration: 4953 },
];
const portraitCount = 24;

export default function HubFragRemy({ compact = false, cards = [] }: { compact?: boolean; cards?: HomeCard[] }) {
  const en = useLocale() === 'en';
  const prompt = en ? 'What are you craving?' : 'Worauf hast du Lust?';
  const [draft, setDraft] = useState('');
  const [mood, setMood] = useState<BuddyMood>('greeting');
  const [pick, setPick] = useState<HomeCard | null>(null);
  const taps = useRef(0);
  const [pose, setPose] = useState<number | null>(null);
  const [visiblePose, setVisiblePose] = useState<number | null>(null);
  // Keep the last loaded picture mounted while its replacement loads.
  const drawings: number[] = [];
  if (pose !== null) drawings.push(pose);
  if (visiblePose !== null && visiblePose !== pose) drawings.push(visiblePose);
  const nextPose = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const portrait = useRef<HTMLButtonElement>(null);
  const resume = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const questions = en
    ? ['Where can I get really good pizza?', 'Where should I go on a date?', 'Surprise me.']
    : ['Wo gibt’s richtig gute Pizza?', 'Was passt für ein Date?', 'Überrasch mich.'];

  // Clear the previous drawing's timer before a cached image can fire load.
  useLayoutEffect(() => () => clearTimeout(resume.current), [pose]);

  useEffect(() => {
    if (!stage.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void loadBuddyWidget().catch(() => undefined);
    }, { root: appScroller(), rootMargin: '150% 0px' });
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);

  // A new visit starts with an empty hand.
  useEffect(() => {
    const node = portrait.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      node.toggleAttribute('data-in-view', entry.isIntersecting);
      if (!entry.isIntersecting) {
        setPick(null);
        taps.current = 0;
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function resumePortrait() {
    setPose(null);
    setVisiblePose(null);
  }

  function reactTo(mood: BuddyMood) {
    resumePortrait();
    setMood(mood);
  }

  function tapRemy() {
    setPose(nextPose.current);
    nextPose.current = (nextPose.current + 1) % (studies.length + portraitCount);
    if (!cards.length || (++taps.current < 3 && !pick)) return;
    const pool = cards.filter(card => card.id !== pick?.id);
    setPick(pool[Math.floor(Math.random() * pool.length)] ?? cards[0]);
    taps.current = 0;
  }

  function ask(question: string) {
    const value = question.trim();
    if (!value) return;
    setPick(null);
    taps.current = 0;
    dispatchBuddyAsk({ question: value });
    setDraft('');
    reactTo('idle');
  }

  return (
    <section className={`homeV2 hv-section hv-wrap ${styles.section}${compact ? ` ${styles.compact}` : ''}`} id="hub-fragremy" data-hub-fragremy="">
      <div className={styles.body} ref={stage}>
        <div className={styles.content}>
          <h2 className={styles.title}>
            <span className={styles.hello}>{en ? 'Hey, I’m' : 'Hey, ich bin'}</span>{' '}
            {!compact && <span className={styles.invitation}>{en ? 'Ask' : 'Frag'} </span>}
            <span className={styles.name}>Remy.</span>
          </h2>
          <p className={styles.intro}>{en ? 'I’ll show you what to eat in Berlin.' : 'Ich zeig dir, was du in Berlin essen musst.'}</p>
          <p className={styles.prompt}>{prompt}</p>
          <div className={styles.questions} data-fragremy-chips="">
            {questions.map((question, index) => (
              <button
                key={question}
                type="button"
                className={styles.question}
                onPointerEnter={event => { if (event.pointerType === 'mouse') reactTo(reactions[index]); }}
                onPointerLeave={() => reactTo('idle')}
                onFocus={() => reactTo(reactions[index])}
                onBlur={() => reactTo('idle')}
                onClick={() => ask(question)}
              >
                {question}
              </button>
            ))}
          </div>
          <form className={styles.form} onSubmit={(event) => { event.preventDefault(); ask(draft); }} aria-label={en ? 'Ask Remy' : 'Frag Remy'}>
            <div className={styles.field}>
              <input
                className={styles.input}
                data-fragremy-input=""
                value={draft}
                onChange={event => setDraft(event.target.value)}
                onPointerDown={event => { event.currentTarget.dataset.pointer = ''; }}
                onPointerCancel={event => { delete event.currentTarget.dataset.pointer; }}
                onFocus={() => reactTo('listening')}
                onBlur={event => {
                  delete event.currentTarget.dataset.pointer;
                  reactTo('idle');
                }}
                placeholder={en ? 'Or ask me yourself …' : 'Oder frag mich selbst …'}
                aria-label={en ? 'Your question for Remy' : 'Deine Frage an Remy'}
              />
              {!compact && <span className={styles.hint} aria-hidden="true">{prompt}</span>}
            </div>
            <button className={`et-btn${compact ? '' : ' et-btn-fit et-btn-ink'} ${styles.send}`} type="submit" disabled={!draft.trim()}>{en ? 'Ask' : 'Fragen'}</button>
          </form>
        </div>
        <div className={styles.portrait}>
          <button
            ref={portrait}
            type="button"
            className={styles.tap}
            data-remy-tap=""
            aria-label={en ? 'Show Remy’s next pose' : 'Remys nächste Pose zeigen'}
            onClick={tapRemy}
            onBlur={resumePortrait}
          >
            <BuddyAvatar mood={mood} lazy peek="edge" paused={pose !== null} />
            {drawings.map(index => {
              const study = studies[index];
              return (
                <picture key={index}>
                  {study && (
                    <source media="(prefers-reduced-motion: no-preference)" srcSet={`/buddy/${study.animation}.webp`} />
                  )}
                  <img
                    src={`/buddy/pose-${study?.still ?? index - studies.length + 1}.webp`}
                    alt=""
                    data-ready={index === visiblePose ? '' : undefined}
                    onLoad={() => {
                      if (index !== pose) return;
                      setVisiblePose(index);
                      clearTimeout(resume.current);
                      if (window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
                        resume.current = setTimeout(resumePortrait, study ? study.duration + 350 : 2300);
                      }
                    }}
                    onError={resumePortrait}
                  />
                </picture>
              );
            })}
          </button>
          <div aria-live="polite">
            {pick && (
              <MapIntentLink key={pick.id} className={styles.pick} href={`/map?me=${pick.id}`}
                aria-label={en ? `Remy’s pick: ${pick.dish} — show on the map` : `Remys Tipp: ${pick.dish} auf der Map anzeigen`}>
                <Image src={pick.src} alt={pick.dish} width={760} height={1044} sizes="(max-width: 600px) 104px, 192px" draggable={false} />
              </MapIntentLink>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
