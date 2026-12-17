import { CLIENT_ERROR_PATH, clientReport, type ClientErrorKind } from './client-report.ts';

/*
 * In the browser: send one error to POST /client-errors. At most MAX_PER_TAB reports until the page reloads, each
 * distinct error once, so a render loop cannot flood anything. Fire-and-forget; never throws, never reports itself.
 */

const MAX_PER_TAB = 5;
let sent = 0;
const seen = new Set<string>();

export function reportClientError(error: unknown, kind: ClientErrorKind): void {
  try {
    if (typeof window === 'undefined' || sent >= MAX_PER_TAB) return;
    const report = clientReport(error, kind, window.location.pathname);
    if (!report) return;
    const key = `${report.name}|${report.stack.slice(0, 300)}`;
    if (seen.has(key)) return;
    seen.add(key);
    sent += 1;
    void fetch(CLIENT_ERROR_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      credentials: 'omit',
      cache: 'no-store',
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Error tracking is never in the way.
  }
}
