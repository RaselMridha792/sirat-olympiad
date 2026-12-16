import { createHash } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { AdmitCard, AdmitCardPdfLocale } from '@sirat/shared';
import type { JobsOptions } from 'bullmq';
import type { EnvVars } from '../../config/env';
import {
  PDF_FILE_TTL_SECONDS,
  PDF_JOB_OPTIONS,
  PDF_PENDING_STATES,
  pdfJobMinute,
} from '../pdf/pdf-jobs';

/** The admit card PDF on the queue Redis (core A2): the API asks, the worker renders into the cache Redis. */
export const ADMIT_CARD_PDF_QUEUE = 'admit-card-pdf';
/** ADMIT_CARD_PDF_QUEUE, or ADMIT_CARD_PDF_QUEUE_NAME (tests give each run its own, as for the other queues). */
export const admitCardPdfQueueName = (config: ConfigService<EnvVars, true>): string =>
  config.get('ADMIT_CARD_PDF_QUEUE_NAME', { infer: true }) || ADMIT_CARD_PDF_QUEUE;

export const ADMIT_CARD_PDF_JOB = 'render';

/**
 * The layout's version, part of a file's version (below): bump it with any change to admit-card-pdf.ts or its texts,
 * so a file made by the older layout is never served after a deploy. Kept here, so the API never loads the renderer.
 */
export const ADMIT_CARD_PDF_LAYOUT = 1;

/** Ids only: the worker reads the card itself, so no personal data and never the participant ID reaches Redis jobs. */
export interface AdmitCardPdfJobData {
  userId: string;
  locale: AdmitCardPdfLocale;
}

/** The shared PDF job rules (pdf/pdf-jobs.ts): 3 tries with backoff, failures kept 7 days for ops-check. */
export const ADMIT_CARD_PDF_JOB_OPTIONS: JobsOptions = PDF_JOB_OPTIONS;

/** 180 s (pdf/pdf-jobs.ts): the file holds the full ID, and the cache Redis also holds the sessions. */
export const ADMIT_CARD_PDF_TTL_SECONDS = PDF_FILE_TTL_SECONDS;

/** A job in one of these states will still render: a later request waits for it instead of queueing another. */
export const ADMIT_CARD_PDF_PENDING_STATES = PDF_PENDING_STATES;

/**
 * One cache-Redis hash per user and language, so a student holds at most one file per language: field `v` is the
 * version it was made from, field `pdf` the bytes.
 */
export const admitCardPdfKey = (userId: string, locale: AdmitCardPdfLocale): string =>
  `admit-card-pdf:v1:${userId}:${locale}`;

/**
 * The version of the file a card makes: a hash of everything printed (the card with its participant ID, the language
 * and the layout). The API serves a cached file only when its version matches the card as it is now, so an edit (a
 * corrected name, an exam date) or a re-issued ID (payments P1b) is never answered with an old print. The version is
 * kept only next to the file in the cache Redis (which holds the ID itself); it is never in a job id or a log.
 */
export function admitCardPdfVersion(card: AdmitCard, locale: AdmitCardPdfLocale): string {
  return createHash('sha256')
    .update(JSON.stringify({ layout: ADMIT_CARD_PDF_LAYOUT, locale, card }))
    .digest('hex')
    .slice(0, 32);
}

/**
 * The job's id: one job per user, language and minute, so a double click queues one render. A request also skips
 * the add while the previous minute's job is still pending (AdmitCardPdfQueue.render), so a re-click during a backlog
 * never queues a second render. A failed job keeps its id for 7 days (ops-check); asking again later queues a fresh
 * one.
 */
export const admitCardPdfJobId = (data: AdmitCardPdfJobData, now: Date): string =>
  `admit-card-pdf.${data.userId}.${data.locale}.${pdfJobMinute(now)}`;
