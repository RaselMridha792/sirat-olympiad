// ───────────── Traffic sources / UTM (M11; 06-API "Traffic sources") ─────────────

/**
 * The campaign a visitor last arrived from: the web's proxy sets it from `?utm_source=` (with `utm_medium` and
 * `utm_campaign`), the API reads it once at POST /registrations/start. First-party, HttpOnly, 30 days, no personal data.
 */
export const UTM_COOKIE = 'sirat_utm';
export const UTM_COOKIE_MAX_AGE_S = 30 * 24 * 60 * 60;
export const UTM_MAX_LENGTH = 50;
/** A stored value: lower case, starts with a letter or digit, then letters, digits, dot, underscore or hyphen. */
export const UTM_VALUE_PATTERN = /^[a-z0-9][a-z0-9._-]{0,49}$/;

export interface Utm {
  source: string;
  medium: string | null;
  campaign: string | null;
}

/**
 * A query or form value as it is stored: trimmed, lower case, spaces and `+` as hyphens, other characters dropped,
 * at most 50 characters; nothing left → null. "Facebook Ads" → "facebook-ads".
 */
export function normalizeUtmValue(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw
    .trim()
    .toLowerCase()
    .replace(/[\s+]+/g, '-')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/^[._-]+/, '')
    .slice(0, UTM_MAX_LENGTH);
  return value === '' ? null : value;
}

/** The campaign of a landing URL's query (`get` reads one parameter); null without a usable `utm_source`. */
export function utmFromQuery(get: (key: string) => string | null | undefined): Utm | null {
  const source = normalizeUtmValue(get('utm_source'));
  if (!source) return null;
  return {
    source,
    medium: normalizeUtmValue(get('utm_medium')),
    campaign: normalizeUtmValue(get('utm_campaign')),
  };
}

/** `source|medium|campaign`; the values never hold `|` (UTM_VALUE_PATTERN). */
export function encodeUtmCookie(utm: Utm): string {
  return [utm.source, utm.medium ?? '', utm.campaign ?? ''].join('|');
}

/** The cookie's campaign, or null when it is absent or not exactly what encodeUtmCookie writes (never trusted). */
export function decodeUtmCookie(value: unknown): Utm | null {
  if (typeof value !== 'string' || value.length > 3 * UTM_MAX_LENGTH + 2) return null;
  const parts = value.split('|');
  if (parts.length !== 3) return null;
  const [source, medium, campaign] = parts as [string, string, string];
  const ok = (v: string) => UTM_VALUE_PATTERN.test(v);
  if (!ok(source) || (medium !== '' && !ok(medium)) || (campaign !== '' && !ok(campaign)))
    return null;
  return { source, medium: medium || null, campaign: campaign || null };
}

/** A campaign link to share: `base` (the site's address, any path) with the normalised UTM parameters. */
export function campaignLink(base: string, utm: Utm): string {
  const params = [
    ['utm_source', utm.source],
    ['utm_medium', utm.medium],
    ['utm_campaign', utm.campaign],
  ]
    .filter((pair): pair is [string, string] => typeof pair[1] === 'string' && pair[1] !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  const [withoutHash] = base.split('#') as [string];
  return `${withoutHash}${withoutHash.includes('?') ? '&' : '?'}${params}`;
}

/** The longest range one report covers (Dhaka days, both ends included). */
export const TRAFFIC_MAX_DAYS = 366;
/** The default range: the last 30 Dhaka days, today included. */
export const TRAFFIC_DEFAULT_DAYS = 30;
/** How many campaign rows a report lists (the busiest first). */
export const TRAFFIC_CAMPAIGN_ROWS = 50;

/** GET /admin/traffic-sources: Dhaka dates (YYYY-MM-DD), both included. */
export interface TrafficSourcesQuery {
  from?: string;
  to?: string;
}

/** One source: registrations started (attempts) and completed (paid accounts) in the range. null = no campaign. */
export interface TrafficSourceRow {
  source: string | null;
  started: number;
  registered: number;
}

export interface TrafficCampaignRow {
  source: string;
  medium: string | null;
  campaign: string | null;
  started: number;
  registered: number;
}

export interface TrafficSourcesReport {
  /** The range used (Dhaka dates). */
  from: string;
  to: string;
  started: number;
  registered: number;
  /** Every source in the range, the most registrations first; the row without a campaign included. */
  sources: TrafficSourceRow[];
  /** Source + medium + campaign, the most registrations first, at most TRAFFIC_CAMPAIGN_ROWS. */
  campaigns: TrafficCampaignRow[];
}

/** Refusal codes in ApiError.details. */
export const TRAFFIC_REFUSALS = ['bad_range', 'range_too_long'] as const;
export type TrafficRefusal = (typeof TRAFFIC_REFUSALS)[number];
