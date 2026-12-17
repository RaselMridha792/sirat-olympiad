import type { StackFrame } from './stack.ts';

/*
 * The web's error tracker (RULEBOOK §12; DECISIONS 2026-12-17 "Error tracking for the web"), on the API's design
 * (apps/api/src/common/error-tracking/error-tracker.ts): no Sentry SDK, an event built only from fields picked by
 * name, posted to the DSN's envelope endpoint. Never in the way: fire-and-forget with a 3 s timeout, every failure
 * swallowed, at most EVENTS_PER_MINUTE events per tracker and each distinct error once per DEDUPE_MS. Server side
 * only (it holds the DSN); the browser reaches it through POST /client-errors. Pure, no node: import.
 */

export const EVENTS_PER_MINUTE = 20;
export const DEDUPE_MS = 5 * 60_000;
const SEND_TIMEOUT_MS = 3_000;

/** `web`: the Next server's own errors. `web-browser`: what browsers report. Each has its own budget. */
export type WebService = 'web' | 'web-browser';

export interface ParsedDsn {
  endpoint: string;
  publicKey: string;
}

/** `https://<public key>@<host>[:port][/<path>]/<project id>` → the envelope endpoint and the key; null if not one. */
export function parseDsn(dsn: string): ParsedDsn | null {
  let url: URL;
  try {
    url = new URL(dsn);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const projectId = parts.pop();
  if (!url.username || url.password || !projectId || !/^\d+$/.test(projectId)) return null;
  const prefix = parts.length ? `/${parts.join('/')}` : '';
  return {
    endpoint: `${url.protocol}//${url.host}${prefix}/api/${projectId}/envelope/`,
    publicKey: decodeURIComponent(url.username),
  };
}

/**
 * What one event may carry, already cleaned by its builder (server-error.ts, client-report.ts): a fixed text of this
 * code's own (Sentry's exception "value"; never the error's message), the error's type, its frames and short tags.
 */
export interface TrackedError {
  msg: string;
  errName: string;
  frames: StackFrame[];
  tags: Record<string, string>;
}

export interface TrackerOptions {
  dsn: string;
  service: WebService;
  environment: string;
  release?: string;
  /** Tests pass their own; production uses the global fetch. */
  fetch?: typeof fetch;
  now?: () => number;
}

export function buildEvent(
  entry: TrackedError,
  options: Pick<TrackerOptions, 'service' | 'environment' | 'release'>,
  eventId: string,
  timestampMs: number,
): Record<string, unknown> {
  return {
    event_id: eventId,
    timestamp: timestampMs / 1000,
    platform: options.service === 'web-browser' ? 'javascript' : 'node',
    level: 'error',
    logger: options.service,
    environment: options.environment,
    ...(options.release ? { release: options.release } : {}),
    tags: { ...entry.tags, service: options.service },
    exception: {
      values: [
        {
          type: entry.errName,
          value: entry.msg,
          ...(entry.frames.length ? { stacktrace: { frames: entry.frames } } : {}),
        },
      ],
    },
  };
}

export class ErrorTracker {
  private readonly dsn: ParsedDsn;
  private readonly options: TrackerOptions;
  private readonly doFetch: typeof fetch;
  private readonly now: () => number;
  private readonly sentAt: number[] = [];
  private readonly lastSeen = new Map<string, number>();

  private constructor(dsn: ParsedDsn, options: TrackerOptions) {
    this.dsn = dsn;
    this.options = options;
    this.doFetch = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
  }

  /** A tracker for this DSN, or null when it is blank or not a DSN (then nothing is ever sent). */
  static create(options: TrackerOptions): ErrorTracker | null {
    const dsn = options.dsn.trim() ? parseDsn(options.dsn.trim()) : null;
    return dsn ? new ErrorTracker(dsn, options) : null;
  }

  /** Sends the error unless this tracker is over its rate or sent the same error recently. Never throws. */
  capture(entry: TrackedError): boolean {
    try {
      const now = this.now();
      const top = entry.frames[entry.frames.length - 1];
      const where = entry.tags.routePath ?? entry.tags.path ?? '';
      const key = `${entry.msg}|${entry.errName}|${top?.filename ?? ''}:${top?.lineno ?? ''}|${where}`;
      const seen = this.lastSeen.get(key);
      if (seen !== undefined && now - seen < DEDUPE_MS) return false;
      while (this.sentAt.length && now - this.sentAt[0]! >= 60_000) this.sentAt.shift();
      if (this.sentAt.length >= EVENTS_PER_MINUTE) return false;
      this.sentAt.push(now);
      this.lastSeen.set(key, now);
      if (this.lastSeen.size > 500) {
        for (const [k, at] of this.lastSeen) if (now - at >= DEDUPE_MS) this.lastSeen.delete(k);
      }
      const eventId = globalThis.crypto.randomUUID().replace(/-/g, '');
      this.send(buildEvent(entry, this.options, eventId, now), now);
      return true;
    } catch {
      return false;
    }
  }

  private send(event: Record<string, unknown>, now: number): void {
    const header = { event_id: event.event_id, sent_at: new Date(now).toISOString() };
    const body = `${JSON.stringify(header)}\n${JSON.stringify({ type: 'event' })}\n${JSON.stringify(event)}\n`;
    void this.doFetch(this.dsn.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${this.dsn.publicKey}, sentry_client=sirat-web-error-tracker/1.0`,
      },
      body,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    }).catch(() => undefined);
  }
}
