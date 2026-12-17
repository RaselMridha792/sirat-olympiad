import {
  ERROR_NAME,
  MAX_TEXT,
  errorName,
  normalizePath,
  stackFrames,
  stripMessage,
} from './stack.ts';
import type { TrackedError } from './tracker.ts';

/*
 * Browser errors (RULEBOOK §12; DECISIONS 2026-12-17 "Error tracking for the web"). The CSP allows connect-src
 * 'self' only, and the DSN stays on the server, so a browser posts a small report to the web's own
 * POST /client-errors (app/client-errors/route.ts), which checks it again and hands it to the tracker. The report is
 * built in the browser without the message, and the server keeps only frame-shaped lines of it.
 */

export const CLIENT_ERROR_PATH = '/client-errors';
export const MAX_CLIENT_REPORT_BYTES = 8_192;
const MAX_STACK = 4_000;

export type ClientErrorKind = 'error' | 'rejection' | 'render';
const KINDS = new Set<string>(['error', 'rejection', 'render']);
const MESSAGES: Record<ClientErrorKind, string> = {
  error: 'browser error',
  rejection: 'browser unhandled rejection',
  render: 'browser render error',
};

export interface ClientErrorReport {
  kind: ClientErrorKind;
  name: string;
  stack: string;
  /** The page's path, values taken out. */
  path: string;
}

/** In the browser: the report for a thrown value, or null when it is not an Error or has no stack. */
export function clientReport(
  error: unknown,
  kind: ClientErrorKind,
  pathname: string,
): ClientErrorReport | null {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return null;
  const stack = stripMessage(error.stack, error.message)
    .split('\n')
    .slice(0, 60)
    .join('\n')
    .trim()
    .slice(0, MAX_STACK);
  if (!stack) return null;
  return { kind, name: errorName(error.name), stack, path: normalizePath(pathname) };
}

const KEYS = ['kind', 'name', 'path', 'stack'];

/** On the server: the posted body when it is exactly a report (these four fields, in their shapes), else null. */
export function parseClientReport(body: unknown): ClientErrorReport | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const keys = Object.keys(body).sort();
  if (keys.length !== KEYS.length || keys.some((k, i) => k !== KEYS[i])) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.kind !== 'string' || !KINDS.has(b.kind)) return null;
  if (typeof b.name !== 'string' || !ERROR_NAME.test(b.name)) return null;
  if (typeof b.stack !== 'string' || !b.stack || b.stack.length > MAX_STACK) return null;
  if (typeof b.path !== 'string' || !b.path.startsWith('/') || b.path.length > MAX_TEXT)
    return null;
  return { kind: b.kind as ClientErrorKind, name: b.name, stack: b.stack, path: b.path };
}

/**
 * The tracked error for a report, or null when none of its frames is this site's code (an extension's or an injected
 * script's error is not ours to fix, and a stack with no frame tells nothing).
 */
export function browserEntry(report: ClientErrorReport): TrackedError | null {
  const frames = stackFrames(report.stack);
  if (!frames.some((f) => f.in_app)) return null;
  return {
    msg: MESSAGES[report.kind],
    errName: report.name,
    frames,
    tags: { kind: `browser-${report.kind}`, path: normalizePath(report.path) },
  };
}

/**
 * Only this site's own pages may post: Sec-Fetch-Site says so in every current browser; without it, the Origin's
 * host must be the request's Host (nginx passes the visitor's Host on).
 */
export function isSameOriginRequest(get: (name: string) => string | null): boolean {
  const site = get('sec-fetch-site');
  if (site !== null) return site === 'same-origin';
  const origin = get('origin');
  const host = get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
