import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedResourceUrl } from '@sirat/shared';
import { createHttpSource } from './index.ts';
import { DataRequestError, type ApiGet, type ApiResult } from './request.ts';

function fakeApi(answers: Record<string, ApiResult>): ApiGet & { calls: string[] } {
  const calls: string[] = [];
  const get = (async (path: string) => {
    calls.push(path);
    return answers[path] ?? { status: 404, body: null };
  }) as ApiGet & { calls: string[] };
  get.calls = calls;
  return get;
}

const item = {
  id: '0190f000-0000-7000-8000-0000000000aa',
  title: 'Leadership basics',
  description: 'A free course',
  url: 'https://learn.example.org/course/1',
  kind: 'course',
};
const adminItem = {
  ...item,
  category: 'activist',
  position: 10,
  status: 'live',
  archivedAt: null,
  createdAt: '2026-12-16T04:00:00.000Z',
  updatedAt: '2026-12-16T04:00:00.000Z',
  authorName: 'Admin',
};
const page = (items: unknown[], pageSize = 20) => ({
  status: 200,
  body: { items, page: 1, pageSize, total: items.length },
});

test('student.listResources picks the fields one by one and sends only set paging', async () => {
  const get = fakeApi({
    '/resources?page=1&pageSize=20': page([
      { ...item, position: 3, canary: 'x', createdById: 'y' },
    ]),
  });
  const result = await createHttpSource(get).student.listResources({ page: 1, pageSize: 20 });
  assert.deepEqual(result, { items: [item], page: 1, pageSize: 20, total: 1 });
});

test('student.listResources refuses a link that is not plain https, and a bad kind', async () => {
  for (const bad of [
    { ...item, url: 'javascript:alert(1)' },
    { ...item, url: 'http://learn.example.org/' },
    { ...item, url: 'https://user:pw@learn.example.org/' },
    { ...item, kind: 'podcast' },
    { ...item, description: 3 },
  ]) {
    const get = fakeApi({ '/resources?page=1&pageSize=20': page([bad]) });
    await assert.rejects(
      createHttpSource(get).student.listResources({ page: 1, pageSize: 20 }),
      DataRequestError,
    );
  }
});

test('admin.listResources sends the status filter and keeps the admin fields only', async () => {
  const get = fakeApi({
    '/admin/resources?page=2&pageSize=10&status=archived': page(
      [{ ...adminItem, canary: 'x' }],
      10,
    ),
  });
  const result = await createHttpSource(get).admin.listResources({
    page: 2,
    pageSize: 10,
    status: 'archived',
  });
  assert.deepEqual(result.items, [adminItem]);
  await assert.rejects(
    createHttpSource(
      fakeApi({
        '/admin/resources?page=1&pageSize=10': page([{ ...adminItem, position: '1' }], 10),
      }),
    ).admin.listResources({ page: 1, pageSize: 10 }),
    DataRequestError,
  );
});

test('isAllowedResourceUrl: https with a real host only', () => {
  for (const ok of [
    'https://learn.example.org/',
    'https://www.youtube.com/watch?v=abc',
    'https://drive.example.com/file/d/1/view#page=2',
  ])
    assert.equal(isAllowedResourceUrl(ok), true, ok);
  for (const bad of [
    '',
    'learn.example.org',
    'http://learn.example.org/',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https://user:pw@learn.example.org/',
    'https://localhost/',
    'https://learn.example.org/a b',
    `https://learn.example.org/${'x'.repeat(2000)}`,
  ])
    assert.equal(isAllowedResourceUrl(bad), false, bad);
});
