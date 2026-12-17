import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverErrorEntry } from './server-error.ts';

const SECRET = 'duplicate key for email alice@example.com, phone 01700000000';

function errorWith(message: string, name = 'PrismaClientKnownRequestError'): Error {
  const e = new Error(message);
  e.name = name;
  e.stack = `${name}: ${message}\n    at getStudents (/app/apps/web/.next/server/chunks/9.js:4:10)\n    at async Page (/app/apps/web/.next/server/app/admin/users/page.js:1:200)`;
  return e;
}

test('the server error keeps its type, frames, route pattern and digest, never the message', () => {
  const error = Object.assign(errorWith(SECRET), { digest: '2481633011' });
  const entry = serverErrorEntry(
    error,
    { method: 'GET', path: '/admin/users?q=alice' } as { method: string },
    { routePath: '/admin/users', routeType: 'render', renderSource: 'react-server-components' },
  );
  assert.ok(entry);
  assert.equal(entry.msg, 'server request error');
  assert.equal(entry.errName, 'PrismaClientKnownRequestError');
  assert.deepEqual(entry.tags, {
    kind: 'server',
    routePath: '/admin/users',
    routeType: 'render',
    renderSource: 'react-server-components',
    method: 'GET',
    digest: '2481633011',
  });
  assert.deepEqual(
    entry.frames.map((f) => f.function),
    ['Page', 'getStudents'],
  );
  const all = JSON.stringify(entry);
  assert.ok(!all.includes('alice'));
  assert.ok(!all.includes('01700000000'));
  assert.ok(!all.includes('q='));
});

test("Next's own control flow (redirect, notFound) is not an error", () => {
  for (const digest of [
    'NEXT_REDIRECT;replace;/login?next=%2Fadmin;307;',
    'NEXT_HTTP_ERROR_FALLBACK;404',
    'DYNAMIC_SERVER_USAGE',
  ]) {
    assert.equal(
      serverErrorEntry(Object.assign(new Error('x'), { digest }), { method: 'GET' }, {}),
      null,
    );
  }
});

test('odd values are dropped, not passed on', () => {
  const entry = serverErrorEntry(
    'a thrown string with alice@example.com',
    { method: 'get me' },
    { routePath: '/admin/users?q=alice', routeType: 'other', renderSource: 1 },
  );
  assert.ok(entry);
  assert.deepEqual(entry.tags, { kind: 'server' });
  assert.equal(entry.errName, 'Error');
  assert.deepEqual(entry.frames, []);
  assert.ok(!JSON.stringify(entry).includes('alice'));
});
