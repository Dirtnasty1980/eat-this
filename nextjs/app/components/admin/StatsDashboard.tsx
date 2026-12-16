'use client';

import { BRAND_WORDMARK } from '@/lib/constants';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth';
import { auth } from '@/lib/firebase/config';
import type { StatsSummary } from '@/lib/admin/stats.server';
import { hasNoCountCookie, NO_COUNT_COOKIE } from '@/lib/analytics/noCount';
import { dayBefore, daysBetween, sinceDay } from '@/lib/admin/stats.server';
import { NUMBER, longDay, shortDay } from './stats/format';
import ReportLink from './stats/ReportLink';
import Overview from './stats/reports/Overview';
import Search from './stats/reports/Search';
import Acquisition from './stats/reports/Acquisition';
import Insights from './stats/reports/Insights';
import { Visitors, AccountsReport, MeasurementReport } from './stats/reports/ReportGroups';
import styles from './StatsDashboard.module.css';
import { ThemeSwitch } from '../ThemeSwitch';

function OrderStatus() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (!auth.currentUser || busy) return;
    setBusy(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('/api/admin/stats?only=orders', {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error();
      const { pendingGuest, open, unsent } = await response.json();
      setMessage(
        pendingGuest +
          ' nicht zugeordnete Gastkäufe · ' +
          open +
          ' offene Widerrufe · ' +
          unsent +
          ' ausstehende Widerrufsbestätigungen'
      );
    } catch {
      setMessage('Bestellstatus derzeit nicht verfügbar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.notice}>
      <button type="button" className="et-btn et-btn-sm" disabled={busy} onClick={refresh}>
        Offene Bestellungen prüfen
      </button>
      <p role="status">{message}</p>
    </div>
  );
}

/** Besucher, Herkunft und Nutzung mit getrennten Quellen und Messgrenzen.
 * Detailberichte für Keywords und Heatmaps werden erst bei Bedarf geladen. */

export type ReportKey =
  | 'overview'
  | 'days'
  | 'cards'
  | 'search'
  | 'acquisition'
  | 'home'
  | 'measurement'
  | 'day'
  | 'revenue'
  | 'map'
  | 'actions'
  | 'vitals';

interface Report {
  key: ReportKey;
  label: string;
  sub: string;
}

const REPORTS: Report[] = [
  {
    key: 'overview',
    label: 'Übersicht',
    sub: 'Besucher, Entwicklung und die wichtigsten Prüfhinweise',
  },
  {
    key: 'days',
    label: 'Besucher & Seiten',
    sub: 'Alle Einstiege und Aufrufe; einzelne Tage im Detail',
  },
  {
    key: 'search',
    label: 'Google-Suche',
    sub: 'Suchbegriffe nach Tagen und Wochen, Klicks und Zielseiten',
  },
  {
    key: 'acquisition',
    label: 'Kanäle',
    sub: 'Woher Tagesbesucher kommen und welche Herkunft noch fehlt',
  },
  {
    key: 'home',
    label: 'Nutzung & Heatmaps',
    sub: 'Artikel, Magazin, Map und Startseite: Was wird gesehen und genutzt?',
  },
  {
    key: 'cards',
    label: 'Konten & Käufe',
    sub: 'Bestätigte Konten, Starter Packs, Aufdeckungen und Käufe',
  },
  {
    key: 'measurement',
    label: 'Messung',
    sub: 'Zahlenabgleich, Messgrenzen und technische Details',
  },
];

const PARENT: Partial<Record<ReportKey, ReportKey>> = {
  day: 'days',
  revenue: 'cards',
  map: 'home',
  actions: 'measurement',
  vitals: 'measurement',
};

const PRESETS = [0, 1, 7, 28, 90, 365] as const;

type RangeChoice =
  | { kind: 'today' }
  | { kind: 'preset'; days: number }
  | { kind: 'custom'; from: string; to: string };

function queryOf(range: RangeChoice): string {
  if (range.kind === 'today') return 'today=1';
  return range.kind === 'preset'
    ? `days=${range.days}`
    : `from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`;
}

/** Wie oft „Gerade aktiv" nachgefragt wird. */
const LIVE_REFRESH_MS = 60_000;
const BERLIN_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function readHash(): ReportKey {
  if (typeof window === 'undefined') return 'overview';
  const key = window.location.hash.replace('#', '');
  return REPORTS.some((r) => r.key === key) || Object.hasOwn(PARENT, key)
    ? (key as ReportKey)
    : 'overview';
}

export default function StatsDashboard() {
  const { user, loading: authLoading } = useAuth();
  const [report, setReport] = useState<ReportKey>('overview');
  const [menu, setMenu] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const custom = useRef<HTMLDetailsElement>(null);
  const [range, setRangeChoice] = useState<RangeChoice>({ kind: 'preset', days: 7 });
  const [draft, setDraft] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [data, setData] = useState<StatsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  useEffect(() => {
    setReport(readHash());
    const onHash = () => {
      setMenu(false);
      setReport(readHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const open = useCallback((key: ReportKey) => {
    setReport(key);
    setMenu(false);
    if (window.location.hash !== `#${key}`) window.history.pushState(null, '', `#${key}`);
    title.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);

  const load = useCallback(async (current: RangeChoice) => {
    if (!auth.currentUser) return;
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch(`/api/admin/stats?${queryOf(current)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (id !== requestId.current) return;
      if (response.status === 404) {
        // Die Route antwortet Nicht-Admins bewusst mit 404. Hier heißt das
        // nicht „weg", sondern „nicht für dieses Konto".
        setError('Dieses Konto hat keinen Zugriff auf die Zahlen.');
        setData(null);
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = (await response.json()) as StatsSummary;
      if (id !== requestId.current) return;
      setData(result);
      setLoadedAt(new Date());
    } catch (cause) {
      if (id !== requestId.current) return;
      setError(`Die Zahlen ließen sich nicht laden: ${(cause as Error).message}`);
      setData(null);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    void load(range);
  }, [authLoading, user, range, load]);

  // „Gerade aktiv" altert in Minuten, der Rest in Stunden: nur die eine Zahl
  // wird jede Minute nachgefragt, und nur, solange der Tab sichtbar ist.
  const hasData = data !== null;
  useEffect(() => {
    if (!user || !hasData || !loadedAt || loading) return;
    let cancelled = false;
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || !auth.currentUser) return;
      // Ein über Nacht offener Tab soll am Morgen den neuen Vortag zeigen.
      if (BERLIN_DATE.format(loadedAt) !== BERLIN_DATE.format(new Date())) {
        await load(range);
        return;
      }
      try {
        const token = await auth.currentUser.getIdToken();
        const response = await fetch('/api/admin/stats?only=live', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const { live } = (await response.json()) as Pick<StatsSummary, 'live'>;
        if (cancelled) return;
        setData((current) => (current ? { ...current, live } : current));
      } catch {
        // Die letzte Zahl bleibt stehen; ihr „Stand" zeigt, wie alt sie ist.
      }
    };
    const timer = window.setInterval(() => void refresh(), LIVE_REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [user, hasData, loadedAt, loading, load, range]);

  const current = useMemo(
    () => REPORTS.find((r) => r.key === (PARENT[report] ?? report)) ?? REPORTS[0],
    [report]
  );

  if (authLoading) return null;

  if (!user) {
    return (
      <main className={styles.gate} data-page="admin">
        <p className={styles.notice}>Zum Ansehen der Zahlen bitte anmelden.</p>
      </main>
    );
  }

  const rangeError =
    draft.from &&
    draft.to &&
    (draft.from > draft.to
      ? 'Das Startdatum liegt nach dem Enddatum.'
      : data && draft.to > data.range.today
        ? 'Das Enddatum liegt in der Zukunft.'
        : daysBetween(draft.from, draft.to) > 365
          ? 'Bitte höchstens 365 Tage wählen.'
          : '');
  const applyCustom = () => {
    if (!draft.from || !draft.to || rangeError) return;
    setRangeChoice({ kind: 'custom', from: draft.from, to: draft.to });
    if (custom.current) custom.current.open = false;
  };

  return (
    <div className={styles.app} data-page="admin">
      <aside
        className={styles.side}
        data-open={menu}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && menu) {
            setMenu(false);
            menuToggle.current?.focus();
          }
        }}
      >
        {/* Der Weg zurück auf die Seite: dieselbe Wortmarke, die im Burger
            zur Startseite führt. Die Stats-Seite hat sonst keine Leiste. */}
        <Link href="/" className={styles.home} aria-label="Eat This — Startseite">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img {...BRAND_WORDMARK} alt="Eat This" />
        </Link>
        <h1 className={styles.brand}>Stats</h1>
        <div className={styles.themeControls}>
          <ThemeSwitch de />
        </div>
        <button
          type="button"
          ref={menuToggle}
          className={`et-btn et-btn-sm et-btn-alt ${styles.menuToggle}`}
          aria-controls="stats-reports"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          Berichte
        </button>
        <nav id="stats-reports" className={styles.nav} aria-label="Berichte">
          {REPORTS.map((r) => (
            <ReportLink
              report={r.key}
              key={r.key}
              className={r.key === current.key ? styles.navItemOn : styles.navItem}
              current={r.key === current.key}
              onOpen={open}
            >
              {r.label}
            </ReportLink>
          ))}
        </nav>
        <div className={styles.sideFoot}>
          <NoCountToggle />
        </div>
      </aside>

      <main className={styles.main}>
        <header className={styles.topbar}>
          <div>
            <h2 className={styles.title} ref={title} tabIndex={-1}>
              {current.label}
            </h2>
            {report !== 'overview' && <p className={styles.titleSub}>{current.sub}</p>}
          </div>
          <button
            type="button"
            className="et-btn et-btn-sm et-btn-alt"
            onClick={() => void load(range)}
            disabled={loading}
          >
            {loading ? 'Lädt …' : 'Aktualisieren'}
          </button>
          <div className={styles.controls}>
            <div className={styles.seg} role="group" aria-label="Zeitraum">
              {PRESETS.map((days) => {
                const on =
                  days === 0
                    ? range.kind === 'today'
                    : range.kind === 'preset' && range.days === days;
                return (
                  <button
                    key={days}
                    type="button"
                    className={on ? styles.segBtnOn : styles.segBtn}
                    aria-pressed={on}
                    onClick={() => {
                      if (custom.current) custom.current.open = false;
                      setRangeChoice(days === 0 ? { kind: 'today' } : { kind: 'preset', days });
                    }}
                  >
                    {days === 0
                      ? 'Heute'
                      : days === 1
                        ? 'Gestern'
                        : days === 365
                          ? '1 Jahr'
                          : `${days} Tage`}
                  </button>
                );
              })}
            </div>
            <details className={styles.customRange} ref={custom}>
              <summary className={range.kind === 'custom' ? styles.segBtnOn : styles.segBtn}>
                Eigener Zeitraum
              </summary>
              <div>
                <input
                  type="date"
                  className={styles.dateInput}
                  aria-label="Von"
                  value={draft.from}
                  max={draft.to || undefined}
                  onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
                />
                <input
                  type="date"
                  className={styles.dateInput}
                  aria-label="Bis"
                  value={draft.to}
                  min={draft.from || undefined}
                  max={data?.range.today}
                  onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
                />
                <button
                  type="button"
                  className={`et-btn et-btn-sm${range.kind === 'custom' ? '' : ' et-btn-alt'}`}
                  onClick={applyCustom}
                  disabled={!draft.from || !draft.to || Boolean(rangeError)}
                >
                  Anwenden
                </button>
                {rangeError && <p role="alert">{rangeError}</p>}
              </div>
            </details>
          </div>
          {data && (
            <p className={styles.meta}>
              {data.range.days > 1 && <>{longDay(data.range.start)} – </>}
              {longDay(data.range.end)} · {NUMBER.format(data.range.days)}{' '}
              {data.range.days === 1 ? 'Kalendertag' : 'Kalendertage'}
              {data.range.includesToday ? (
                ' · heute unvollständig'
              ) : data.period ? (
                <>
                  {' '}
                  ·{' '}
                  <span>
                    Vergleich{' '}
                    {data.range.days > 1 && (
                      <>{shortDay(sinceDay(data.range.days * 2, data.range.end))}–</>
                    )}
                    {shortDay(dayBefore(data.range.start))}
                  </span>
                </>
              ) : (
                ' · Besuchervergleich unvollständig'
              )}
              {loadedAt && (
                <>
                  {' '}
                  · Stand Berlin{' '}
                  {loadedAt.toLocaleTimeString('de-DE', {
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'Europe/Berlin',
                  })}
                </>
              )}
            </p>
          )}
        </header>

        <div className={loading && data ? styles.stale : undefined} aria-busy={loading}>
          {loading && data && (
            <p className={styles.notice} role="status">
              Der neue Zeitraum wird geladen. Bis dahin siehst du die bisherigen Zahlen.
            </p>
          )}
          <div className={styles.grid}>
            {data && data.measurement.some((day) => !day.recorded) && (
              <p className={styles.notice} role="status">
                Besuchsdaten für {data.measurement.filter((day) => day.recorded).length} von{' '}
                {data.range.days} Tagen. Fehlende Tage können auch Tage ohne Traffic sein. Summen
                enthalten nur gemessene Werte.
              </p>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            {loading && !data && (
              <p className={styles.notice} role="status">
                Wird geladen …
              </p>
            )}
            {data && (
              <ReportBody
                report={report}
                data={data}
                refreshKey={loadedAt?.getTime() ?? 0}
                onOpen={open}
                onDay={(day) =>
                  setRangeChoice(
                    day === data.range.today
                      ? { kind: 'today' }
                      : { kind: 'custom', from: day, to: day }
                  )
                }
              />
            )}
            {data && (report === 'overview' || current.key === 'cards') && (
              <OrderStatus key={user.uid} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function ReportBody({
  report,
  data,
  onOpen,
  onDay,
  refreshKey,
}: {
  refreshKey: number;
  report: ReportKey;
  data: StatsSummary;
  onOpen: (key: ReportKey) => void;
  onDay: (day: string) => void;
}) {
  switch (report) {
    case 'day':
    case 'days':
      return (
        <Visitors
          key={report}
          initial={report === 'day' ? 'day' : 'pages'}
          data={data}
          onDay={onDay}
        />
      );
    case 'revenue':
    case 'cards':
      return (
        <AccountsReport
          key={report}
          initial={report === 'revenue' ? 'revenue' : 'accounts'}
          data={data}
        />
      );
    case 'search':
      return <Search data={data} />;
    case 'acquisition':
      return <Acquisition data={data} />;
    case 'map':
    case 'home':
      return (
        <Insights
          key={report}
          initial={report === 'map' ? 'map' : 'article'}
          data={data}
          refreshKey={refreshKey}
        />
      );
    case 'actions':
    case 'vitals':
    case 'measurement':
      return (
        <MeasurementReport
          key={report}
          initial={report === 'measurement' ? 'quality' : report}
          data={data}
        />
      );
    default:
      return <Overview data={data} onOpen={onOpen} />;
  }
}
/**
 * Der eigene Browser gehört nicht in die Zahlen. Das Cookie liest die
 * Zähl-Route wie GPC; gesetzt wird es nur hier, auf Knopfdruck — der Zähler
 * selbst bleibt speicherfrei (lib/analytics/noCount.ts).
 */
function NoCountToggle() {
  const [off, setOff] = useState<boolean | null>(null);
  useEffect(() => {
    setOff(hasNoCountCookie(document.cookie));
  }, []);
  if (off === null) return null;
  const toggle = () => {
    // Kein `Secure`: localhost ist http und verschluckt das Cookie sonst still.
    document.cookie = off
      ? `${NO_COUNT_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`
      : `${NO_COUNT_COOKIE}=1; Max-Age=31536000; Path=/; SameSite=Lax`;
    setOff(!off);
  };
  return (
    <p>
      {off
        ? 'Dieser Browser wird nicht mitgezählt.'
        : 'Eigene Aufrufe können die Zahlen beeinflussen.'}{' '}
      <button
        type="button"
        className={`et-btn et-btn-sm et-btn-alt ${styles.optOutButton}`}
        onClick={toggle}
      >
        {off ? 'Wieder mitzählen' : 'Nicht mitzählen'}
      </button>
    </p>
  );
}
