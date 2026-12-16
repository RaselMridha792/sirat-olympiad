import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trafficRange } from './traffic-range.ts';

test('no dates: the API default; one or both valid dates pass as typed', () => {
  assert.deepEqual(trafficRange({}), { query: {}, bad: false });
  assert.deepEqual(trafficRange({ from: '', to: '' }), { query: {}, bad: false });
  assert.deepEqual(trafficRange({ from: '2026-12-01' }), {
    query: { from: '2026-12-01' },
    bad: false,
  });
  assert.deepEqual(trafficRange({ from: '2026-12-01', to: '2026-12-16' }), {
    query: { from: '2026-12-01', to: '2026-12-16' },
    bad: false,
  });
  assert.deepEqual(trafficRange({ from: ['2026-12-01', 'x'] }), {
    query: { from: '2026-12-01' },
    bad: false,
  });
});

test('a date that does not exist, a reversed range or more than 366 days falls back with a notice', () => {
  for (const params of [
    { from: '2026-02-30' },
    { to: '16/12/2026' },
    { from: '2026-12-16', to: '2026-12-01' },
    { from: '2025-12-15', to: '2026-12-16' },
  ])
    assert.deepEqual(trafficRange(params), { query: {}, bad: true }, JSON.stringify(params));
  assert.equal(trafficRange({ from: '2025-12-16', to: '2026-12-16' }).bad, false); // 366 days
});
