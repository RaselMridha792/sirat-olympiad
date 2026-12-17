import { forwardedFor } from '@/lib/auth/forwarded';
import {
  browserEntry,
  isSameOriginRequest,
  MAX_CLIENT_REPORT_BYTES,
  parseClientReport,
} from '@/lib/error-tracking/client-report';
import { trackerFor } from '@/lib/error-tracking/from-env';
import { PerKeyLimit } from '@/lib/error-tracking/per-key-limit';

/*
 * POST /client-errors: a browser's error report (lib/error-tracking/client-report.ts) to the error tracker, which holds
 * the DSN on the server (the CSP allows connect-src 'self' only). This site's pages only (same origin), JSON only,
 * at most 8 KiB, exactly the four report fields, 10 reports a minute per client IP; the tracker adds its own 20 a
 * minute and once per error per 5 minutes. A report the tracker takes or skips is 204, and so is every report while
 * SENTRY_DSN is blank (the body is not even read); a malformed one is 400, one over the IP's limit 429. The page
 * never retries. No cookie is read and nothing is stored.
 */

export const dynamic = 'force-dynamic';

const perClient = new PerKeyLimit(10, 60_000);

const empty = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  const get = (name: string) => request.headers.get(name);
  if (!isSameOriginRequest(get)) return empty(403);
  if (!(get('content-type') ?? '').toLowerCase().startsWith('application/json')) return empty(415);
  if (Number(get('content-length') ?? '0') > MAX_CLIENT_REPORT_BYTES) return empty(413);
  const tracker = trackerFor('web-browser');
  if (!tracker) return empty(204);

  const text = await request.text();
  if (text.length > MAX_CLIENT_REPORT_BYTES) return empty(413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return empty(400);
  }
  const report = parseClientReport(body);
  if (!report) return empty(400);
  const ip = forwardedFor(get('x-real-ip'), process.env.NODE_ENV === 'production') ?? 'local';
  if (!perClient.allow(ip)) return empty(429);
  const entry = browserEntry(report);
  if (entry) tracker.capture(entry);
  return empty(204);
}
