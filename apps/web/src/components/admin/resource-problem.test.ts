import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiRequestError } from '../../lib/api.ts';
import { parsePosition, resourceProblem } from './resource-problem.ts';

const refused = (status: number, details?: unknown) =>
  new ApiRequestError(status, { statusCode: status, code: 'X', message: 'x', details });

test('each refusal of a learning-resource write gets its own message', () => {
  assert.equal(resourceProblem(refused(409, ['stale'])), 'stale');
  assert.equal(resourceProblem(refused(409, ['archived'])), 'archived');
  assert.equal(resourceProblem(refused(409, ['not_archived'])), 'notArchived');
  assert.equal(resourceProblem(refused(400, ['nothing_to_update'])), 'nothingToUpdate');
  assert.equal(resourceProblem(refused(400, ['url_not_allowed'])), 'urlNotAllowed');
  assert.equal(resourceProblem(refused(400, ['kind must be one of …'])), 'invalid');
  assert.equal(resourceProblem(refused(403)), 'failed');
  assert.equal(resourceProblem(new TypeError('Failed to fetch')), 'failed');
});

test('the order field takes a whole number from 0 to 9999; empty is 0', () => {
  assert.equal(parsePosition(''), 0);
  assert.equal(parsePosition(' 15 '), 15);
  assert.equal(parsePosition('9999'), 9999);
  for (const bad of ['10000', '-1', '1.5', '1e3', 'ten', '১০'])
    assert.equal(parsePosition(bad), null, bad);
});
