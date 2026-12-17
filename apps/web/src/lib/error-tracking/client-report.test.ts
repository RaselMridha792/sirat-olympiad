import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  browserEntry,
  clientReport,
  isSameOriginRequest,
  parseClientReport,
  type ClientErrorReport,
} from './client-report.ts';
import { PerKeyLimit } from './per-key-limit.ts';

const SECRET = 'Unexpected token in {"email":"alice@example.com"}';

function browserError(): Error {
  const e = new SyntaxError(SECRET);
  e.stack = `SyntaxError: ${SECRET}\n    at parse (https://sirat.test/_next/static/chunks/app/admin/page-9f.js:1:500)\n    at https://sirat.test/_next/static/chunks/main.js:2:10`;
  return e;
}

test('the browser report has no message, and the page path loses its values', () => {
  const report = clientReport(
    browserError(),
    'error',
    '/admin/exams/3f2b8c1e-1d2a-4b3c-9d4e-5f6a7b8c9d0e',
  );
  assert.ok(report);
  assert.equal(report.name, 'SyntaxError');
  assert.equal(report.path, '/admin/exams/:id');
  assert.ok(!JSON.stringify(report).includes('alice'));
  assert.equal(clientReport('a string', 'error', '/'), null);
  assert.equal(clientReport({ stack: 'x' }, 'rejection', '/'), null);
});

test('the server takes exactly the four fields, in their shapes', () => {
  const ok: ClientErrorReport = { kind: 'render', name: 'TypeError', stack: 'at x', path: '/a' };
  assert.deepEqual(parseClientReport(ok), ok);
  assert.equal(parseClientReport({ ...ok, message: 'hi' }), null);
  assert.equal(parseClientReport({ ...ok, kind: 'other' }), null);
  assert.equal(parseClientReport({ ...ok, name: 'Type Error!' }), null);
  assert.equal(parseClientReport({ ...ok, stack: '' }), null);
  assert.equal(parseClientReport({ ...ok, stack: 'x'.repeat(4_001) }), null);
  assert.equal(parseClientReport({ ...ok, path: 'https://evil.test/' }), null);
  assert.equal(parseClientReport([ok]), null);
  assert.equal(parseClientReport(null), null);
});

test("a report becomes an event only with a frame of the site's own code", () => {
  const report = clientReport(browserError(), 'render', '/admin')!;
  const entry = browserEntry(report);
  assert.ok(entry);
  assert.equal(entry.msg, 'browser render error');
  assert.deepEqual(entry.tags, { kind: 'browser-render', path: '/admin' });
  assert.equal(entry.frames.length, 2);
  assert.equal(
    browserEntry({
      kind: 'error',
      name: 'Error',
      stack: 'inject@chrome-extension://abc/content.js:1:1',
      path: '/',
    }),
    null,
  );
  assert.equal(
    browserEntry({
      kind: 'error',
      name: 'Error',
      stack: 'free text alice@example.com',
      path: '/',
    }),
    null,
  );
});

test('only same-origin requests may post', () => {
  const h = (headers: Record<string, string>) => (name: string) => headers[name] ?? null;
  assert.equal(isSameOriginRequest(h({ 'sec-fetch-site': 'same-origin' })), true);
  assert.equal(isSameOriginRequest(h({ 'sec-fetch-site': 'cross-site' })), false);
  assert.equal(isSameOriginRequest(h({ 'sec-fetch-site': 'same-site' })), false);
  assert.equal(isSameOriginRequest(h({ origin: 'https://sirat.test', host: 'sirat.test' })), true);
  assert.equal(isSameOriginRequest(h({ origin: 'https://evil.test', host: 'sirat.test' })), false);
  assert.equal(isSameOriginRequest(h({ host: 'sirat.test' })), false);
});

test('the per-IP limit: 10 a minute, then a new window; a full table refuses new keys', () => {
  const limit = new PerKeyLimit(10, 60_000, 2);
  for (let i = 0; i < 10; i += 1) assert.equal(limit.allow('1.2.3.4', 0), true);
  assert.equal(limit.allow('1.2.3.4', 59_999), false);
  assert.equal(limit.allow('1.2.3.4', 60_000), true);
  assert.equal(limit.allow('5.6.7.8', 60_000), true);
  assert.equal(limit.allow('9.9.9.9', 60_001), false);
  assert.equal(limit.allow('9.9.9.9', 200_000), true);
});
