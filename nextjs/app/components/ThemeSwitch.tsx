'use client';

import { useSyncExternalStore } from 'react';
import {
  currentTheme,
  setTheme,
  subscribeTheme,
  type Theme,
  type ThemePreference,
} from '@/lib/theme';
import styles from './ThemeSwitch.module.css';

const serverTheme = (): Theme => 'light';

const useTheme = () => useSyncExternalStore(subscribeTheme, currentTheme, serverTheme);

const MOON = <path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z" />;
const SUN = (
  <>
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
  </>
);

const SYSTEM = (
  <>
    <rect x="2" y="3.5" width="20" height="13" rx="1.5" />
    <path d="M12 16.5v4M8 20.5h8" />
  </>
);

const symbols = { light: SUN, dark: MOON, system: SYSTEM };

export function ThemeIcon({ mode }: { mode: ThemePreference }) {
  return (
    <svg className={styles.symbol} viewBox="0 0 24 24" aria-hidden="true">
      {symbols[mode]}
    </svg>
  );
}

export function ThemeSwitch({ de, className = '', textOnly = false }: {
  de: boolean;
  className?: string;
  textOnly?: boolean;
}) {
  const theme = useTheme();
  const light = de ? 'Hell' : 'Light';
  const dark = de ? 'Dunkel' : 'Dark';
  const buttonClass = textOnly ? className : `${styles.icon} ${className}`;
  return (
    <>
      <button type="button" className={buttonClass} aria-pressed={theme === 'light'} aria-label={light} onClick={() => setTheme('light')}>
        {textOnly ? light : <ThemeIcon mode="light" />}
      </button>
      <button type="button" className={buttonClass} aria-pressed={theme === 'dark'} aria-label={dark} onClick={() => setTheme('dark')}>
        {textOnly ? dark : <ThemeIcon mode="dark" />}
      </button>
    </>
  );
}
