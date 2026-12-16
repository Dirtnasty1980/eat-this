import type { StatsSummary } from '@/lib/admin/stats.server';
import { BarRows, Card, Kpi, LineChart } from '../charts';
import { NUMBER, euro, labelFor, decimal } from '../format';
import styles from '../../StatsDashboard.module.css';

/**
 * Was die Packs einbringen. Umsatz aus dem Katalogpreis des gekauften Packs,
 * Käufe aus den Entitlements mit Stripe-Sitzung, Checkouts aus den
 * Versuchen — plus die Pack-Stufe des Trichters.
 */
export default function Revenue({ data }: { data: StatsSummary }) {
  const { accounts } = data;
  if (!accounts) return <p className={styles.notice}>Konten nicht geladen.</p>;

  const packs = data.funnel.stages.find((s) => s.key === 'packs');
  const checkoutRate = data.funnel.rates.find((r) => r.key === 'checkout_purchase');
  const visitRate = data.funnel.rates.find((r) => r.key === 'visit_purchase');
  const perPurchase =
    accounts.purchases.total > 0 && accounts.revenue.totalCents !== null
      ? accounts.revenue.totalCents / accounts.purchases.total
      : null;
  const values = accounts.byDay.map((d) => d.revenueCents);
  const days = accounts.byDay.map((d) => d.day);
  const openIndex = data.today ? days.indexOf(data.today.day) : -1;

  return (
    <>
      <p className={styles.notice}>
        Käufe zählen aktuell zugeordnete Stripe-Freischaltungen. Offene Gastkäufe und entfernte
        Freischaltungen fehlen. Der heutige Listenpreis berücksichtigt keine Rabatte oder früheren
        Preise. Browser-Ereignisse zählen separat und können sich wiederholen.
      </p>
      <div className={styles.kpis}>
        <Kpi
          label="Katalogwert im Zeitraum"
          value={euro(accounts.revenue.inWindowCents)}
          spark={values.every((v) => v !== null) ? values : undefined}
        />
        <Kpi
          label="Katalogwert insgesamt"
          value={euro(accounts.revenue.totalCents)}
          hint="Aktueller Listenpreis · seit Bestehen"
        />
        <Kpi
          label="Käufe"
          value={NUMBER.format(accounts.purchases.inWindow)}
          hint={`${NUMBER.format(accounts.purchases.total)} insgesamt`}
          spark={accounts.byDay.map((d) => d.purchases)}
        />
        <Kpi
          label="Käufer"
          value={NUMBER.format(accounts.people.buyers)}
          hint="Konten mit Kauf · seit Bestehen"
        />
        <Kpi label="Ø Katalogwert je Kauf" value={euro(perPurchase)} hint="Seit Bestehen" />
        <Kpi
          label="Kaufereignisse je 100 Tagesbesucher"
          value={
            visitRate?.rate === null || visitRate === undefined
              ? '—'
              : decimal(visitRate.rate * 100, 2)
          }
          hint="Ereignisse im Zeitraum"
        />
        <Kpi
          label="Kaufereignisse je 100 Checkout-Klicks"
          value={
            checkoutRate?.rate === null || checkoutRate === undefined
              ? '—'
              : decimal(checkoutRate.rate * 100, 1)
          }
          hint={`${NUMBER.format(checkoutRate?.now ?? 0)} Kauf-Ereignisse / ${NUMBER.format(checkoutRate?.base ?? 0)} Starts`}
        />
      </div>

      <Card
        title="Katalogwert je Tag"
        span={2}
        sub="Aus den Entitlements mit Stripe-Sitzung, bewertet zum Katalogpreis."
      >
        {accounts.purchases.inWindow === 0 ? (
          <p className={styles.empty}>Kein Kauf im Zeitraum.</p>
        ) : accounts.revenue.inWindowCents === null ? (
          <p className={styles.empty}>
            Mindestens ein Katalogpreis fehlt. Der Gesamtwert ist unbekannt.
          </p>
        ) : (
          <LineChart
            days={days}
            series={[{ label: 'Katalogwert', values }]}
            openIndex={openIndex >= 0 ? openIndex : null}
            format={(v) => euro(v)}
          />
        )}
      </Card>

      <Card title="Nach Pack" sub="Alle Käufe seit Bestehen.">
        {accounts.purchases.byPack.length === 0 ? (
          <p className={styles.empty}>Noch kein Kauf.</p>
        ) : (
          <div
            className={styles.scroll}
            tabIndex={0}
            role="region"
            aria-label="Tabelle horizontal scrollen"
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Pack</th>
                  <th scope="col">Käufe</th>
                  <th scope="col">Katalogwert</th>
                </tr>
              </thead>
              <tbody>
                {accounts.purchases.byPack.map((p) => (
                  <tr key={p.packId}>
                    <td className={styles.cellKey}>{p.name}</td>
                    <td className={styles.cellNum}>{NUMBER.format(p.count)}</td>
                    <td className={styles.cellNum}>{euro(p.revenueCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Gespeicherte Checkout-Versuche"
        sub="Je Konto und Pack bleibt nur der letzte Versuch gespeichert. Angezeigt werden Datensätze mit Anlagedatum im Zeitraum; frühere Versuche können überschrieben sein. Ein passender Beleg verbindet Konto, Pack und Stripe-Sitzung. Ein fehlender Beleg beweist keinen Abbruch. Gast-Checkouts fehlen hier."
      >
        <BarRows
          rows={[
            { key: 'all', label: 'gespeichert', count: accounts.checkouts.inWindow },
            { key: 'completed', label: 'mit passendem Beleg', count: accounts.checkouts.completed },
            { key: 'open', label: 'ohne passenden Beleg', count: accounts.checkouts.open },
          ]}
          empty="Keine gespeicherten Versuche im Zeitraum."
        />
      </Card>

      {packs && (
        <Card title="Die Pack-Stufe" sub="Ereignisse im Zeitraum, kleine Zahl je 100 Besucher.">
          <BarRows
            rows={packs.steps.map((s) => ({
              key: s.key,
              label: labelFor(s.key),
              count: s.count,
              share: data.totals.visitors > 0 ? NUMBER.format(Math.round(s.share * 100)) : '',
            }))}
            empty="Nichts gezählt."
          />
        </Card>
      )}
    </>
  );
}
