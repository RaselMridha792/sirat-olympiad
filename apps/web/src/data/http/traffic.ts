import {
  UTM_VALUE_PATTERN,
  type TrafficCampaignRow,
  type TrafficSourceRow,
  type TrafficSourcesReport,
} from '@sirat/shared';
import type { DataSource } from '../source.ts';
import { getJson, isRecord, withQuery, type ApiGet } from './request.ts';

/*
 * Traffic sources (M11; 06-API "Traffic sources"): the admin report. Shapes are checked and picked field by field; a
 * campaign value of any other shape than the API stores is refused, so the page only ever shows normalised values.
 */

const count = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;
const date = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const utm = (v: unknown): v is string => typeof v === 'string' && UTM_VALUE_PATTERN.test(v);
const utmOrNull = (v: unknown) => v === null || utm(v);

const isSource = (v: unknown): v is TrafficSourceRow =>
  isRecord(v) && utmOrNull(v.source) && count(v.started) && count(v.registered);

const isCampaign = (v: unknown): v is TrafficCampaignRow =>
  isRecord(v) &&
  utm(v.source) &&
  utmOrNull(v.medium) &&
  utmOrNull(v.campaign) &&
  count(v.started) &&
  count(v.registered);

const isReport = (v: unknown): v is TrafficSourcesReport =>
  isRecord(v) &&
  date(v.from) &&
  date(v.to) &&
  count(v.started) &&
  count(v.registered) &&
  Array.isArray(v.sources) &&
  v.sources.every(isSource) &&
  Array.isArray(v.campaigns) &&
  v.campaigns.every(isCampaign);

export function adminTraffic(get: ApiGet): Pick<DataSource['admin'], 'getTrafficSources'> {
  return {
    /** GET /admin/traffic-sources: started and registered per campaign in a Dhaka-day range. */
    async getTrafficSources(query) {
      const r = await getJson(
        get,
        withQuery('/admin/traffic-sources', { from: query.from, to: query.to }),
        isReport,
      );
      return {
        from: r.from,
        to: r.to,
        started: r.started,
        registered: r.registered,
        sources: r.sources.map((s) => ({
          source: s.source,
          started: s.started,
          registered: s.registered,
        })),
        campaigns: r.campaigns.map((c) => ({
          source: c.source,
          medium: c.medium,
          campaign: c.campaign,
          started: c.started,
          registered: c.registered,
        })),
      };
    },
  };
}
