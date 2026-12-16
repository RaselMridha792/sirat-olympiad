import { NextResponse, type NextRequest } from 'next/server';
import { UTM_COOKIE } from '@sirat/shared';
import { utmCookieFor } from './lib/utm-cookie';

/**
 * Runs before the dashboard pages, and before any other page only when its URL carries `utm_source` (matcher below):
 * never on /refresh, the login and email-link pages, /api, /_next, or a public page without a campaign, so it cannot
 * loop and costs the public pages nothing.
 * - A dashboard page load or navigation (GET/HEAD) without the access cookie goes straight to /refresh: the access
 *   cookie expires with its 15-minute token, so this is the usual way back after a break.
 * - Everything else passes, Server Actions (POST) included: they check the session themselves (requireAccess).
 * - The page's path travels in x-sirat-path (always overwritten here), so lib/session.ts can send the user back.
 * - A campaign link (M11, lib/utm-cookie.ts) stores its normalised campaign in the HttpOnly `sirat_utm` cookie, which
 *   the API reads at the registration start. Only the campaign: no personal data, nothing else from the URL.
 */
const ACCESS_COOKIE = 'sirat_access';
const DASHBOARD = /^\/(dashboard|admin)(\/|$)/;

export function proxy(request: NextRequest) {
  const response = DASHBOARD.test(request.nextUrl.pathname)
    ? dashboard(request)
    : NextResponse.next();
  const campaign = utmCookieFor(
    request.nextUrl.searchParams,
    request.cookies.get(UTM_COOKIE)?.value,
    process.env.NODE_ENV === 'production',
  );
  if (campaign) response.cookies.set(campaign.name, campaign.value, campaign.options);
  return response;
}

function dashboard(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const here = pathname + search;
  const isRead = request.method === 'GET' || request.method === 'HEAD';
  if (isRead && !request.cookies.get(ACCESS_COOKIE)?.value) {
    const url = request.nextUrl.clone();
    url.pathname = '/refresh';
    url.search = '';
    url.searchParams.set('next', here);
    return NextResponse.redirect(url, 307);
  }
  const forwarded = new Headers(request.headers);
  forwarded.set('x-sirat-path', here);
  return NextResponse.next({ request: { headers: forwarded } });
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/admin/:path*',
    // A campaign link on any page but the API, Next's own files and /refresh.
    {
      source: '/((?!api|_next|refresh|favicon.ico|robots.txt|sitemap.xml).*)',
      has: [{ type: 'query', key: 'utm_source' }],
    },
  ],
};
