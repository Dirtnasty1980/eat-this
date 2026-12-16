import { useTranslations } from 'next-intl';
import type { AvatarChoice } from '@/lib/firebase/useUserProfile';
import { PROFILE_COLORS, type ProfileColor } from '@/lib/profile/profileColors';
import { avatarSrc } from '../avatarChoices';
import styles from './AvatarPickerModal.module.css';

const CHOICES: AvatarChoice[] = [1, 2, 3];
export default function AvatarChoices({
  selected,
  color,
  disabled,
  onChange,
}: {
  selected: AvatarChoice;
  color: ProfileColor;
  disabled: boolean;
  onChange: (value: AvatarChoice) => void;
}) {
  const t = useTranslations('profile');
  return (
    <div
      className={styles.avatars}
      style={{ backgroundColor: PROFILE_COLORS[color] }}
      role="radiogroup"
      aria-label={t('avatarModalTitle')}
    >
      {CHOICES.map((c) => {
        const checked = selected === c;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={checked}
            disabled={disabled}
            tabIndex={checked ? 0 : -1}
            onKeyDown={(event) => {
              const index = CHOICES.indexOf(c);
              let next: number;
              if (event.key === 'Home') next = 0;
              else if (event.key === 'End') next = CHOICES.length - 1;
              else if (event.key === 'ArrowRight' || event.key === 'ArrowDown')
                next = (index + 1) % CHOICES.length;
              else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
                next = (index - 1 + CHOICES.length) % CHOICES.length;
              else return;
              event.preventDefault();
              onChange(CHOICES[next]);

              event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
            }}
            className={styles.avatar}
            onClick={() => {
              onChange(c);
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={avatarSrc(c)} width={196} height={226} alt="" />
            <span>{t(`avatarChoice${c}`)}</span>
          </button>
        );
      })}
    </div>
  );
}
