import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiRequestError } from '../../lib/api.ts';
import { blockProblem } from './block-problem.ts';

const refused = (status: number, details?: unknown) =>
  new ApiRequestError(status, { statusCode: status, code: 'X', message: 'x', details });

test('each refusal of a block or unblock gets its own message', () => {
  assert.equal(blockProblem(refused(409, ['self'])), 'self');
  assert.equal(blockProblem(refused(409, ['admin_target'])), 'adminTarget');
  assert.equal(blockProblem(refused(400)), 'reason');
  assert.equal(blockProblem(refused(404)), 'notFound');
  assert.equal(blockProblem(refused(403)), 'failed');
  assert.equal(blockProblem(refused(409, ['something_else'])), 'failed');
  assert.equal(blockProblem(refused(429)), 'failed');
  assert.equal(blockProblem(new TypeError('Failed to fetch')), 'failed');
});
