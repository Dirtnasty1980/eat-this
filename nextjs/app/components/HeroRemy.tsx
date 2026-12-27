'use client';

import { dispatchBuddyAsk } from '@/lib/buddy/homeStage';
import BuddyAvatar from './buddy/BuddyAvatar';
import styles from './HubSection.module.css';

export default function HeroRemy({ locale }: { locale: 'de' | 'en' }) {
  return (
    <button
      type="button"
      className={styles.heroRemy}
      data-hero-remy=""
      aria-label={locale === 'de' ? 'Mit Remy chatten' : 'Chat with Remy'}
      aria-haspopup="dialog"
      onClick={() => dispatchBuddyAsk()}
    >
      <BuddyAvatar mood="greeting" peek="cards" />
    </button>
  );
}
