import { reportClientError } from '@/lib/error-tracking/report-client-error';

/*
 * Browser errors that nothing caught (RULEBOOK §12; DECISIONS 2026-12-17 "Error tracking for the web"): an uncaught
 * error, including a render error outside every boundary, and an unhandled promise rejection. Errors that an
 * error.tsx boundary catches are reported by the boundary (RouteError, app/error.tsx). Runs before hydration; two
 * listeners, nothing else.
 */
try {
  window.addEventListener('error', (event) => reportClientError(event.error, 'error'));
  window.addEventListener('unhandledrejection', (event) =>
    reportClientError(event.reason, 'rejection'),
  );
} catch {
  // Error tracking is never in the way.
}
