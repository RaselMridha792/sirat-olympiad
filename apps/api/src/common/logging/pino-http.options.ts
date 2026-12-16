import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { LoggerOptions } from 'pino';
import type { Options } from 'pino-http';
import { ErrorTracker, type TrackedService } from '../error-tracking/error-tracker';

/** Accept an incoming id (nginx sends its own `$request_id`) only if it is short and plain; otherwise make one. */
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Path only: query strings can carry tokens (reset/verify links) and personal data (emails). */
export function pathOnly(url: string | undefined): string {
  return (url ?? '').split('?')[0] ?? '';
}

export function requestId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers['x-request-id'];
  const id = typeof incoming === 'string' && REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-ID', id);
  return id;
}

type SerializedReq = { id?: unknown; method?: string; url?: string };
type SerializedRes = { statusCode?: number };

/**
 * The pino hook that also hands every entry at error level or above (50) to the error tracker. The tracker picks
 * the safe fields by name and drops the rest (common/error-tracking); the log line itself is written unchanged.
 */
export function errorTrackingHooks(tracker: Pick<ErrorTracker, 'capture'>): LoggerOptions['hooks'] {
  return {
    logMethod(args, method, level) {
      if (level >= 50) tracker.capture(args[0]);
      return method.apply(this, args);
    },
  };
}

/** The tracker for this process from SENTRY_DSN (blank: none, nothing is sent). */
export function errorTrackerFromEnv(
  env: NodeJS.ProcessEnv,
  service: TrackedService,
): ErrorTracker | null {
  return ErrorTracker.create({
    dsn: env.SENTRY_DSN ?? '',
    service,
    environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV || 'development',
    release: env.SENTRY_RELEASE || undefined,
  });
}

/**
 * Request logging (A2.0 gate 2): method, path without query, status and request id only. Never headers (cookies,
 * CSRF tokens, authorization), query strings, bodies or client IPs. nginx keeps the access log with IPs. With
 * SENTRY_DSN set, error entries also go to the error tracker (`service` names the process: the API or the worker).
 */
export function pinoHttpOptions(
  env: NodeJS.ProcessEnv = process.env,
  service: TrackedService = 'api',
): Options {
  const tracker = errorTrackerFromEnv(env, service);
  return {
    ...(tracker ? { hooks: errorTrackingHooks(tracker) } : {}),
    level: env.LOG_LEVEL ?? (env.NODE_ENV === 'production' ? 'info' : 'debug'),
    genReqId: requestId,
    serializers: {
      // pino-http passes the already-serialised request/response; keep only the safe fields.
      req: (req: SerializedReq) => ({ id: req.id, method: req.method, url: pathOnly(req.url) }),
      res: (res: SerializedRes) => ({ statusCode: res.statusCode }),
    },
    // Container healthchecks hit /api/health every few seconds per replica.
    autoLogging: { ignore: (req: IncomingMessage) => pathOnly(req.url) === '/api/health' },
    // Backstop in case a future serializer change brings headers back.
    redact: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-csrf-token"]',
      'res.headers["set-cookie"]',
    ],
  };
}
