'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import ShareButton from '../ShareButton';
import { useReferralCount } from '@/lib/firebase/useReferralCount';
import { SITE_URL } from '@/lib/constants';
import { mustEatCardSrc, mustEatCardSrcSet } from '@/lib/must-eat/cardImage';
import styles from './Profile.module.css';

const CARD_BACK = '/pics/card-back.webp?v=20261028';
const FAN_SIZE = 3;

// Der Deck-Link enthält den Einladungscode. Die Middleware liest ihn aus,
// /api/referral/confirm vergibt den Bonus bei einer neuen Anmeldung.
interface Props {
  uid: string;
  /** Bis zu drei eigene Kartenbilder fuer den Faecher. Weniger ist erlaubt —
   *  aufgefuellt wird mit Rueckseiten. */
  cards: string[];
}

export default function ProfileInvite({ uid, cards }: Props) {
  const t = useTranslations('profile');
  const joined = useReferralCount(uid);
  const locale = useLocale();
  const [origin, setOrigin] = useState(SITE_URL);
  useEffect(() => setOrigin(window.location.origin), []);
  const url = origin + (locale === 'en' ? '/en' : '') + '/deck/' + uid + '?ref=' + uid;

  /* Immer drei, egal wie viel schon aufgedeckt ist: ein Faecher aus zwei
     Karten sieht aus wie ein Fehler, und wer noch nichts hat, haelt eben drei
     Rueckseiten hin — auch das ist ein Deck. */
  const fan = [...cards, CARD_BACK, CARD_BACK, CARD_BACK].slice(0, FAN_SIZE);

  return (
    <div className={styles.banner} data-red-sheet>
      <span className={styles.art} aria-hidden="true">
        {fan.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${src}-${i}`}
            src={mustEatCardSrc(src, 180)}
            srcSet={mustEatCardSrcSet(src)}
            sizes="104px"
            alt=""
            loading="lazy"
            decoding="async"
          />
        ))}
      </span>
      <div className={styles.bannerCopy}>
        <h2>{t('inviteHeading')}</h2>
        <p>{t('inviteLine')}</p>
        {/* Erst ab der ersten Anmeldung. „Noch niemand" wäre eine Bilanz, die
            keiner sehen will, und der Satz darüber erklärt den Handel schon. */}
        {joined !== null && joined > 0 && (
          <p>{joined === 1 ? t('inviteJoinedOne') : t('inviteJoinedMany', { count: joined })}</p>
        )}
        <ShareButton
          className="et-btn et-btn-ink et-btn-fit"
          url={url}
          title={t('inviteShareTitle')}
          slug={uid}
          contentType="referral_invite"
          label={t('inviteCta')}
          copiedLabel={t('inviteCopied')}
        />
      </div>
    </div>
  );
}
