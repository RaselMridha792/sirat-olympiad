import { test } from 'node:test';
import assert from 'node:assert/strict';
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

const report = {
  from: '2026-12-01',
  to: '2026-12-16',
  started: 12,
  registered: 7,
  sources: [
    { source: 'facebook', started: 9, registered: 5 },
    { source: null, started: 3, registered: 2 },
  ],
  campaigns: [{ source: 'facebook', medium: 'ads', campaign: null, started: 9, registered: 5 }],
};

test('admin.getTrafficSources sends only the set dates and picks the fields one by one', async () => {
  const get = fakeApi({
    '/admin/traffic-sources?from=2026-12-01': {
      status: 200,
      body: {
        ...report,
        canary: 'x',
        sources: report.sources.map((s) => ({ ...s, emails: ['a@b.c'] })),
      },
    },
    '/admin/traffic-sources': { status: 200, body: report },
  });
  const source = createHttpSource(get);
  assert.deepEqual(await source.admin.getTrafficSources({ from: '2026-12-01' }), report);
  assert.deepEqual(await source.admin.getTrafficSources({}), report);
  assert.deepEqual(get.calls, ['/admin/traffic-sources?from=2026-12-01', '/admin/traffic-sources']);
});

test('admin.getTrafficSources refuses a value the API never stores, and a refusal', async () => {
  for (const bad of [
    { ...report, sources: [{ source: '<b>x</b>', started: 1, registered: 0 }] },
    { ...report, campaigns: [{ ...report.campaigns[0], source: null }] },
    { ...report, started: -1 },
    { ...report, from: '1 Dec' },
  ]) {
    const get = fakeApi({ '/admin/traffic-sources': { status: 200, body: bad } });
    await assert.rejects(createHttpSource(get).admin.getTrafficSources({}), DataRequestError);
  }
  const refused = fakeApi({
    '/admin/traffic-sources': { status: 400, body: { details: ['bad_range'] } },
  });
  await assert.rejects(createHttpSource(refused).admin.getTrafficSources({}), DataRequestError);
});
