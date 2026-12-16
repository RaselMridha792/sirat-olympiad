import { ApiRequestError } from '../../lib/api.ts';

export type ResourceProblem =
  'stale' | 'archived' | 'notArchived' | 'nothingToUpdate' | 'urlNotAllowed' | 'invalid' | 'failed';

const BY_CODE: Record<string, ResourceProblem> = {
  stale: 'stale',
  archived: 'archived',
  not_archived: 'notArchived',
  nothing_to_update: 'nothingToUpdate',
  url_not_allowed: 'urlNotAllowed',
};

/** Which message a refused learning-resource write gets (06-API "Learning resources"). Pure, for node --test. */
export function resourceProblem(error: unknown): ResourceProblem {
  if (!(error instanceof ApiRequestError)) return 'failed';
  const details = Array.isArray(error.body?.details) ? (error.body.details as unknown[]) : [];
  for (const code of details) {
    const problem = typeof code === 'string' ? BY_CODE[code] : undefined;
    if (problem) return problem;
  }
  return error.status === 400 ? 'invalid' : 'failed';
}

/** The order field as typed: a whole number from 0 to 9999, or null when it is not one. Empty means 0. */
export function parsePosition(value: string): number | null {
  const text = value.trim();
  if (text === '') return 0;
  if (!/^\d{1,4}$/.test(text)) return null;
  return Number(text);
}
