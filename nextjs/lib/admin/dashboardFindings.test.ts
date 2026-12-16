import { it, expect } from 'vitest';
import { summarize } from './stats.server';
import { dashboardFindings } from './dashboardFindings';
it('bewertet kleine Stichproben nicht als Abbruchproblem', () => {
  const data = summarize([
    {
      day: '2026-11-01',
      visitors: 1,
      pageviews: 1,
      paths: { '/news/test': 1 },
      entryPaths: { '/news/test': 1 },
      continuations: {},
    },
  ]);
  expect(dashboardFindings(data)).toEqual([]);
});
it('beschreibt große Ausstiege als Schätzung statt als fehlerhafte Personen-Conversion', () => {
  const data = summarize([
    {
      day: '2026-11-01',
      visitors: 30,
      pageviews: 30,
      paths: { '/news/test': 30 },
      entryPaths: { '/news/test': 30 },
      continuations: { '/news/test': 2 },
    },
  ]);
  const finding = dashboardFindings(data)[0];
  expect(finding.title).toContain('/news/test');
  expect(finding.detail).toContain('geschätzt');
  expect(finding.detail).toContain('Frage beantwortet');
});

it('vergleicht Map-Öffnungen nur bei ausreichenden Messungen auf beiden Bildschirmbreiten', () => {
  const data = summarize([]);
  const { phone, desktop } = data.engagement.surfaces.map;
  Object.assign(phone, { view: 40, spot: 28 });
  Object.assign(desktop, { view: 19, spot: 6 });
  expect(dashboardFindings(data)).toEqual([]);
  desktop.view = 20;
  expect(dashboardFindings(data)[0]).toMatchObject({ key: 'map-devices', report: 'map' });
  desktop.spot = 21;
  expect(dashboardFindings(data)).toEqual([]);
});
