import type { OpeningHourSlot, OpenStatus, SpecialOpeningHours } from '../types';
import { validateSpecialHours } from './specialHoursValidation';

type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const DAY_MAP: Record<string, DayIndex> = {
  su: 0,
  sun: 0,
  sunday: 0,
  so: 0,
  mo: 1,
  mon: 1,
  monday: 1,
  tu: 2,
  tue: 2,
  tuesday: 2,
  di: 2,
  we: 3,
  wed: 3,
  wednesday: 3,
  mi: 3,
  th: 4,
  thu: 4,
  thursday: 4,
  do: 4,
  fr: 5,
  fri: 5,
  friday: 5,
  sa: 6,
  sat: 6,
  saturday: 6,
};

/**
 * Die Tageskürzel, indiziert wie DayIndex (0 = Sonntag). Tragen zwei Sachen:
 * die Tageskürzel in der Öffnungszeiten-Tabelle und den Wochentag im
 * Zustandstext („Geschlossen · Öffnet So 12:00"). Eine Liste für beides —
 * derselbe Tag darf nicht an einer Stelle „So" und an der anderen „Sonntag"
 * heißen.
 */
export const DAY_LABELS = {
  de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
} as const;

/**
 * `days` is free text an editor typed into Sanity ("Mon-Thu", "Mo–So"). Tokens
 * that map to a weekday get the locale's label; anything unrecognised passes
 * through untouched.
 */
export function localizeOpeningDays(days: string | undefined, locale: string): string {
  const lang = locale === 'en' ? 'en' : 'de';
  const labels = DAY_LABELS[lang];
  const raw = (days ?? '').trim();
  if (!raw) return '';
  if (/^(daily|täglich)$/i.test(raw)) return lang === 'en' ? 'Daily' : 'Täglich';
  return raw
    .split(',')
    .map((group) =>
      group
        .trim()
        .split(/\s*[–-]\s*/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const idx = DAY_MAP[part.toLowerCase()];
          return idx === undefined ? part : labels[idx];
        })
        .join('–')
    )
    .filter(Boolean)
    .join(', ');
}

/**
 * A slot that names a rest day rather than a time range. Editors type this in
 * either language, hence the three spellings.
 */
export function isClosedSlot(hours: string | undefined): boolean {
  return /closed|ruhetag|geschlossen/i.test(hours ?? '');
}

/** Zeitspannen mit beidseitigem Abstand zum Halbgeviertstrich. */
export function withDash(hours: string): string {
  return hours.replace(/(\d)\s*[-–]\s*(\d)/g, '$1 – $2');
}

export function localizeOpeningHours(hours: string | undefined, locale: string): string {
  const lang = locale === 'en' ? 'en' : 'de';
  const raw = (hours ?? '').trim();
  if (!raw) return '';
  if (isClosedSlot(raw)) return lang === 'en' ? 'closed' : 'geschlossen';
  if (
    /^24\s*(stunden?|hours?|h)?\s*(geöffnet|offen|open)?$|^24\/7$/i.test(raw.replace(/\s+/g, ' '))
  ) {
    return lang === 'en' ? 'Open 24 hours' : '24 Stunden geöffnet';
  }
  // Split shifts arrive unspaced ("12:00-14:30,15:30-21:00") and run together
  // at the size this column is set in.
  return raw.replace(/,\s*/g, ', ');
}

function parseDays(str: string): DayIndex[] {
  if (/daily|täglich/i.test(str)) return [0, 1, 2, 3, 4, 5, 6];
  const result: DayIndex[] = [];
  for (const group of str.split(',')) {
    const parts = group
      .trim()
      .split(/[–\-]/)
      .map((s) => s.trim().toLowerCase());
    if (parts.length === 2) {
      const start = DAY_MAP[parts[0]];
      const end = DAY_MAP[parts[1]];
      if (start !== undefined && end !== undefined) {
        if (start <= end) {
          for (let d = start; d <= end; d++) result.push(d as DayIndex);
        } else {
          for (let d = start; d <= 6; d++) result.push(d as DayIndex);
          for (let d = 0; d <= end; d++) result.push(d as DayIndex);
        }
      }
    } else {
      const d = DAY_MAP[parts[0]];
      if (d !== undefined) result.push(d);
    }
  }
  return result;
}

/** Does this slot's `days` name the weekday (0 = Sunday)? The detail marks
 *  today's row with it. */
export function slotCoversDay(days: string | undefined, day: number): boolean {
  return parseDays(days ?? '').some((d) => d === day);
}

/**
 * All time ranges in one slot: editors type split shifts as one string
 * ("12:00-15:00,18:00-23:00"). Returns [] for rest days and unparseable text.
 */
function parseTimeRanges(str: string): { open: number; close: number }[] {
  if (isClosedSlot(str)) return [];
  const compact = str.toLowerCase().replace(/\s/g, '');
  if (/24(?:stunden?)?(?:geöffnet|offen)|24\/7/.test(compact)) {
    return [{ open: 0, close: 24 * 60 }];
  }
  return [...str.matchAll(/(\d{1,2}):(\d{2})[–\-](\d{1,2}):(\d{2})/g)].map((m) => ({
    open: parseInt(m[1]) * 60 + parseInt(m[2]),
    close: parseInt(m[3]) * 60 + parseInt(m[4]),
  }));
}

// Retain whole published evening shifts, including dated overrides. A continuous
// day does not establish a separate kitchen opening time.
export function eveningService<T extends OpeningCalendar>(spot: T): T {
  const eveningStart = 17 * 60;
  const hasSeparateShift = spot.openingHours?.some(slot => {
    const ranges = parseTimeRanges(slot.hours);
    return ranges.length > 1 && ranges.some(range => range.open >= eveningStart);
  });
  if (!hasSeparateShift) return spot;
  const evening = <S extends { hours: string }>(slot: S) => {
    const hours = parseTimeRanges(slot.hours).filter(range => range.open >= eveningStart)
      .map(range => fmt(range.open) + '–' + fmt(range.close)).join(', ');
    return { ...slot, hours: hours || 'closed' };
  };
  return {
    ...spot,
    openingHours: spot.openingHours?.map(evening),
    specialOpeningHours: exceptions(spot).map(evening),
  };
}

function fmt(totalMins: number): string {
  return `${String(Math.floor(totalMins / 60)).padStart(2, '0')}:${String(totalMins % 60).padStart(2, '0')}`;
}

interface OpenStatusLabels {
  open?: string;
  closed?: string;
  opens?: string;
  closes?: string;
  unitH?: string;
  unitMin?: string;
  /** Tageskürzel, 0 = Sonntag — siehe DAY_LABELS. */
  days?: readonly string[];
}

// schema.org dayOfWeek names, indexed to match DayIndex (0 = Sunday).
const SCHEMA_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

interface OpeningHoursSpecification {
  '@type': 'OpeningHoursSpecification';
  dayOfWeek: string[];
  opens: string;
  closes: string;
}

/**
 * Maps the free-text opening-hours slots into schema.org
 * OpeningHoursSpecification entries for the Restaurant JSON-LD — reusing the
 * same `parseDays` / `parseTimeRanges` the live "open now" badge relies on, so
 * the structured data can never drift from what the site shows. Unparseable or
 * closed slots (no time range) are dropped; an empty result means "emit no
 * openingHoursSpecification at all" rather than a misleading partial one.
 * Overnight slots keep opens > closes, which schema.org permits.
 */
export function buildOpeningHoursSpec(
  openingHours: OpeningHourSlot[]
): OpeningHoursSpecification[] {
  const specs: OpeningHoursSpecification[] = [];
  for (const slot of openingHours) {
    const days = parseDays(slot.days);
    if (days.length === 0) continue;
    for (const range of parseTimeRanges(slot.hours)) {
      specs.push({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: days.map((d) => SCHEMA_DAYS[d]),
        opens: fmt(range.open),
        closes: fmt(range.close),
      });
    }
  }
  return specs;
}

/**
 * Eine Date, deren lokale Zugriffe (getDay/getHours/…) die Berliner Wanduhr
 * zeigen, unabhängig von der Zone des Prozesses oder Geräts: der Zustand eines
 * Berliner Ladens folgt der Uhr an seiner Tür. Hier, damit Remy-Retrieval und
 * Map-Detail dieselbe Rechnung nutzen.
 */
/**
 * Die sichtbaren Wörter des Offen-Zustands für alles ohne next-intl-Kontext
 * (die Remy-Retrieval auf dem Server). `openingHours.labels.test.ts` hält sie
 * mit `lib/i18n/translations.ts` synchron.
 */
export const OPEN_STATUS_LABELS = {
  de: { open: 'Geöffnet', closed: 'Geschlossen', opens: 'Öffnet', closes: 'Schließt' },
  en: { open: 'Open', closed: 'Closed', opens: 'Opens', closes: 'Closes' },
} as const;

const berlinClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hour12: false,
});

export function berlinNow(base: Date = new Date()): Date {
  const parts = berlinClock.formatToParts(base);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'));
}

export type OpeningCalendar = {
  openingHours?: OpeningHourSlot[] | null;
  specialOpeningHours?: SpecialOpeningHours[] | null;
  isClosed?: boolean;
  isOpen?: boolean;
};

// Offset in Berliner Kalendertagen, auch beim Wechsel der Sommerzeit.
export function dateKey(now: Date, offset = 0): string {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset))
    .toISOString()
    .slice(0, 10);
}

function exceptions(calendar: OpeningCalendar): SpecialOpeningHours[] {
  const items = calendar.specialOpeningHours;
  if (calendar.isClosed || calendar.isOpen === false || !items?.length) return [];
  return validateSpecialHours(items) === true ? items : [];
}

function onDate(items: SpecialOpeningHours[], date: string) {
  return items.find((item) => item.from <= date && date <= (item.through ?? item.from));
}

// Ein abweichender Tag ersetzt auch den Überhang der normalen Vorabend-Schicht.
// Eine datierte Nachtschicht läuft bis zum Ende, außer am Schließtag.
function cutsNight(start?: SpecialOpeningHours, end?: SpecialOpeningHours) {
  return !!end && (!start || end.hours === 'closed');
}

function visibleExceptions(calendar: OpeningCalendar, now: Date | null) {
  const items = exceptions(calendar);
  if (!items.length) return { days: [], active: undefined };
  const date = now && dateKey(now);
  const today = date ? onDate(items, date) : undefined;
  const previous = now && onDate(items, dateKey(now, -1));
  const carried =
    now &&
    previous &&
    !cutsNight(previous, today) &&
    parseTimeRanges(previous.hours).some(
      ({ open, close }) => close <= open && now.getHours() * 60 + now.getMinutes() < close
    );
  const active = carried ? previous : today;
  const days = items
    .filter((item) => item === active || !date || (item.through ?? item.from) >= date)
    .sort((a, b) => a.from.localeCompare(b.from));
  return { days, active };
}

interface OpeningRow {
  label: string;
  throughLabel?: string;
  hours: string;
  isToday: boolean;
}

export function openingRows(calendar: OpeningCalendar, locale: string, now: Date | null): OpeningRow[] {
  const { days, active } = visibleExceptions(calendar, now);
  const format = (date: string) => (locale === 'de' ? date.split('-').reverse().join('.') : date);
  return [
    ...days.map((item) => ({
      label: format(item.from),
      throughLabel: item.through && item.through !== item.from ? format(item.through) : undefined,
      hours: item.hours,
      isToday: item === active,
    })),
    ...(calendar.openingHours ?? []).map((slot) => ({
      label: localizeOpeningDays(slot.days, locale),
      hours: slot.hours,
      isToday: !active && !!now && slotCoversDay(slot.days, now.getDay()),
    })),
  ];
}

export function specialHoursSpec(calendar: OpeningCalendar, now: Date) {
  return visibleExceptions(calendar, now).days.flatMap((item) => {
    const ranges = item.hours === 'closed' ? [{ open: 0, close: 0 }] : parseTimeRanges(item.hours);
    return ranges.map((range) => ({
      '@type': 'OpeningHoursSpecification',
      validFrom: item.from,
      validThrough: item.through ?? item.from,
      opens: fmt(range.open),
      closes: fmt(range.close),
    }));
  });
}

// Many spots share the same weekday and time strings. Keep the parsed
// values bounded even on a long-lived server instance.
function cachedParser<T>(parse: (raw: string) => T[]) {
  const values = new Map<string, T[]>();
  return (raw: string) => {
    const hit = values.get(raw);
    if (hit) return hit;
    const result = parse(raw);
    if (values.size >= 512) values.clear();
    values.set(raw, result);
    return result;
  };
}

const weekdays = cachedParser(parseDays);
const shifts = cachedParser(parseTimeRanges);

function scheduleAt(calendar: OpeningCalendar, now: Date) {
  if (calendar.isClosed || calendar.isOpen === false) return null;
  const openingHours = calendar.openingHours ?? [];
  const special = exceptions(calendar);
  if (!openingHours.length && !special.length) return null;
  const today = now.getDay();
  const currentMin = now.getHours() * 60 + now.getMinutes();
  const at = (offset: number) =>
    special.length ? onDate(special, dateKey(now, offset)) : undefined;
  const rangesOn = (offset: number, exception: SpecialOpeningHours | undefined) => {
    if (exception) return shifts(exception.hours);
    const day = (today + offset + 7) % 7;
    return openingHours.flatMap((slot) =>
      weekdays(slot.days ?? '').includes(day as DayIndex) ? shifts(slot.hours) : []
    );
  };

  const current = at(0);
  const previous = at(-1);
  const todaysRanges = rangesOn(0, current);
  return { today, currentMin, at, rangesOn, current, previous, todaysRanges };
}

function activeShift(schedule: NonNullable<ReturnType<typeof scheduleAt>>) {
  const { currentMin, current, previous, at, rangesOn, todaysRanges } = schedule;
  const opened = (open: number, close: number, left: number) => ({ open, close, left });
  for (const { open, close } of todaysRanges) {
    if (currentMin < open) continue;
    if (close > open) {
      if (currentMin < close) return opened(open, close, close - currentMin);
    } else {
      const end = cutsNight(current, at(1)) ? 0 : close;
      return opened(open, end, 1440 - currentMin + end);
    }
  }
  if (!cutsNight(previous, current)) {
    for (const { open, close } of rangesOn(-1, previous)) {
      if (close <= open && currentMin < close) return opened(open, close, close - currentMin);
    }
  }

  return null;
}

export function visitWindow(calendar: OpeningCalendar, at: Date) {
  const schedule = scheduleAt(calendar, at);
  if (!schedule) return calendar.isClosed || calendar.isOpen === false ? 'closed' : null;
  const shift = activeShift(schedule);
  return shift ? fmt(shift.open) + ' – ' + fmt(shift.close) : 'closed';
}

/** Sorting and filters only need the current shift, never a forecast or label. */
export function isOpenAt(calendar: OpeningCalendar, now: Date): boolean {
  const schedule = scheduleAt(calendar, now);
  return !!schedule && !!activeShift(schedule);
}

export function getOpenStatus(calendar: OpeningCalendar, now: Date, l: OpenStatusLabels = {}): OpenStatus {
  const L = {
    open: l.open ?? 'Open',
    closed: l.closed ?? 'Closed',
    opens: l.opens ?? 'Opens',
    closes: l.closes ?? 'Closes',
    unitH: l.unitH ?? 'h',
    unitMin: l.unitMin ?? 'min',
    days: l.days ?? DAY_LABELS.en,
  };
  const closed: OpenStatus = {
    isOpen: false,
    label: L.closed,
    minutesUntilChange: null,
    changeAt: null,
    nextOpenDay: null,
  };
  const schedule = scheduleAt(calendar, now);
  if (!schedule) return closed;
  const shift = activeShift(schedule);
  if (shift) {
    const changeAt = fmt(shift.close);
    return {
      isOpen: true,
      label: `${L.open} · ${L.closes} ${changeAt}`,
      minutesUntilChange: shift.left,
      changeAt,
      nextOpenDay: null,
    };
  }
  const { today, currentMin, at, rangesOn, todaysRanges } = schedule;
  // Nur die nächsten sieben Kalendertage haben ein eindeutiges Wochentagslabel.
  let next: { dayOffset: number; openMin: number } | null = null;
  for (let offset = 0; offset < 7 && !next; offset++) {
    for (const range of offset === 0 ? todaysRanges : rangesOn(offset, at(offset))) {
      if (offset === 0 && range.open <= currentMin) continue;
      if (!next || range.open < next.openMin) next = { dayOffset: offset, openMin: range.open };
    }
  }
  if (!next) return closed;

  const minutesUntil = next.dayOffset * 24 * 60 + next.openMin - currentMin;
  const openAt = fmt(next.openMin);
  // Eine nackte Uhrzeit liest sich als „gleich": „Geschlossen · Öffnet 12:00"
  // hieß an einem Ruhetag den Sonntag um zwölf, nicht heute. Ab dem ersten Tag
  // Abstand nennt das Label den Tag mit.
  const nextOpenDay = next.dayOffset === 0 ? null : (L.days[(today + next.dayOffset) % 7] ?? null);

  return {
    isOpen: false,
    label: `${L.closed} · ${L.opens} ${nextOpenDay ? `${nextOpenDay} ` : ''}${openAt}`,
    minutesUntilChange: minutesUntil,
    changeAt: openAt,
    nextOpenDay,
  };
}
