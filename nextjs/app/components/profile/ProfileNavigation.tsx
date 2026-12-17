'use client';

import { useTranslations } from 'next-intl';
import type { AvatarChoice } from '@/lib/firebase/useUserProfile';
import { avatarSrc } from '../avatarChoices';
import SiteImage from '../SiteImage';
import styles from './Profile.module.css';

export const PROFILE_TABS = ['deck', 'spots', 'packs', 'account'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];

export default function ProfileNavigation({
  tab,
  onChange,
  avatar,
}: {
  tab: ProfileTab;
  onChange: (tab: ProfileTab) => void;
  avatar: AvatarChoice;
}) {
  const t = useTranslations('profile');
  return (
    <div className={styles.tabs} role="tablist" aria-label={t('tabsLabel')}>
      {PROFILE_TABS.map((id, index) => (
        <button
          key={id}
          id={`profile-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={tab === id}
          aria-controls={`profile-panel-${id}`}
          tabIndex={tab === id ? 0 : -1}
          className={styles.tab}
          onClick={() => onChange(id)}
          onKeyDown={(event) => {
            let next: number;
            if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = PROFILE_TABS.length - 1;
            else if (event.key === 'ArrowRight') next = (index + 1) % PROFILE_TABS.length;
            else if (event.key === 'ArrowLeft')
              next = (index - 1 + PROFILE_TABS.length) % PROFILE_TABS.length;
            else return;
            event.preventDefault();
            onChange(PROFILE_TABS[next]);
            document.getElementById(`profile-tab-${PROFILE_TABS[next]}`)?.focus();
          }}
        >
          <span className={styles.tabArt} aria-hidden="true">
            <TabArt id={id} avatar={avatar} />
          </span>
          <span className={styles.tabInner}>{t(`tab_${id}`)}</span>
        </button>
      ))}
    </div>
  );
}

function TabArt({ id, avatar }: { id: ProfileTab; avatar: AvatarChoice }) {
  if (id === 'spots') return <span className={styles.heart} />;
  if (id === 'account')
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={styles.character} width={36} height={40} src={avatarSrc(avatar)} alt="" />
    );
  const deck = id === 'deck';
  const images = deck
    ? ['012', '008', '011'].map((no) => '/pics/home/must-eat-' + no + '.webp?v=20261103')
    : ['/pics/booster/booster_coffee.webp', '/pics/booster/booster_pizza.webp'];
  return (
    <span className={deck ? styles.cards : styles.boosters}>
      {images.map((src) => (
        <SiteImage key={src} src={src} width={22} height={31} sizes="22px" alt="" />
      ))}
    </span>
  );
}
