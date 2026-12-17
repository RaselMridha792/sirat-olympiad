import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorName, normalizePath, stackFrames, stripMessage } from './stack.ts';

test('a path loses its values: ids, codes, the query and the hash', () => {
  assert.equal(
    normalizePath('/admin/exams/3f2b8c1e-1d2a-4b3c-9d4e-5f6a7b8c9d0e/edit?q=alice#top'),
    '/admin/exams/:id/edit',
  );
  assert.equal(normalizePath('/verify/AB12CD34'), '/verify/:value');
  assert.equal(normalizePath('/dashboard/resources'), '/dashboard/resources');
});

test('an error name is kept only in its usual shape', () => {
  assert.equal(errorName('TypeError'), 'TypeError');
  assert.equal(errorName('ChunkLoadError'), 'ChunkLoadError');
  assert.equal(errorName('alice@example.com'), 'Error');
  assert.equal(errorName(undefined), 'Error');
});

test('the V8 header with its message, even over several lines, is cut off', () => {
  const stack =
    'TypeError: no user alice@example.com\nphone 01700000000\n    at load (https://site.test/_next/static/chunks/a.js:1:20)';
  const rest = stripMessage(stack, 'no user alice@example.com\nphone 01700000000');
  assert.ok(!rest.includes('alice'));
  assert.ok(!rest.includes('01700000000'));
  assert.equal(stackFrames(rest).length, 1);
});

test('V8 frames: oldest first, the page origin and query dropped, in_app for the site bundle', () => {
  const frames = stackFrames(
    [
      'Error: x',
      '    at render (https://sirat.test/_next/static/chunks/app/page-1a2b.js?v=3:1:2345)',
      '    at async Promise.all (index 0)',
      '    at https://sirat.test/admin/users/3f2b8c1e-1d2a-4b3c-9d4e-5f6a7b8c9d0e:10:5',
      '    at /app/node_modules/@sirat/ui/dist/index.js:4:9',
      '    at Object.<anonymous> (/app/apps/web/.next/server/chunks/12.js:1:99)',
    ].join('\n'),
  );
  assert.deepEqual(frames, [
    {
      function: 'Object.<anonymous>',
      filename: '/app/apps/web/.next/server/chunks/12.js',
      lineno: 1,
      colno: 99,
      in_app: true,
    },
    {
      function: '?',
      filename: '/app/node_modules/@sirat/ui/dist/index.js',
      lineno: 4,
      colno: 9,
      in_app: false,
    },
    { function: '?', filename: '/admin/users/:id', lineno: 10, colno: 5, in_app: false },
    {
      function: 'render',
      filename: '/_next/static/chunks/app/page-1a2b.js',
      lineno: 1,
      colno: 2345,
      in_app: true,
    },
  ]);
});

test('Firefox and Safari frames, and extensions', () => {
  const frames = stackFrames(
    [
      'load/<@https://sirat.test/_next/static/chunks/b.js:2:30',
      'global code@https://sirat.test/_next/static/chunks/c.js:1:1',
      'inject@chrome-extension://abcdef/content.js:5:6',
      '@moz-extension://1234/x.js:1:1',
    ].join('\n'),
  );
  assert.deepEqual(
    frames.map((f) => [f.function, f.filename, f.in_app]),
    [
      ['?', '<extension>', false],
      ['inject', '<extension>', false],
      ['global code', '/_next/static/chunks/c.js', true],
      ['load/<', '/_next/static/chunks/b.js', true],
    ],
  );
});

test('lines that are not frames never pass, even when they look a little like one', () => {
  assert.deepEqual(
    stackFrames(
      [
        'Error: contact alice@example.com:1:2',
        'see me@mail.example.org:12:3',
        '    at eval (eval at <anonymous> (https://s.test/a.js:1:2), <anonymous>:1:1)',
        'not a frame at all',
      ].join('\n'),
    ),
    [],
  );
});

test("a Windows path (a developer's machine) is read as a server path", () => {
  assert.deepEqual(
    stackFrames('    at <unknown> (G:\\repo\\apps\\web\\.next\\server\\chunks\\a._.js:1:69)'),
    [
      {
        function: '<unknown>',
        filename: '/repo/apps/web/.next/server/chunks/a._.js',
        lineno: 1,
        colno: 69,
        in_app: true,
      },
    ],
  );
});

test('a function name outside the usual characters becomes ?', () => {
  const [frame] = stackFrames('    at {"email":"a@b.c"} (/app/.next/server/x.js:1:2)');
  assert.equal(frame?.function, '?');
});
