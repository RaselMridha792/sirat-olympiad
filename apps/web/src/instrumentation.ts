import type { Instrumentation } from 'next';
import { trackerFor } from '@/lib/error-tracking/from-env';
import { serverErrorEntry } from '@/lib/error-tracking/server-error';

/**
 * The Next server's errors (Server Components, Route Handlers, Server Actions, the proxy) to the error tracker
 * (RULEBOOK §12; DECISIONS 2026-12-17 "Error tracking for the web"). Off while SENTRY_DSN is blank. Only the error's
 * type, frames and route pattern leave (lib/error-tracking/server-error.ts); the send never waits or throws.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  try {
    const tracker = trackerFor('web');
    if (!tracker) return;
    const entry = serverErrorEntry(error, request, context);
    if (entry) tracker.capture(entry);
  } catch {
    // Error tracking is never in the way.
  }
};
