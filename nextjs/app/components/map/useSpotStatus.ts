import type { MapRestaurant, OpenStatus } from '@/lib/types';
import { useTranslation } from '@/lib/i18n';
import { getOpenStatus } from '@/lib/map';
import { DAY_LABELS, eveningService, type OpeningCalendar } from '@/lib/map/openingHours';

type Spot = OpeningCalendar & Pick<MapRestaurant, 'categoryTips'>;
type Translation = Pick<ReturnType<typeof useTranslation>, 't' | 'lang'>;

export function useSpotStatus(spot: Spot, now: Date | null) {
  return spotStatus(spot, now, useTranslation());
}

function spotStatus(spot: Spot, now: Date | null, { t, lang }: Translation): (OpenStatus & { service?: string }) | null {
  if (!now || !(spot.openingHours?.length || spot.specialOpeningHours?.length)) return null;
  const status = getOpenStatus(spot, now, {
    open: t('map.open'),
    closed: t('map.closed'),
    opens: t('map.opens'),
    closes: t('map.closes'),
    days: DAY_LABELS[lang === 'de' ? 'de' : 'en'],
  });
  if (!status.isOpen || !spot.categoryTips?.some(tip => tip.eveningWindow)) return status;
  const calendar = eveningService(spot);
  if (calendar === spot) return status;
  const pizza = getOpenStatus(calendar, now);
  const later = pizza.changeAt && !pizza.nextOpenDay;
  const service = lang === 'en'
    ? (pizza.isOpen ? 'Pizza window open' : later ? 'Café open · Pizza tonight' : 'Café only today')
    : (pizza.isOpen ? 'Pizzafenster offen' : later ? 'Café offen · Pizza abends' : 'Heute nur Café');
  return { ...status, service, label: status.label.replace(t('map.open'), service) };
}

/** List rows and search results shown before hydration share the same label. */
export function listStatus(spot: Spot, now: Date | null, translation: Translation) {
  const status = spotStatus(spot, now, translation);
  if (!status) return null;
  const label = status.isOpen
    ? status.service ?? upcomingChange(status, translation.lang) ?? status.label
    : status.label;
  return { isOpen: status.isOpen, label };
}

/** Only replace the regular status during the last half hour before a change. */
export function upcomingChange(status: OpenStatus | null, locale: 'de' | 'en') {
  const minutes = status?.minutesUntilChange;
  if (minutes == null || minutes < 1 || minutes > 30) return null;
  if (locale === 'en') return `${status?.isOpen ? 'Closes' : 'Opens'} in ${minutes} min`;
  return `${status?.isOpen ? 'Schließt' : 'Öffnet'} in ${minutes} Min.`;
}
