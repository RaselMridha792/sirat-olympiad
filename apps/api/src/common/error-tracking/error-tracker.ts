import { randomUUID } from 'node:crypto';

/**
 * Error tracking (RULEBOOK §12; LAUNCH-PLAN §2 "a self-hosted error tracker for the API and the web"): every log
 * entry at error level or above is also sent to a Sentry-compatible server (Sentry, or a self-hosted GlitchTip)
 * when SENTRY_DSN is set. Off when it is blank. No SDK: a Sentry SDK would collect request bodies, headers, local
 * variables and breadcrumbs, and the error messages themselves, which this project never lets out of the process
 * (Prisma messages carry every query argument: errorLogFields). So an event is built here from the log entry's
 * already-safe fields only, by name, and posted to the documented envelope endpoint.
 *
 * Never in the way: the send is fire-and-forget with a 3 s timeout, every failure is swallowed, and a process sends
 * at most EVENTS_PER_MINUTE events, each distinct error at most once per DEDUPE_MS (a database outage logs
 * thousands of the same error; the tracker needs one).
 */

export const EVENTS_PER_MINUTE = 20;
export const DEDUPE_MS = 5 * 60_000;
const SEND_TIMEOUT_MS = 3_000;
const MAX_TEXT = 200;
const MAX_FRAMES = 50;

export type TrackedService = 'api' | 'worker';

export interface ErrorTrackerOptions {
  dsn: string;
  service: TrackedService;
  environment: string;
  release?: string;
  /** Tests pass their own; production uses the global fetch. */
  fetch?: typeof fetch;
  now?: () => number;
}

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A request path with its values taken out: a UUID becomes `:id`, and any other segment of 6 or more characters
 * with a digit in it (an invoice, a check code, a token) becomes `:value`. The route stays readable; no value leaves.
 */
export function normalizePath(path: string): string {
  return path
    .split('?')[0]!
    .split('/')
    .map((s) => (UUID.test(s) ? ':id' : s.length >= 6 && /\d/.test(s) ? ':value' : s))
    .join('/')
    .slice(0, MAX_TEXT);
}

export interface StackFrame {
  function: string;
  filename: string;
  lineno?: number;
  colno?: number;
  in_app: boolean;
}

/** V8 stack lines (errorLogFields' `frames`, the message line already removed) as Sentry frames, oldest first. */
export function parseFrames(frames: string): StackFrame[] {
  const out: StackFrame[] = [];
  for (const raw of frames.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('at ')) continue;
    const body = line.slice(3);
    const withName = /^(.*?) \((.*):(\d+):(\d+)\)$/.exec(body);
    const bare = /^(.*):(\d+):(\d+)$/.exec(body);
    let frame: StackFrame;
    if (withName) {
      frame = {
        function: withName[1]!,
        filename: withName[2]!,
        lineno: Number(withName[3]),
        colno: Number(withName[4]),
        in_app: false,
      };
    } else if (bare) {
      frame = {
        function: '?',
        filename: bare[1]!,
        lineno: Number(bare[2]),
        colno: Number(bare[3]),
        in_app: false,
      };
    } else {
      frame = { function: body.slice(0, MAX_TEXT), filename: '<unknown>', in_app: false };
    }
    frame.in_app =
      frame.filename !== '<unknown>' &&
      !frame.filename.includes('node_modules') &&
      !frame.filename.startsWith('node:');
    out.push(frame);
    if (out.length >= MAX_FRAMES) break;
  }
  return out.reverse();
}

const text = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 ? v.slice(0, MAX_TEXT) : undefined;
const scalar = (v: unknown): string | undefined => (typeof v === 'number' ? String(v) : text(v));

/** The fields of a log entry that may leave the process, picked by name (everything else stays in the log). */
export interface TrackedEntry {
  msg: string;
  errName?: string;
  frames?: StackFrame[];
  code?: string;
  context?: string;
  method?: string;
  path?: string;
  jobId?: string;
  meta?: Record<string, string>;
}

/**
 * Only a structured entry with its own `msg` (this code's logs: a fixed text plus errorLogFields) is tracked. Not a
 * plain string or a library's message (Nest's own text can quote anything), and not pino-http's per-request line
 * ("request errored": the filter's own "unhandled error" entry is the one that counts).
 */
export function pickEntry(entry: unknown): TrackedEntry | null {
  if (!entry || typeof entry !== 'object' || entry instanceof Error) return null;
  const e = entry as Record<string, unknown>;
  if ('req' in e || 'res' in e || 'responseTime' in e) return null;
  const msg = text(e.msg);
  if (!msg) return null;
  const meta: Record<string, string> = {};
  if (e.meta && typeof e.meta === 'object') {
    // errorLogFields already keeps only Prisma's modelName, target, constraint and field_name: names, never values.
    for (const key of ['modelName', 'target', 'constraint', 'field_name']) {
      const value = (e.meta as Record<string, unknown>)[key];
      const v = Array.isArray(value) ? value.filter((x) => typeof x === 'string').join(',') : value;
      const s = text(v);
      if (s) meta[key] = s;
    }
  }
  return {
    msg,
    errName: text(e.errName),
    frames: typeof e.frames === 'string' ? parseFrames(e.frames) : undefined,
    code: scalar(e.code),
    context: text(e.context),
    method: text(e.method),
    path: typeof e.path === 'string' ? normalizePath(e.path) : undefined,
    jobId: scalar(e.jobId),
    meta: Object.keys(meta).length ? meta : undefined,
  };
}

/** The Sentry event for one entry. The exception's "value" is the log's own fixed message, never the error's. */
export function buildEvent(
  entry: TrackedEntry,
  options: Pick<ErrorTrackerOptions, 'service' | 'environment' | 'release'>,
  eventId: string,
  timestampMs: number,
): Record<string, unknown> {
  const tags: Record<string, string> = { service: options.service };
  if (entry.context) tags.context = entry.context;
  if (entry.method) tags.method = entry.method;
  if (entry.path) tags.path = entry.path;
  if (entry.code) tags.code = entry.code;
  const extra: Record<string, unknown> = {};
  if (entry.jobId) extra.jobId = entry.jobId;
  if (entry.meta) extra.meta = entry.meta;
  return {
    event_id: eventId,
    timestamp: timestampMs / 1000,
    platform: 'node',
    level: 'error',
    logger: entry.context ?? options.service,
    environment: options.environment,
    ...(options.release ? { release: options.release } : {}),
    tags,
    ...(Object.keys(extra).length ? { extra } : {}),
    ...(entry.errName
      ? {
          exception: {
            values: [
              {
                type: entry.errName,
                value: entry.msg,
                ...(entry.frames?.length ? { stacktrace: { frames: entry.frames } } : {}),
              },
            ],
          },
        }
      : { message: { formatted: entry.msg } }),
  };
}

export class ErrorTracker {
  private readonly dsn: ParsedDsn;
  private readonly doFetch: typeof fetch;
  private readonly now: () => number;
  private readonly sentAt: number[] = [];
  private readonly lastSeen = new Map<string, number>();

  private constructor(
    dsn: ParsedDsn,
    private readonly options: ErrorTrackerOptions,
  ) {
    this.dsn = dsn;
    this.doFetch = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
  }

  /** A tracker for this DSN, or null when it is blank or not a DSN (then nothing is ever sent). */
  static create(options: ErrorTrackerOptions): ErrorTracker | null {
    const dsn = options.dsn.trim() ? parseDsn(options.dsn.trim()) : null;
    return dsn ? new ErrorTracker(dsn, options) : null;
  }

  /** Sends the entry unless the process is over its rate or this error was sent recently. Never throws. */
  capture(entry: unknown): boolean {
    try {
      const picked = pickEntry(entry);
      if (!picked) return false;
      const now = this.now();
      const top = picked.frames?.[picked.frames.length - 1];
      const key = `${picked.msg}|${picked.errName ?? ''}|${top?.filename ?? ''}:${top?.lineno ?? ''}`;
      const seen = this.lastSeen.get(key);
      if (seen !== undefined && now - seen < DEDUPE_MS) return false;
      while (this.sentAt.length && now - this.sentAt[0]! >= 60_000) this.sentAt.shift();
      if (this.sentAt.length >= EVENTS_PER_MINUTE) return false;
      this.sentAt.push(now);
      this.lastSeen.set(key, now);
      if (this.lastSeen.size > 500) {
        for (const [k, at] of this.lastSeen) if (now - at >= DEDUPE_MS) this.lastSeen.delete(k);
      }
      this.send(buildEvent(picked, this.options, randomUUID().replace(/-/g, ''), now), now);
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
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${this.dsn.publicKey}, sentry_client=sirat-error-tracker/1.0`,
      },
      body,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    }).catch(() => undefined);
  }
}
