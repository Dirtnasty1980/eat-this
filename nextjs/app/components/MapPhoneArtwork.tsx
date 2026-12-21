import type { ReactNode } from 'react';
import PhoneDisplay from './PhoneDisplay';
import phoneStyles from './PhoneDisplay.module.css';
import styles from './MapPhoneArtwork.module.css';

export default function MapPhoneArtwork({ children }: { children: ReactNode }) {
  return (
    <div className={styles.mount}>
      <div className={phoneStyles.phone}>
        <PhoneDisplay>
          <div className={styles.viewport}>{children}</div>
        </PhoneDisplay>
      </div>
    </div>
  );
}
