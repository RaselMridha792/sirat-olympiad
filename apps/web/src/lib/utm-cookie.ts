import { encodeUtmCookie, UTM_COOKIE, UTM_COOKIE_MAX_AGE_S, utmFromQuery } from '@sirat/shared';

/*
 * Traffic sources (M11): what the proxy does when a visitor lands on a campaign link. Pure, for node --test.
 * The cookie holds only the normalised campaign (no personal data); the API reads it once, at the registration start.
 */

export interface UtmCookie {
  name: typeof UTM_COOKIE;
  value: string;
  options: {
    httpOnly: true;
    sameSite: 'lax';
    secure: boolean;
    path: '/';
    maxAge: number;
  };
}

/**
 * The cookie to set for this landing URL's query, or null (no usable `utm_source`, or the same campaign is already
 * stored). The last campaign link wins: a newer one replaces an older one, and the cookie lasts 30 days from it.
 */
export function utmCookieFor(
  query: URLSearchParams,
  current: string | undefined,
  production: boolean,
): UtmCookie | null {
  const utm = utmFromQuery((key) => query.get(key));
  if (!utm) return null;
  const value = encodeUtmCookie(utm);
  if (value === current) return null;
  return {
    name: UTM_COOKIE,
    value,
    options: {
      httpOnly: true,
      sameSite: 'lax',
      secure: production,
      path: '/',
      maxAge: UTM_COOKIE_MAX_AGE_S,
    },
  };
}
