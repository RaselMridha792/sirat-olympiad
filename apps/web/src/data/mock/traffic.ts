import type { TrafficSourcesQuery, TrafficSourcesReport } from '@sirat/shared';

/*
 * A demo traffic sources report for the dev-only mock (M11). Fixed numbers; the range echoes the query (or the last 30
 * days), as the API does. `empty` is the ?mock=empty view: the same range with nothing counted.
 */

const dhakaToday = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
const daysBefore = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

export function mockTrafficSources(
  query: TrafficSourcesQuery,
  empty = false,
): TrafficSourcesReport {
  const to = query.to ?? dhakaToday();
  const from = query.from ?? daysBefore(to, 29);
  if (empty) return { from, to, started: 0, registered: 0, sources: [], campaigns: [] };
  return {
    from,
    to,
    started: 412,
    registered: 268,
    sources: [
      { source: 'facebook', started: 190, registered: 121 },
      { source: null, started: 120, registered: 84 },
      { source: 'youtube', started: 58, registered: 37 },
      { source: 'school-visit', started: 30, registered: 19 },
      { source: 'instagram', started: 14, registered: 7 },
    ],
    campaigns: [
      {
        source: 'facebook',
        medium: 'paid-social',
        campaign: 'winter-2026',
        started: 150,
        registered: 98,
      },
      { source: 'youtube', medium: 'video', campaign: 'how-it-works', started: 58, registered: 37 },
      { source: 'facebook', medium: 'organic', campaign: null, started: 40, registered: 23 },
      {
        source: 'school-visit',
        medium: 'poster',
        campaign: 'dhaka-north',
        started: 30,
        registered: 19,
      },
      { source: 'instagram', medium: null, campaign: null, started: 14, registered: 7 },
    ],
  };
}
