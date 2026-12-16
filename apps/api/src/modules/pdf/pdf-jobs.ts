import type { JobsOptions } from 'bullmq';

/**
 * The rules every PDF queue shares (the admit card, the certificate; the lead's review of #45).
 *
 * 3 tries, 2 s apart and doubling (the student is waiting on the page); a failed job is kept 7 days, so ops-check
 * sees it. A re-run is safe: it renders the current data again and overwrites the same key with the same bytes.
 */
export const PDF_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2_000 },
  removeOnComplete: true,
  removeOnFail: { age: 7 * 86_400 },
};

/**
 * How long a rendered file stays in the cache Redis: the page polls for at most ~45 s and downloads at once. Short,
 * because the cache Redis (allkeys-lru) also holds the sessions and the login limits: a burst of PDFs must never
 * push those out (the lead: 180 s, not 600).
 */
export const PDF_FILE_TTL_SECONDS = 180;

/** A job in one of these states will still render: a later request waits for it instead of queueing another. */
export const PDF_PENDING_STATES: ReadonlySet<string> = new Set([
  'waiting',
  'active',
  'delayed',
  'prioritized',
  'waiting-children',
]);

/** The minute a request falls in: a job id per user (or file), language and minute bounds the renders. */
export const pdfJobMinute = (now: Date): number => Math.floor(now.getTime() / 60_000);
