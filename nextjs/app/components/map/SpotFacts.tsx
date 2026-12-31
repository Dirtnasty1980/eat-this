import type { MapRestaurant } from '@/lib/types';
import { spotFacts } from '@/lib/map/spotTypography';
import styles from './SpotFacts.module.css';

export default function SpotFacts({ spot, locale }: { spot: MapRestaurant; locale: 'de' | 'en' }) {
  const facts = spotFacts(spot, locale);
  if (!facts.length) return null;
  return (
    <p className={styles.facts} data-spot-facts="">
      {facts.map(({ key, label, value, long }) => (
        <span key={key} data-fact={key}>
          <small aria-hidden="true">[{label}]</small>
          <span data-long={long || undefined}>{value}</span>
        </span>
      ))}
    </p>
  );
}
