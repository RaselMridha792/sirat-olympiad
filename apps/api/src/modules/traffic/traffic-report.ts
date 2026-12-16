import { BadRequestException } from '@nestjs/common';
import {
  TRAFFIC_CAMPAIGN_ROWS,
  TRAFFIC_DEFAULT_DAYS,
  TRAFFIC_MAX_DAYS,
  type TrafficCampaignRow,
  type TrafficRefusal,
  type TrafficSourceRow,
  type TrafficSourcesReport,
} from '@sirat/shared';

/*
 * The pure parts of the traffic sources report (M11): the Dhaka-day range and the grouping of the two counts. The
 * service runs the two queries; this file is unit-tested without a database.
 */

const DAY_MS = 86_400_000;
const DHAKA_OFFSET_MS = 6 * 3_600_000; // Asia/Dhaka is UTC+6 all year (no daylight saving)
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const refuse = (code: TrafficRefusal) => new BadRequestException([code]);

export interface DhakaRange {
  from: string;
  to: string;
  /** The first instant of `from` in Dhaka. */
  start: Date;
  /** The first instant after `to` in Dhaka. */
  end: Date;
}

/** Midnight in Dhaka of a YYYY-MM-DD date, as epoch ms; NaN when the date does not exist (2026-02-30). */
function dhakaMidnight(date: string): number {
  if (!DATE.test(date)) return Number.NaN;
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const utc = Date.UTC(y, m - 1, d);
  const back = new Date(utc);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d)
    return Number.NaN;
  return utc - DHAKA_OFFSET_MS;
}

/** The Dhaka date (YYYY-MM-DD) of an instant. */
export function dhakaDate(at: Date): string {
  return new Date(at.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * The report's range: both ends included, Dhaka days. Default: the last 30 days, today included; only `from` → up to
 * today; only `to` → the 30 days ending then. 400 `bad_range` (not a date, or from after to), `range_too_long` (> 366).
 */
export function dhakaRange(
  from: string | undefined,
  to: string | undefined,
  now: Date,
): DhakaRange {
  const toDate = to ?? dhakaDate(now);
  const toMs = dhakaMidnight(toDate);
  if (Number.isNaN(toMs)) throw refuse('bad_range');
  const fromDate =
    from ?? dhakaDate(new Date(toMs + DHAKA_OFFSET_MS - (TRAFFIC_DEFAULT_DAYS - 1) * DAY_MS));
  const fromMs = dhakaMidnight(fromDate);
  if (Number.isNaN(fromMs) || fromMs > toMs) throw refuse('bad_range');
  if ((toMs - fromMs) / DAY_MS + 1 > TRAFFIC_MAX_DAYS) throw refuse('range_too_long');
  return { from: fromDate, to: toDate, start: new Date(fromMs), end: new Date(toMs + DAY_MS) };
}

/** One group of a count query: the campaign columns and how many rows had them. */
export interface CountRow {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  n: number;
}

const byCounts = <T extends { started: number; registered: number }>(a: T, b: T) =>
  b.registered - a.registered || b.started - a.started;

/** The two counts grouped by source and by source + medium + campaign, the most registrations first. */
export function buildReport(
  range: Pick<DhakaRange, 'from' | 'to'>,
  started: CountRow[],
  registered: CountRow[],
): TrafficSourcesReport {
  const sources = new Map<string, TrafficSourceRow>();
  const campaigns = new Map<string, TrafficCampaignRow>();
  const add = (row: CountRow, field: 'started' | 'registered') => {
    const sourceKey = row.source ?? '';
    const s = sources.get(sourceKey) ?? { source: row.source, started: 0, registered: 0 };
    s[field] += row.n;
    sources.set(sourceKey, s);
    if (row.source === null) return;
    const key = JSON.stringify([row.source, row.medium, row.campaign]);
    const c = campaigns.get(key) ?? {
      source: row.source,
      medium: row.medium,
      campaign: row.campaign,
      started: 0,
      registered: 0,
    };
    c[field] += row.n;
    campaigns.set(key, c);
  };
  for (const row of started) add(row, 'started');
  for (const row of registered) add(row, 'registered');
  const sum = (rows: CountRow[]) => rows.reduce((total, row) => total + row.n, 0);
  const text = (v: string | null) => v ?? '';
  return {
    from: range.from,
    to: range.to,
    started: sum(started),
    registered: sum(registered),
    sources: [...sources.values()].sort(
      (a, b) => byCounts(a, b) || text(a.source).localeCompare(text(b.source)),
    ),
    campaigns: [...campaigns.values()]
      .sort(
        (a, b) =>
          byCounts(a, b) ||
          a.source.localeCompare(b.source) ||
          text(a.medium).localeCompare(text(b.medium)) ||
          text(a.campaign).localeCompare(text(b.campaign)),
      )
      .slice(0, TRAFFIC_CAMPAIGN_ROWS),
  };
}
