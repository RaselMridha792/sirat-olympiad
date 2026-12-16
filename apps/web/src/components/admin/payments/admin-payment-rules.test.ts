import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  adminPaymentsMessages,
  adminSettingsMessages,
} from '../../../i18n/messages/admin-payments.ts';
import {
  actionProblem,
  dhakaInputToIso,
  isoToDhakaInput,
  parseFeeTaka,
  planWindow,
  validReason,
  validTrxId,
} from './admin-payment-rules.ts';

test('the fee is whole taka from 10 to 10,000, sent as paisa; Bangla digits and thousands commas work', () => {
  assert.equal(parseFeeTaka('400'), 40000);
  assert.equal(parseFeeTaka(' 1,000 '), 100000);
  assert.equal(parseFeeTaka('৪৫০'), 45000);
  assert.equal(parseFeeTaka('10'), 1000);
  assert.equal(parseFeeTaka('10000'), 1000000);
  for (const bad of ['', '9', '10001', '400.50', '-400', '4e2', 'abc', '100000'])
    assert.equal(parseFeeTaka(bad), null, bad);
});

test('trx_id and reasons follow the API rules', () => {
  assert.equal(validTrxId(' 2b7f1c9a-1d2e-4f00-9a1b-0123456789ab '), true);
  for (const bad of ['short', 'has space inside', 'x'.repeat(65), 'semi;colon'])
    assert.equal(validTrxId(bad), false, bad);
  assert.equal(validReason('  checked  ', 3, 200), true);
  assert.equal(validReason('ab', 3, 200), false);
  assert.equal(validReason('x'.repeat(201), 3, 200), false);
});

test('refusals map to the forms own texts, never the API message', () => {
  const answer = (status: number, code: string) => ({
    status,
    body: { statusCode: status, code, message: 'ignored' },
  });
  assert.equal(actionProblem(answer(409, 'SETTING_CHANGED')), 'SETTING_CHANGED');
  assert.equal(actionProblem(answer(409, 'RECONCILE_NOT_ALLOWED')), 'RECONCILE_NOT_ALLOWED');
  assert.equal(actionProblem(answer(409, 'TRX_ID_IN_USE')), 'TRX_ID_IN_USE');
  assert.equal(actionProblem(answer(400, 'SETTING_INVALID')), 'invalid');
  assert.equal(actionProblem(answer(403, 'FORBIDDEN')), 'denied');
  assert.equal(actionProblem(answer(429, 'TOO_MANY_REQUESTS')), 'busy');
  assert.equal(actionProblem(answer(500, 'INTERNAL_SERVER_ERROR')), 'busy');
  assert.equal(actionProblem(null), 'network');
});

test('every problem has a bn and an en text in both admin forms that can show it', () => {
  for (const m of [adminSettingsMessages.en, adminSettingsMessages.bn])
    for (const p of ['SETTING_CHANGED', 'invalid', 'denied', 'busy', 'network'] as const)
      assert.ok(m.errors[p].length > 5, p);
  for (const m of [adminPaymentsMessages.en, adminPaymentsMessages.bn])
    for (const p of [
      'RECONCILE_NOT_ALLOWED',
      'TRX_ID_IN_USE',
      'denied',
      'busy',
      'network',
    ] as const)
      assert.ok(m.reconcile.errors[p].length > 5, p);
});

test('registration dates: Dhaka time in the form, UTC in the API; empty means not set', () => {
  assert.equal(dhakaInputToIso('2026-12-25T10:00'), '2026-12-25T04:00:00.000Z');
  assert.equal(dhakaInputToIso('2027-01-01T03:30'), '2026-12-31T21:30:00.000Z');
  assert.equal(dhakaInputToIso(''), null);
  assert.equal(dhakaInputToIso('  '), null);
  assert.equal(dhakaInputToIso('2026-02-31T10:00'), undefined);
  assert.equal(dhakaInputToIso('2026-12-25T24:00'), undefined);
  assert.equal(dhakaInputToIso('25/12/2026 10:00'), undefined);
  assert.equal(isoToDhakaInput('2026-12-25T04:00:00.000Z'), '2026-12-25T10:00');
  assert.equal(isoToDhakaInput('2026-12-31T21:30:00.000Z'), '2027-01-01T03:30');
  assert.equal(isoToDhakaInput(null), '');
  assert.equal(isoToDhakaInput('nonsense'), '');
  assert.equal(
    dhakaInputToIso(isoToDhakaInput('2026-11-25T00:00:00.000Z')),
    '2026-11-25T00:00:00.000Z',
  );
});

test('registration dates: opens before closes, unchanged is refused, and the PUT order follows the API check', () => {
  const none = { opens: null, closes: null };
  assert.deepEqual(planWindow(none, { opens: 'x', closes: '' }), { problem: 'dateInvalid' });
  assert.deepEqual(planWindow(none, { opens: '2026-12-25T10:00', closes: '2026-12-25T10:00' }), {
    problem: 'order',
  });
  assert.deepEqual(planWindow(none, { opens: '', closes: '' }), { problem: 'unchanged' });

  // First time: open first, then close.
  const first = planWindow(none, { opens: '2026-12-25T10:00', closes: '2027-01-10T23:59' });
  assert.ok('steps' in first);
  assert.deepEqual(
    first.steps.map((s) => s.key),
    ['registration_opens_at', 'registration_closes_at'],
  );
  assert.equal(first.steps[0]?.expected, null);

  // Both later, the new open after the stored close: close first.
  const current = { opens: '2026-12-25T04:00:00.000Z', closes: '2027-01-10T17:59:00.000Z' };
  const later = planWindow(current, { opens: '2027-02-01T10:00', closes: '2027-02-20T10:00' });
  assert.ok('steps' in later);
  assert.deepEqual(
    later.steps.map((s) => s.key),
    ['registration_closes_at', 'registration_opens_at'],
  );
  assert.equal(later.steps[0]?.expected, current.closes);

  // Only the close changes: one PUT; clearing a date sends null.
  const onlyClose = planWindow(current, { opens: '2026-12-25T10:00', closes: '' });
  assert.ok('steps' in onlyClose);
  assert.deepEqual(onlyClose.steps, [
    { key: 'registration_closes_at', value: null, expected: current.closes },
  ]);
});
