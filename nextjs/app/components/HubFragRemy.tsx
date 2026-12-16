'use client';

import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { loadBuddyWidget } from './buddy/loadBuddyWidget';
import { appScroller } from '@/lib/dom/appScroller';
import Image from '@/app/components/SiteImage';
import { useLocale } from 'next-intl';
import { dispatchBuddyAsk } from '@/lib/buddy/homeStage';
import MapIntentLink from './MapIntentLink';
import type { HomeCard } from './homeCardArt';
import BuddyMouth from '@/app/components/buddy/BuddyMouth';
import styles from './HubFragRemy.module.css';

// Limit the lift and tilt together so even the higher shoulder stays
// below the crop. Both hover and tap use the same extremes.
function poses() {
  const small = window.matchMedia('(max-width: 1023.98px)').matches;
  return {
    lean: small
      ? { x: -10, y: 0, rotation: -6, scale: 1.04 }
      : { x: -24, y: -5, rotation: -9, scale: 1.065 },
    hop: small
      ? { y: -5, rotation: 5, scale: 1.05 }
      : { y: -18, rotation: 7, scale: 1.04 },
  };
}

export default function HubFragRemy({ compact = false, cards = [] }: { compact?: boolean; cards?: HomeCard[] }) {
  const en = useLocale() === 'en';
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [expression, setExpression] = useState<'neutral' | 'open' | 'laugh'>('neutral');
  const [pick, setPick] = useState<HomeCard | null>(null);
  const taps = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const entrance = useRef<gsap.core.Timeline | null>(null);
  const reaction = useRef<gsap.core.Timeline | null>(null);
  const pending = useRef(false);
  const portraitReady = useRef(false);
  const motion = () => !!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
  const questions = en
    ? ['Where can I get really good pizza?', 'Where should I go on a date?', 'Surprise me.']
    : ['Wo gibt’s richtig gute Pizza?', 'Was passt für ein Date?', 'Überrasch mich.'];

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

  useEffect(() => {
    if (!stage.current || !figure.current || !window.matchMedia) return;
    const avatarElement = figure.current;
    const media = gsap.matchMedia();
    media.add({ motion: '(prefers-reduced-motion: no-preference)', mobile: '(max-width: 599.98px)' }, (context) => {
      if (!context.conditions?.motion) return;
      const avatar = figure.current!;
      const mobile = Boolean(context.conditions.mobile);
      const enterRatio = mobile ? 0.15 : 0.6;
      const leaveRatio = mobile ? 0.05 : 0.4;
      let visit = 0;
      let inside = false;
      let alive = true;
      let ready = false;
      const image = avatar.querySelector<HTMLImageElement>('img')!;
      portraitReady.current = false;
      const settle = { x: 0, y: 0, xPercent: 0, yPercent: 0, rotation: 0, scale: 1 };
      const tuckedRight = { ...settle, xPercent: 120, yPercent: 22, rotation: 18 };
      const tucked = mobile ? { ...settle, yPercent: 110 } : tuckedRight;
      gsap.set(avatar, tucked);
      avatar.setAttribute('data-staged', '');
      const arrive = () => {
        if (!alive || !ready || !inside) return;
        entrance.current?.kill();
        gsap.killTweensOf(avatar);
        avatar.removeAttribute('data-buddy-speaking');
        const tl = gsap.timeline({ delay: 0.35 });
        entrance.current = tl;
        // Mobile always rises from the lower edge. Desktop keeps its varied entrance.
        if (!mobile && visit++ % 3 !== 2) {
          tl.fromTo(avatar, tuckedRight,
            { ...settle, xPercent: 24, yPercent: 8, rotation: -8, duration: 0.65, ease: 'power3.out' })
            .to(avatar, { ...settle, duration: 0.65, ease: 'power2.inOut' }, '+=0.15');
        } else {
          tl.fromTo(avatar, { ...settle, yPercent: 110 },
            { ...settle, duration: 1.15, ease: 'power3.out' });
        }
        tl.call(() => avatar.setAttribute('data-buddy-speaking', ''))
          .call(() => avatar.removeAttribute('data-buddy-speaking'), [], '+=2');
      };
      const loaded = async () => {
        try { await image.decode?.(); } catch { /* A loaded image may still be displayable after decode rejects. */ }
        if (!alive || ready) return;
        ready = true;
        portraitReady.current = true;
        arrive();
      };
      image.addEventListener('load', loaded);
      if (image.complete && image.naturalWidth > 0) void loaded();
      const preload = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        avatar.querySelectorAll('img').forEach(img => { img.loading = 'eager'; });
        preload.disconnect();
      }, { rootMargin: '100% 0px' });
      preload.observe(avatar.parentElement!);
      // Zwei Schwellen verhindern Flackern beim langsamen Scrollen.
      // Der Abgang beginnt, solange Remy noch teilweise sichtbar ist.
      const observer = new IntersectionObserver(([entry]) => {
        if (pending.current) return;
        if (inside && (!entry.isIntersecting || entry.intersectionRatio < leaveRatio)) {
          inside = false;
          setPick(null);
          taps.current = 0;
          entrance.current?.kill();
          reaction.current?.kill();
          gsap.killTweensOf(avatar);
          avatar.removeAttribute('data-buddy-speaking');
          if (!ready) return;
          entrance.current = gsap.timeline().to(avatar, {
            ...tucked,
            duration: 0.45, ease: 'power2.in',
          });
          return;
        }
        if (inside || !entry.isIntersecting || entry.intersectionRatio < enterRatio) return;
        inside = true;
        arrive();
      }, { threshold: [0, leaveRatio, enterRatio] });
      observer.observe(avatar.parentElement!);
      return () => { alive = false; portraitReady.current = false; preload.disconnect(); image.removeEventListener('load', loaded); observer.disconnect(); entrance.current?.kill(); avatar.removeAttribute('data-buddy-speaking'); avatar.removeAttribute('data-staged'); gsap.set(avatar, { clearProps: 'transform' }); };
    });
    return () => {
      media.revert();
      reaction.current?.kill();
      gsap.killTweensOf(avatarElement);
    };
  }, []);

  function listen(active: boolean, choice = -1) {
    if (pending.current) return;
    setExpression(active ? (choice === 2 ? 'laugh' : choice === 0 ? 'open' : 'neutral') : 'neutral');
    if (!figure.current || !motion() || !portraitReady.current) return;
    const avatar = figure.current;
    // Auch während der Verzögerung vor dem Auftritt nicht dazwischenfunken.
    if (entrance.current && entrance.current.progress() < 1 && entrance.current.time() < 1.85) return;
    entrance.current?.progress(1);
    avatar.removeAttribute('data-buddy-speaking');
    reaction.current?.kill();
    gsap.killTweensOf(avatar);
    const rest = { x: 0, y: 0, rotation: 0, scale: 1 };
    const tl = gsap.timeline();
    reaction.current = tl;
    if (!active) {
      tl.to(avatar, { ...rest, duration: 0.45, ease: 'back.out(1.4)' });
      return;
    }
    if (choice === -1) {
      tl.to(avatar, { ...rest, duration: 0.18, ease: 'power2.out' })
        .to(avatar, { y: 7, scaleY: 0.985, duration: 0.16, ease: 'power2.inOut' })
        .to(avatar, { ...rest, duration: 0.25, ease: 'power2.out' });
    } else if (choice === 2) {
      tl.to(avatar, { y: 7, scaleY: 0.96, rotation: -5, duration: 0.14 })
        .to(avatar, { ...rest, ...poses().hop, duration: 0.3, ease: 'power2.out' })
        .to(avatar, { ...rest, y: -2, rotation: -3, scale: 1.025, duration: 0.45, ease: 'back.out(2)' });
    } else if (choice === 1) {
      tl.to(avatar, { ...rest, x: 0, rotation: 0, scale: 1.03, duration: 0.16 })
        .to(avatar, { y: 14, scaleY: 0.97, duration: 0.18, ease: 'power2.inOut', repeat: 3, yoyo: true })
        .to(avatar, { y: 0, scale: 1.03, rotation: 3, duration: 0.2 });
    } else {
      tl.to(avatar, { ...rest, ...poses().lean, duration: 0.55, ease: 'back.out(1.8)' });
    }
  }

  function tapRemy() {
    if (pending.current) return;
    const count = ++taps.current;
    const draw = count >= 3 || pick;
    if (draw) {
      const pool = cards.filter(card => card.id !== pick?.id);
      setPick(pool[Math.floor(Math.random() * pool.length)] ?? cards[0]);
      taps.current = 0;
    }
    setExpression(draw ? 'laugh' : count === 1 ? 'open' : 'neutral');
    const avatar = figure.current;
    if (!avatar || !motion() || !portraitReady.current) return;
    entrance.current?.progress(1);
    avatar.removeAttribute('data-buddy-speaking');
    reaction.current?.kill();
    const tilt = draw ? -5 : count === 1 ? 3 : -3;
    reaction.current = gsap.timeline()
      .to(avatar, { y: 9, rotation: tilt, scale: .985, duration: .12 })
      .to(avatar, { x: 0, y: 0, scale: 1, rotation: 0, duration: .46, ease: 'back.out(1.7)' });
  }

  function ask(question: string, choice = -1) {
    const value = question.trim();
    if (!value || pending.current) return;
    setPick(null);
    taps.current = 0;
    pending.current = true;
    setBusy(true);
    setExpression(choice === 2 ? 'laugh' : choice === 0 ? 'open' : 'neutral');
    const open = () => {
      dispatchBuddyAsk({ question: value });
      setDraft('');
      setBusy(false);
      setExpression('neutral');
      pending.current = false;
    };
    if (!figure.current || !motion()) { open(); return; }
    entrance.current?.progress(1);
    gsap.killTweensOf(figure.current);
    reaction.current?.kill();
    const tl = gsap.timeline({ onComplete: open });
    reaction.current = tl;
    if (choice === 0) {
      tl.to(figure.current, { ...poses().lean, duration: 0.22 })
        .to(figure.current, { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.2 });
    } else if (choice === 2) {
      tl.to(figure.current, { ...poses().hop, duration: 0.22, ease: 'power2.out' })
        .to(figure.current, { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.24, ease: 'back.out(1.5)' });
    } else {
      tl.to(figure.current, { x: 0, y: 12, rotation: 0, scaleY: 0.96, duration: 0.12, repeat: 3, yoyo: true })
        .to(figure.current, { y: 0, rotation: 0, scale: 1, duration: 0.12 });
    }
  }

  return (
    <section className={`homeV2 hv-section hv-wrap ${styles.section}${compact ? ` ${styles.compact}` : ''}`} id="hub-fragremy" data-hub-fragremy="">
      <div className={styles.body} ref={stage}>
        <div className={styles.portrait} data-drawn={pick ? '' : undefined}>
          <div className={styles.figure} ref={figure} aria-hidden="true" data-expression={expression}>
            {/* One body; only the mouth changes with the expression. */}
            <div className={styles.head}>
              <Image className={styles.face} src="/buddy/buddy.webp?v=feinripp" alt="" fill unoptimized sizes={compact ? '(max-width: 599px) 300px, 38vw' : '(max-width: 599px) 300px, 44vw'} loading="lazy" />
              <BuddyMouth shape={expression === 'laugh' ? 'wide' : expression === 'open' ? 'open' : 'closed'} />
            </div>
          </div>
          {cards.length > 0 && (
            <button type="button" className={styles.tap} data-remy-tap="" disabled={busy}
              aria-label={en ? 'Tap Remy' : 'Remy antippen'} onClick={tapRemy} />
          )}
          <div aria-live="polite">
            {pick && (
              <MapIntentLink key={pick.id} className={styles.pick} href={`/map?me=${pick.id}`}
                aria-label={en ? `Remy’s pick: ${pick.dish} — show on the map` : `Remys Tipp: ${pick.dish} auf der Map anzeigen`}>
                <Image src={pick.src} alt={pick.dish} width={760} height={1044} sizes="(max-width: 600px) 104px, 192px" draggable={false} />
              </MapIntentLink>
            )}
          </div>
        </div>
        <div className={styles.content}>
          {/* Auf einen Blick, wer da spricht: der Name groß, darunter in einem
              Satz, was er kann. */}
          <h2 className={styles.title}>
            <span className={styles.hello}>{en ? 'Hey, I’m' : 'Hey, ich bin'}</span>{' '}
            <span className={styles.name}>Remy.</span>
          </h2>
          <p className={styles.intro}>{en ? 'I’ll show you what to eat in Berlin.' : 'Ich zeig dir, was du in Berlin essen musst.'}</p>
          <p className={styles.prompt}>{en ? 'What are you craving?' : 'Worauf hast du Lust?'}</p>
          <div className={styles.questions} data-fragremy-chips="">
            {questions.map((question, index) => (
              <button key={question} type="button" className={styles.question} disabled={busy} onPointerEnter={(event) => { if (event.pointerType === 'mouse') listen(true, index); }} onPointerLeave={() => listen(false)} onFocus={() => listen(true, index)} onBlur={() => listen(false)} onClick={() => ask(question, index)}>{question}</button>
            ))}
          </div>
          <form className={styles.form} onSubmit={(event) => { event.preventDefault(); ask(draft); }} aria-label={en ? 'Ask Remy' : 'Frag Remy'}>
            <input className={styles.input} data-fragremy-input="" value={draft} onChange={(event) => setDraft(event.target.value)} onFocus={() => listen(true)} onBlur={() => listen(false)} placeholder={en ? 'Or ask me yourself …' : 'Oder frag mich selbst …'} aria-label={en ? 'Your question for Remy' : 'Deine Frage an Remy'} disabled={busy} />
            <button className={`et-btn ${styles.send}`} type="submit" disabled={busy || !draft.trim()}>{en ? 'Ask' : 'Fragen'}</button>
          </form>
        </div>
      </div>
    </section>
  );
}
