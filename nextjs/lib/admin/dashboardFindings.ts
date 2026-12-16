import { FULL_DAY_FIELDS_SINCE, type StatsSummary } from './stats.server';
import { VITAL_PAGE_LABELS } from '@/lib/analytics/webVitals';
import { totalInsights } from '@/lib/analytics/engagement';
function shortDay(day: string) {
  return `${day.slice(8)}.${day.slice(5, 7)}.`;
}
interface DashboardFinding {
  key: string;
  title: string;
  detail: string;
  report: 'days' | 'search' | 'map' | 'measurement' | 'vitals';
}
/** Prüfhinweise mit sichtbarer Datenbasis. Kleine Stichproben bekommen keine Alarmbewertung. */
export function dashboardFindings(data: StatsSummary): DashboardFinding[] {
  const result: DashboardFinding[] = [];
  const mismatches = data.measurement.filter(
    (day) =>
      day.recorded &&
      day.day >= FULL_DAY_FIELDS_SINCE &&
      (day.entries !== day.visitors || day.views !== day.pageviews)
  );
  if (mismatches.length)
    result.push({
      key: 'measurement',
      title: 'Zählerabgleich prüfen',
      detail: `An ${mismatches.length} Tagen stimmen Gesamtzahl und gespeicherte Aufschlüsselung nicht überein. Diese Daten zuerst prüfen.`,
      report: 'measurement',
    });
  const gaps = data.measurement.filter((day) => !day.recorded && day.day !== data.range.today);
  if (gaps.length)
    result.push({
      key: 'gaps',
      title: 'Tageswerte fehlen',
      detail: `${gaps.length} Tage ohne Besuchszähler. Prüfe unter Messung, ob auch die anderen Quellen an diesen Tagen ausfallen.`,
      report: 'measurement',
    });
  const loss = data.search?.ok
    ? data.search.data.movers.falling.find((row) => row.clicksBefore >= 5 && row.diff <= -3)
    : null;
  if (loss)
    result.push({
      key: 'search',
      title: `Weniger Google-Klicks: ${loss.key}`,
      detail: `${loss.clicks} statt ${loss.clicksBefore} Klicks im gleich langen Suchzeitraum. Prüfe Zielseite, Suchintention und Suchvorschau; die Ursache ist daraus noch nicht bekannt.`,
      report: 'search',
    });
  const opportunity = data.search?.ok ? data.search.data.opportunities[0] : null;
  const searchRange = data.search?.ok
    ? `${shortDay(data.search.data.range.start)}–${shortDay(data.search.data.range.end)}`
    : '';
  if (!loss && opportunity && opportunity.impressions >= 100)
    result.push({
      key: 'opportunity',
      title: `Suchvorschau prüfen · ${opportunity.key}`,
      detail: `${opportunity.clicks} ${opportunity.clicks === 1 ? 'Klick' : 'Klicks'} bei ${opportunity.impressions} Impressionen auf Ø Position ${opportunity.position.toFixed(1).replace('.', ',')}. Zeitraum ${searchRange} Vergleiche Titel und Einstieg der Zielseite mit der Suchanfrage.`,
      report: 'search',
    });
  const map = totalInsights(data.engagement.surfaces.map);
  if (map.view >= 20 && map.spot <= map.view && map.spot / map.view < 0.25)
    result.push({
      key: 'map',
      title: 'Wenige Map-Aufrufe mit Spot-Öffnung',
      detail: `Bei ${map.view} gemessenen Map-Aufrufen wurde ${map.spot}-mal mindestens ein Spot geöffnet. Prüfe Suche, Filter und Einstieg. Die Zahlen beziehen sich auf Aufrufe, nicht auf unterschiedliche Menschen.`,
      report: 'map',
    });
  const { phone, desktop } = data.engagement.surfaces.map;
  if (
    phone.view >= 20 &&
    desktop.view >= 20 &&
    phone.spot <= phone.view &&
    desktop.spot <= desktop.view &&
    Math.abs(phone.spot / phone.view - desktop.spot / desktop.view) >= 0.2 &&
    !result.some((item) => item.key === 'map')
  ) {
    result.push({
      key: 'map-devices',
      title: 'Map nach Bildschirmbreite prüfen',
      detail: `Spot geöffnet bei ${phone.spot} von ${phone.view} schmalen und ${desktop.spot} von ${desktop.view} breiten Map-Aufrufen. Vergleiche Liste und Marker. Auch die Besuchsquellen können sich unterscheiden.`,
      report: 'map',
    });
  }
  const slow = data.vitals.rows.find(
    (row) => row.metrics.LCP.count >= 20 && (row.metrics.LCP.p75 ?? 0) > 2500
  );
  if (slow)
    result.push({
      key: 'loading',
      title: `Ladezeit prüfen · ${VITAL_PAGE_LABELS[slow.page]}`,
      detail: `${slow.device === 'phone' ? 'Mobil' : 'Desktop'} liegt die LCP-Stufe für das 75. Perzentil über 2,5 s (${slow.metrics.LCP.count} Messungen). Prüfe das größte sichtbare Element.`,
      report: 'vitals',
    });
  const exit = data.exits
    .filter(
      (row) =>
        row.key !== '/other' &&
        !/^\/(en\/)?map$/.test(row.key) &&
        row.views >= 20 &&
        row.rate >= 0.8
    )
    .sort((a, b) => b.exits - a.exits)[0];
  if (exit)
    result.push({
      key: 'exit',
      title: `Wenig Folgeklicks · ${exit.key}`,
      detail: `${exit.exits} von ${exit.views} Aufrufen ohne gezählte interne Fortsetzung, geschätzt. Ein Artikel kann die Frage beantwortet haben. Prüfe, ob ein passender Spot oder Map-Link fehlt.`,
      report: 'days',
    });
  return result.slice(0, 3);
}
