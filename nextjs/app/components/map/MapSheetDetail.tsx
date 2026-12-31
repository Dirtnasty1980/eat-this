'use client';
import type { RelatedNavigation } from './RelatedSpots';
import { InitialMapDetail } from './InitialMapDetail';
import { useContext, useState, type Ref } from 'react';
import type { MapRestaurant, MapMustEat } from '@/lib/types';
import type { UserLocation, UserTier } from '@/lib/map';
import type { UserLocationError } from '@/lib/map/useUserLocation';
import type { InitialMustEatsData } from '@/lib/map/initial-surface-data';
import RestaurantDetail from './RestaurantDetail';
import dynamic from 'next/dynamic';
import styles from './MapSheetDetail.module.css';

// The card and reveal animation are only needed for a Must Eat.
const createMustEatDetail = () => dynamic(() => import('./MustEatDetail'));

type CommonProps = {
  contentRef: Ref<HTMLDivElement | null>;
  uid: string | null;
  /** Wechselt bei UID- oder privatem Auth-Statuswechsel; verwirft auch Zoom-Rückflüge. */
  viewerKey: string;
  userTier: UserTier;
  userLocation: UserLocation | null;
  unlockedIds: Set<string>;
};

type MustEatProps = CommonProps & {
  kind: 'mustEat';
  mustEat: MapMustEat;
  /* Only the must-eat detail needs these: it is the one surface where a
     missing fix blocks the whole point of the card. */
  locationError: UserLocationError | null;
  onRequestLocation: () => void;
  onUnlock: () => Promise<boolean>;
  onClose: () => void;
  returnSpot?: string;
  onViewRestaurant: () => void;
  prevMustEat: MapMustEat | null;
  nextMustEat: MapMustEat | null;
  onPagePrev: () => void;
  onPageNext: () => void;
  /** Stand im globalen Must-Eat-Stapel, 1-basiert — für den Zähler im Zoom. */
  mustEatPosition?: { index: number; count: number };
  /** Offene Karten gegen alle — für den Zähler beim Aufdecken. */
  mustEatCollection?: { count: number; total: number };
  /** Stapel für die Must-Eats-Erklärung, die ein Gast im Detail bekommt. */
  onboardingData?: InitialMustEatsData;
};

type RestaurantProps = CommonProps & {
  kind: 'restaurant';
  initialBerlinTime?: Date;
  plannedTime?: string;
  related: RelatedNavigation;
  restaurant: MapRestaurant;
  mustEats: MapMustEat[];
  revealedMustEatIds: Set<string>;
  onMustEatClick: (m: MapMustEat) => void;
};

type Props = MustEatProps | RestaurantProps;

export default function MapSheetDetail(props: Props) {
  const initial = useContext(InitialMapDetail);
  const [MustEatDetail] = useState(() => initial?.Card ?? createMustEatDetail());
  return (
    <div
      ref={props.contentRef}
      // mustEat: Mount endet am sichtbaren Viewport (kein URL-Bar-Apron) —
      // das fixe Karte+Text-Layout scrollt nicht, der Overhang wäre nur
      // toter Weißraum unterm Pager. Siehe .detailMountMustEat.
      className={`${styles.detailMount}${props.kind === 'mustEat' ? ` ${styles.detailMountMustEat}` : ''}`}
      data-detail-mount=""
      data-sheet-content=""
      data-detail-kind={props.kind === 'mustEat' ? 'must-eat' : 'restaurant'}
    >
      {props.kind === 'mustEat' ? (
        <MustEatDetail
          key={props.viewerKey}
          mustEat={props.mustEat}
          userLocation={props.userLocation}
          locationError={props.locationError}
          onRequestLocation={props.onRequestLocation}
          isUnlocked={props.unlockedIds.has(props.mustEat._id)}
          onUnlock={props.onUnlock}
          onClose={props.onClose}
          returnSpot={props.returnSpot}
          onViewRestaurant={props.onViewRestaurant}
          prevMustEat={props.prevMustEat}
          nextMustEat={props.nextMustEat}
          prevUnlocked={!!props.prevMustEat && props.unlockedIds.has(props.prevMustEat._id)}
          nextUnlocked={!!props.nextMustEat && props.unlockedIds.has(props.nextMustEat._id)}
          onPagePrev={props.onPagePrev}
          onPageNext={props.onPageNext}
          position={props.mustEatPosition}
          collection={props.mustEatCollection}
          uid={props.uid}
          onboardingData={props.onboardingData}
        />
      ) : (
        <RestaurantDetail
          key={props.viewerKey}
          initialBerlinTime={props.initialBerlinTime}
          plannedTime={props.plannedTime}
          related={props.related}
          restaurant={props.restaurant}
          mustEats={props.mustEats}
          unlockedIds={props.unlockedIds}
          revealedMustEatIds={props.revealedMustEatIds}
          userLocation={props.userLocation}
          uid={props.uid}
          userTier={props.userTier}
          onMustEatClick={props.onMustEatClick}
        />
      )}
    </div>
  );
}
