import type { MapRestaurant, OpenStatus } from '@/lib/types';
import { useTranslation } from '@/lib/i18n';
import { getOpenStatus } from '@/lib/map';
import { DAY_LABELS, eveningService, type OpeningCalendar } from '@/lib/map/openingHours';

/** The list shares one Berlin clock between rows. The detail has its own. */
export function useSpotStatus(spot: OpeningCalendar & Pick<MapRestaurant, 'categoryTips'>, now: Date | null): (OpenStatus & { service?: string }) | null {
  const { t, lang } = useTranslation();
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

/** Only replace the regular status during the last half hour before a change. */
export function upcomingChange(status: OpenStatus | null, locale: 'de' | 'en') {
  const minutes = status?.minutesUntilChange;
  if (minutes == null || minutes < 1 || minutes > 30) return null;
  if (locale === 'en') return `${status?.isOpen ? 'Closes' : 'Opens'} in ${minutes} min`;
  return `${status?.isOpen ? 'Schließt' : 'Öffnet'} in ${minutes} Min.`;
}
