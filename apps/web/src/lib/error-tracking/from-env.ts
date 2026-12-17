import { ErrorTracker, type WebService } from './tracker.ts';

/*
 * The web's trackers from SENTRY_DSN, SENTRY_ENVIRONMENT and SENTRY_RELEASE (compose passes them to the web
 * container; the same values as the API's). Blank DSN: none, nothing is ever sent. Server side only: nothing here is
 * NEXT_PUBLIC_, so the DSN never reaches a browser bundle. One tracker per service, made on first use.
 */

const ENVIRONMENT = /^[a-z0-9_-]{1,32}$/;
const RELEASE = /^[A-Za-z0-9._-]{1,64}$/;

type Env = Partial<
  Record<'SENTRY_DSN' | 'SENTRY_ENVIRONMENT' | 'SENTRY_RELEASE' | 'NODE_ENV', string>
>;

/** The environment (blank or odd: NODE_ENV) and release (blank or odd: none) events are filed under. */
export function settingsFromEnv(env: Env): { environment: string; release?: string } {
  const environment =
    env.SENTRY_ENVIRONMENT && ENVIRONMENT.test(env.SENTRY_ENVIRONMENT)
      ? env.SENTRY_ENVIRONMENT
      : env.NODE_ENV || 'development';
  const release =
    env.SENTRY_RELEASE && RELEASE.test(env.SENTRY_RELEASE) ? env.SENTRY_RELEASE : undefined;
  return release ? { environment, release } : { environment };
}

export function trackerFromEnv(service: WebService, env: Env): ErrorTracker | null {
  return ErrorTracker.create({ dsn: env.SENTRY_DSN ?? '', service, ...settingsFromEnv(env) });
}

const trackers = new Map<WebService, ErrorTracker | null>();

/** This process's tracker for the service (null while SENTRY_DSN is blank). */
export function trackerFor(service: WebService): ErrorTracker | null {
  if (!trackers.has(service)) {
    trackers.set(
      service,
      trackerFromEnv(service, {
        SENTRY_DSN: process.env.SENTRY_DSN,
        SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT,
        SENTRY_RELEASE: process.env.SENTRY_RELEASE,
        NODE_ENV: process.env.NODE_ENV,
      }),
    );
  }
  return trackers.get(service) ?? null;
}
