import { useEffect, useRef } from 'react';
import type { MapRestaurant } from '@/lib/types';
import type { SearchCompletion } from '@/lib/map/searchCompletions';
import { localizedCuisine } from '@/lib/cuisineLabels';
import { spotNameWithoutDistrict } from '@/lib/home/spotNameWithoutDistrict';
import { loadMapSheetDetail } from './loadMapSheetDetail';
import styles from './MapControls.module.css';

const kinds = {
  de: { street: 'Straße', district: 'Bezirk / Kiez', dish: 'Gericht', term: 'Suchbegriff' },
  en: { street: 'Street', district: 'District / neighbourhood', dish: 'Dish', term: 'Search term' },
};

type SpotSuggestion = { spot: MapRestaurant; name: string };

export default function MapSearchSuggestions({
  query,
  spots,
  terms,
  onTerm,
  locale,
  onPick,
}: {
  query: string;
  spots: MapRestaurant[];
  terms: SearchCompletion[];
  onTerm: (label: string) => void;
  locale: 'de' | 'en';
  onPick: (r: MapRestaurant) => void;
}) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLUListElement | null>(null);

  /* Am Telefon darf ein Wischen über die Vorschläge nicht die Map bzw. die
     Liste dahinter mitziehen. Dafür muss die Liste selbst scrollen können:
     Rechnet die Höhe nicht mit der Tastatur, reicht die Liste unter sie und
     passt nach `max-height` trotzdem ganz hinein. Und wo nichts scrollt, greift
     `overscroll-behavior` nicht, die Geste geht an die Seite.

     Deshalb misst die Höhe am sichtbaren Ausschnitt (visualViewport, in px;
     `vh` ändert Chrome auf iOS beim Scrollen), und eine Geste, die die Liste
     nicht mehr bewegen kann, bleibt hier liegen. */
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const vv = window.visualViewport;
    const measure = () =>
      sheet.style.setProperty('--map-search-room', `${Math.round(vv?.height ?? window.innerHeight)}px`);
    measure();
    vv?.addEventListener('resize', measure);
    window.addEventListener('resize', measure);

    let lastY = 0;
    const onTouchStart = (e: TouchEvent) => {
      lastY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY ?? lastY;
      const dy = y - lastY;
      lastY = y;
      if (!e.cancelable || e.touches.length > 1) return;
      const list = scrollRef.current;
      const inList = list && e.target instanceof Node && list.contains(e.target);
      const canScroll =
        inList &&
        (dy > 0
          ? list.scrollTop > 0
          : dy < 0
            ? list.scrollTop + list.clientHeight < list.scrollHeight - 1
            : true);
      if (!canScroll) e.preventDefault();
    };
    sheet.addEventListener('touchstart', onTouchStart, { passive: true });
    sheet.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      vv?.removeEventListener('resize', measure);
      window.removeEventListener('resize', measure);
      sheet.removeEventListener('touchstart', onTouchStart);
      sheet.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  // Die Suche faltet „AERA“ zu „ara“. Ein ausgeschriebener Name steht vor
  // solchen Begriffstreffern, in derselben Reihenfolge für Blick und Tastatur.
  const typed = query.trim().toLowerCase();
  const exact: SpotSuggestion[] = [];
  const others: SpotSuggestion[] = [];
  for (const spot of spots) {
    const name = spotNameWithoutDistrict(spot.name, spot.district ?? spot.bezirk?.name);
    const matches = name.toLowerCase() === typed || spot.name.toLowerCase() === typed;
    (matches ? exact : others).push({ spot, name });
  }

  return (
    <div
      ref={sheetRef}
      className={styles.mapSearchSuggestions}
      data-map-search-suggestions=""
      /* The map underneath takes pointer-downs as the start of a pan, and a
         tap on the map closes what is open (MapSectionBody's search form
         stops them the same way). */
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {spots.length || terms.length ? (
        <ul
          ref={scrollRef}
          className={styles.mapSearchSuggestionList}
          role="list"
          aria-label={locale === 'en' ? 'Suggestions' : 'Vorschläge'}
        >
          {[...exact, ...terms, ...others].map((row) => {
            if ('label' in row) {
              const { label, kind } = row;
              return (
                <li key={kind + ':' + label}>
                  <button
                    type="button"
                    className={styles.mapSearchSuggestion}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onTerm(label)}
                  >
                    <span className={styles.mapSearchSuggestionName}>{label}</span>
                    <span className={styles.mapSearchSuggestionMeta}>{kinds[locale][kind]}</span>
                  </button>
                </li>
              );
            }
            const { spot: r, name } = row;
            const district = r.bezirk?.name ?? r.district ?? null;
            const cuisine = r.cuisineType ? localizedCuisine(r.cuisineType, locale) : null;
            const meta = [district, cuisine].filter(Boolean).join(' · ');
            return (
              <li key={r._id}>
                <button
                  type="button"
                  className={styles.mapSearchSuggestion}
                  /* Keeps the field's focus until the tap has landed: a blur
                     first let iOS drop the keyboard and move the list under
                     the finger. */
                  onPointerEnter={loadMapSheetDetail}
                  onPointerDown={loadMapSheetDetail}
                  onFocus={loadMapSheetDetail}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onPick(r)}
                >
                  <span className={styles.mapSearchSuggestionName}>{name}</span>
                  {meta && <span className={styles.mapSearchSuggestionMeta}>{meta}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p role="status" className={styles.mapSearchSuggestionNone}>
          {locale === 'en' ? 'No spot found' : 'Kein Spot gefunden'}
        </p>
      )}
    </div>
  );
}
