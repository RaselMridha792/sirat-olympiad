import { TRAFFIC_MAX_DAYS, type TrafficSourcesQuery } from '@sirat/shared';

/*
 * The traffic page's date range from its query (M11). The API refuses a bad range (400), and a refusal would show the
 * page's error state; so the page checks the same rule first and falls back to the default range with a notice.
 * Pure, for node --test.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function dayMs(value: string): number {
  if (!DATE.test(value)) return Number.NaN;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== value ? Number.NaN : ms;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** `{ query, bad }`: the dates to ask for (none = the API's last 30 days), and whether the typed ones were refused. */
export function trafficRange(params: { from?: string | string[]; to?: string | string[] }): {
  query: TrafficSourcesQuery;
  bad: boolean;
} {
  const from = one(params.from);
  const to = one(params.to);
  if (!from && !to) return { query: {}, bad: false };
  const fromMs = from ? dayMs(from) : null;
  const toMs = to ? dayMs(to) : null;
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return { query: {}, bad: true };
  if (fromMs !== null && toMs !== null) {
    if (fromMs > toMs || (toMs - fromMs) / DAY_MS + 1 > TRAFFIC_MAX_DAYS)
      return { query: {}, bad: true };
  }
  return { query: { ...(from ? { from } : {}), ...(to ? { to } : {}) }, bad: false };
}
