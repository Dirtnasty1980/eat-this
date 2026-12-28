import styles from './HubSection.module.css';

/** Über die Kante gekrümmte Finger, der Daumen bleibt hinter der Karte. */
export default function HeroGrip({ side }: { side: 'left' | 'right' }) {
  return (
    <svg className={styles.heroGrip} data-grip={side} aria-hidden="true" viewBox="0 0 110 74">
      <g stroke="#211911" strokeLinecap="round" strokeLinejoin="round">
        <path fill="#ffb87a" strokeWidth="4"
          d="M5 38C4 27 9 14 21 16C25 7 34 3 43 9C50 1 63 1 69 11
             C83 5 96 16 101 29L106 45C110 62 91 65 85 52L80 41
             L82 54C84 73 62 76 58 60L54 43L54 55C54 70 34 70 31 56
             L29 40L28 46C27 61 8 60 6 47Z" />
        <path fill="#211911" stroke="none"
          d="M21 15Q17 22 17 30Q19 22 25 15ZM43 8Q39 15 39 22Q43 13 47 10Z
             M68 10Q65 15 66 22Q68 16 73 11ZM27 45Q27 35 30 29L31 49Z
             M52 54Q51 38 53 31Q56 42 57 53ZM79 43L75 30Q80 34 85 49Z" />
        <path fill="none" strokeWidth="1.8" opacity=".8"
          d="M12 37l6-1m18-1 8-1m17 1 7-1m17-2 6-2" />
      </g>
    </svg>
  );
}
