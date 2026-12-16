import { ApiRequestError } from '../../lib/api.ts';

export type BlockProblem = 'reason' | 'self' | 'adminTarget' | 'notFound' | 'failed';

const BY_CODE: Record<string, BlockProblem> = { self: 'self', admin_target: 'adminTarget' };

/** Which message a refused block or unblock gets (06-API "Admin students list", block). Pure, for node --test. */
export function blockProblem(error: unknown): BlockProblem {
  if (!(error instanceof ApiRequestError)) return 'failed';
  const details = Array.isArray(error.body?.details) ? (error.body.details as unknown[]) : [];
  for (const code of details) {
    const problem = typeof code === 'string' ? BY_CODE[code] : undefined;
    if (problem) return problem;
  }
  if (error.status === 404) return 'notFound';
  return error.status === 400 ? 'reason' : 'failed';
}
