import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsFromEnv, trackerFromEnv } from './from-env.ts';
import {
  buildEvent,
  DEDUPE_MS,
  ErrorTracker,
  EVENTS_PER_MINUTE,
  parseDsn,
  type TrackedError,
} from './tracker.ts';

const DSN = 'https://pubkey@errors.example.org/7';

function fakeFetch() {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(null, { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, f };
}

const entry = (over: Partial<TrackedError> = {}): TrackedError => ({
  msg: 'server request error',
  errName: 'TypeError',
  frames: [
    { function: 'render', filename: '/app/.next/server/a.js', lineno: 3, colno: 4, in_app: true },
  ],
  tags: { kind: 'server', routePath: '/admin/exams/[id]' },
  ...over,
});

test('a DSN gives the envelope endpoint and the key; anything else is no DSN', () => {
  assert.deepEqual(parseDsn('https://abc@o1.ingest.sentry.io/42'), {
    endpoint: 'https://o1.ingest.sentry.io/api/42/envelope/',
    publicKey: 'abc',
  });
  assert.deepEqual(parseDsn('https://k@glitchtip.example.org/sub/9'), {
    endpoint: 'https://glitchtip.example.org/sub/api/9/envelope/',
    publicKey: 'k',
  });
  assert.equal(parseDsn('https://errors.example.org/7'), null);
  assert.equal(parseDsn('https://k:secret@errors.example.org/7'), null);
  assert.equal(parseDsn('not a dsn'), null);
});

test('a blank or broken DSN means no tracker: nothing is ever sent', () => {
  assert.equal(trackerFromEnv('web', { SENTRY_DSN: '' }), null);
  assert.equal(trackerFromEnv('web', {}), null);
  assert.equal(trackerFromEnv('web-browser', { SENTRY_DSN: 'nope' }), null);
  assert.ok(trackerFromEnv('web', { SENTRY_DSN: DSN }));
});

test('the event: the fixed text as its value, the service tag, the release and environment', () => {
  const event = buildEvent(
    entry(),
    { service: 'web', environment: 'production', release: 'abc123' },
    'e1',
    1_000_000,
  );
  assert.equal(event.platform, 'node');
  assert.equal(event.release, 'abc123');
  assert.deepEqual(event.tags, { kind: 'server', routePath: '/admin/exams/[id]', service: 'web' });
  const values = (event.exception as { values: Record<string, unknown>[] }).values;
  assert.equal(values[0]?.type, 'TypeError');
  assert.equal(values[0]?.value, 'server request error');
  const browser = buildEvent(
    entry({ tags: { kind: 'browser-error', service: 'spoof' } }),
    { service: 'web-browser', environment: 'production' },
    'e2',
    0,
  );
  assert.equal(browser.platform, 'javascript');
  assert.equal((browser.tags as Record<string, string>).service, 'web-browser');
  assert.ok(!('release' in browser));
});

test('the send: one envelope to the endpoint with the key, never more than the event', async () => {
  const { calls, f } = fakeFetch();
  const tracker = ErrorTracker.create({
    dsn: DSN,
    service: 'web',
    environment: 'production',
    fetch: f,
  });
  assert.ok(tracker?.capture(entry()));
  await Promise.resolve();
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, 'https://errors.example.org/api/7/envelope/');
  const headers = calls[0]?.init.headers as Record<string, string>;
  assert.match(headers['X-Sentry-Auth'] ?? '', /sentry_key=pubkey/);
  const lines = String(calls[0]?.init.body).trim().split('\n');
  assert.equal(lines.length, 3);
  assert.deepEqual(JSON.parse(lines[1]!), { type: 'event' });
  assert.equal(JSON.parse(lines[2]!).exception.values[0].value, 'server request error');
});

test('the same error once per 5 minutes, and at most 20 events a minute', () => {
  let now = 0;
  const { calls, f } = fakeFetch();
  const tracker = ErrorTracker.create({
    dsn: DSN,
    service: 'web',
    environment: 'test',
    fetch: f,
    now: () => now,
  })!;
  assert.equal(tracker.capture(entry()), true);
  assert.equal(tracker.capture(entry()), false);
  now = DEDUPE_MS;
  assert.equal(tracker.capture(entry()), true);
  now = 10 * DEDUPE_MS;
  let sent = 0;
  for (let i = 0; i < EVENTS_PER_MINUTE + 5; i += 1)
    if (tracker.capture(entry({ tags: { kind: 'server', routePath: `/r${i}` } }))) sent += 1;
  assert.equal(sent, EVENTS_PER_MINUTE);
  assert.equal(calls.length, 2 + EVENTS_PER_MINUTE);
});

test('a failing fetch is swallowed', async () => {
  const tracker = ErrorTracker.create({
    dsn: DSN,
    service: 'web',
    environment: 'test',
    fetch: (() => Promise.reject(new Error('down'))) as unknown as typeof fetch,
  })!;
  assert.equal(tracker.capture(entry()), true);
  await new Promise((r) => setTimeout(r, 0));
});

test('environment and release are kept only in their shapes', () => {
  assert.deepEqual(
    settingsFromEnv({
      SENTRY_ENVIRONMENT: 'staging',
      SENTRY_RELEASE: '3bc3769',
      NODE_ENV: 'production',
    }),
    { environment: 'staging', release: '3bc3769' },
  );
  assert.deepEqual(
    settingsFromEnv({
      SENTRY_ENVIRONMENT: 'Prod Uction!',
      SENTRY_RELEASE: 'a b',
      NODE_ENV: 'production',
    }),
    { environment: 'production' },
  );
  assert.deepEqual(settingsFromEnv({}), { environment: 'development' });
});
