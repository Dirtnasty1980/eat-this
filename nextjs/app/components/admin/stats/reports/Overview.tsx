import { useState } from 'react';
import { dayBefore, delta, type StatsSummary, type Delta } from '@/lib/admin/stats.server';
import { dashboardFindings } from '@/lib/admin/dashboardFindings';
import type { ReportKey } from '../../StatsDashboard';
import ReportLink from '../ReportLink';
import { BarRows, Card, LineChart } from '../charts';
import { NUMBER, decimal, percent, shortDay, longDay } from '../format';
import styles from '../../StatsDashboard.module.css';

function Trend({ change }: { change?: Delta | null }) {
  if (!change) return <small>Kein Vergleich</small>;
  if (change.change === null) return <small>Vorher 0</small>;
  const value = change.change;
  return (
    <small className={value > 0 ? styles.deltaUp : value < 0 ? styles.deltaDown : styles.deltaFlat}>
      {value > 0 ? '+' : ''}
      {percent(value)}
    </small>
  );
}

export default function Overview({
  data,
  onOpen,
}: {
  data: StatsSummary;
  onOpen: (key: ReportKey) => void;
}) {
  const [metric, setMetric] = useState<'visitors' | 'pageviews'>('visitors');
  const { range, totals, accounts, live, period, previousDays, days } = data;
  const search = data.search?.ok ? data.search.data : null;
  const findings = dashboardFindings(data);
  const missing = new Set(data.measurement.filter((row) => !row.recorded).map((row) => row.day));
  const measured = missing.size < range.days;
  const latest = data.dayDetails.latest;
  const before = !range.includesToday && accounts?.previous;
  const metrics = [
    {
      label: 'Tagesbesucher',
      value: measured ? totals.visitors : null,
      trend: period?.visitors,
      report: 'days',
    },
    {
      label: 'Seitenaufrufe',
      value: measured ? totals.pageviews : null,
      trend: period?.pageviews,
      report: 'days',
    },
    {
      label: 'Neue Konten',
      value: accounts?.newInWindow,
      trend: accounts && before ? delta(accounts.newInWindow, before.newAccounts) : null,
      report: 'cards',
    },
    {
      label: 'Käufe',
      value: accounts?.purchases.inWindow,
      trend: accounts && before ? delta(accounts.purchases.inWindow, before.purchases) : null,
      report: 'revenue',
    },
  ] as const;
  const metricLabel = metric === 'visitors' ? 'Tagesbesucher' : 'Seitenaufrufe';
  const previous = previousDays.at(-1);
  const link = (report: ReportKey, label: string) => (
    <button type="button" className="et-btn et-btn-sm et-btn-alt" onClick={() => onOpen(report)}>
      {label}
    </button>
  );
  return (
    <>
      <div className={styles.snapshot}>
        {metrics.map((item) => (
          <ReportLink
            report={item.report}
            key={item.label}
            className={styles.metric}
            onOpen={onOpen}
          >
            <span>{item.label}</span>
            <strong>{item.value == null ? '—' : NUMBER.format(item.value)}</strong>
            {range.includesToday ? <small>Vorläufig</small> : <Trend change={item.trend} />}
          </ReportLink>
        ))}
      </div>
      <div className={styles.pulse}>
        {latest && (
          <ReportLink report="day" className={styles.dayLink} onOpen={onOpen}>
            <strong>
              {latest.day === dayBefore(range.today) ? 'Gestern' : shortDay(latest.day)}
            </strong>
            <span>{NUMBER.format(latest.visitors)} Besucher</span>
            <span>{NUMBER.format(latest.pageviews)} Aufrufe</span>
            {latest.people && (
              <>
                <span>
                  {latest.people.newAccounts}{' '}
                  {latest.people.newAccounts === 1 ? 'neues Konto' : 'neue Konten'}
                </span>
                <span>
                  {latest.people.purchases} {latest.people.purchases === 1 ? 'Kauf' : 'Käufe'}
                </span>
              </>
            )}
          </ReportLink>
        )}
        <div className={styles.live}>
          <span className={styles.kpiLabel}>Gerade aktiv</span>
          <strong>{live ? NUMBER.format(live.activeNow) : '—'}</strong>
          {live && (
            <small>
              {live.minutes} Min ·{' '}
              {new Date(live.at).toLocaleTimeString('de-DE', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Europe/Berlin',
              })}
            </small>
          )}
        </div>
      </div>
      {!accounts && <p className={styles.notice}>Konten und Käufe konnten nicht geladen werden.</p>}
      <div className={styles.analysis}>
        <Card
          title={range.days === 1 ? 'Tagesvergleich' : 'Tagesverlauf'}
          tools={
            <select
              className={styles.select}
              aria-label="Kennzahl"
              value={metric}
              onChange={(e) => setMetric(e.target.value as typeof metric)}
            >
              <option value="visitors">Tagesbesucher</option>
              <option value="pageviews">Seitenaufrufe</option>
            </select>
          }
        >
          {range.days === 1 ? (
            <>
              <BarRows
                wrapLabels
                rows={[
                  ...(previous && !previous.missing
                    ? [{ key: previous.day, label: longDay(previous.day), count: previous[metric] }]
                    : []),
                  ...(measured
                    ? [
                        {
                          key: range.start,
                          label:
                            longDay(range.start) + (range.includesToday ? ' · läuft noch' : ''),
                          count: totals[metric],
                        },
                      ]
                    : []),
                ]}
                empty="Keine Messwerte."
              />
              <p className={styles.note}>
                Kein Stundenverlauf. Der Zähler speichert Tageswerte.
                {range.includesToday && ' Heute ist noch unvollständig.'}
              </p>
            </>
          ) : (
            <LineChart
              days={days.map((row) => row.day)}
              series={[
                {
                  label: metricLabel,
                  values: days.map((row) => (missing.has(row.day) ? null : row[metric])),
                },
                ...(period
                  ? [
                      {
                        label: 'Vorperiode',
                        dashed: true,
                        days: previousDays.map((row) => row.day),
                        values: previousDays.map((row) => row[metric]),
                      },
                    ]
                  : []),
              ]}
              openIndex={range.includesToday ? range.days - 1 : null}
            />
          )}
          <p className={styles.note}>
            {totals.visitors > 0 && (
              <b>{decimal(totals.pageviews / totals.visitors)} Aufrufe je Tagesbesucher. </b>
            )}
            Ein Browser kann an mehreren Tagen erneut zählen.
          </p>
        </Card>
        <Card title="Das solltest du prüfen">
          <div className={styles.findings}>
            {findings.map((finding) => (
              <article key={finding.key}>
                <h3>{finding.title}</h3>
                <p>{finding.detail}</p>
                {link(
                  finding.report,
                  {
                    days: 'Seiten ansehen',
                    map: 'Map ansehen',
                    measurement: 'Messung prüfen',
                    search: 'Google-Suche öffnen',
                    vitals: 'Ladezeiten ansehen',
                  }[finding.report]
                )}
              </article>
            ))}
            {!findings.length && (
              <p>
                Kein belastbarer Hinweis. Kleine Stichproben reichen für eine Bewertung oft nicht
                aus.
              </p>
            )}
          </div>
        </Card>
      </div>
      <div className={styles.rankings}>
        <Card
          title="Top-Einstiegsseiten"
          sub="Erste Seite pro Tagesbesucher und Anteil an allen Tagesbesuchern."
        >
          <BarRows
            wrapLabels
            rows={data.entryPaths.slice(0, 5).map((row) => ({
              ...row,
              share: totals.visitors ? percent(row.count / totals.visitors) : '—',
            }))}
            empty="Keine Einstiege gespeichert."
          />
          {link('days', 'Alle Besucher & Seiten')}
        </Card>
        <Card
          title="Google-Klicks"
          sub={
            search
              ? `${NUMBER.format(search.totals.clicks)} Klicks · ${longDay(search.range.start)} – ${longDay(search.range.end)} · Suchbegriffe und Klickraten`
              : 'Google-Suchdaten sind derzeit nicht verfügbar.'
          }
        >
          {search && (
            <BarRows
              wrapLabels
              rows={search.queries
                .filter((row) => row.clicks > 0)
                .slice(0, 5)
                .map((row) => ({ key: row.key, count: row.clicks, share: percent(row.ctr) }))}
              empty="Keine Suchbegriffe mit Klicks ausgewiesen."
            />
          )}
          {link('search', 'Suchbegriffe ansehen')}
        </Card>
      </div>
      <div className={styles.shortcuts}>
        {link('actions', 'Produktaktionen')}
        {link('home', 'Nutzung & Heatmaps')}
        {link('vitals', 'Ladezeiten')}
        {link('measurement', 'Zahlenqualität')}
      </div>
      <p className={styles.notice}>
        Tagesbesucher sind Schätzungen. Google meldet Suchklicks zeitversetzt. Käufe zählen aktuell
        zugeordnete Stripe-Freischaltungen ohne offene Gastkäufe.
        {accounts && (
          <>
            {' '}
            Zugeteilte Starter Packs {accounts.starterPacks.inWindow} · Erste Aufdeckungen{' '}
            {accounts.reveals.inWindow}.
          </>
        )}
      </p>
    </>
  );
}
