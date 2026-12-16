import { createHash } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { JobsOptions } from 'bullmq';
import type { EnvVars } from '../../../config/env';
import { PDF_FILE_TTL_SECONDS, PDF_JOB_OPTIONS, pdfJobMinute } from '../../pdf/pdf-jobs';
import type { ReceiptPdfInput } from './receipt-pdf';
import type { ReceiptPdfLocale } from './receipt-pdf.texts';

/** The payment receipt PDF on the queue Redis (S13): its own queue, like the admit card's and the certificate's. */
export const RECEIPT_PDF_QUEUE = 'receipt-pdf';
/** RECEIPT_PDF_QUEUE, or RECEIPT_PDF_QUEUE_NAME (tests give each run its own, as for the other queues). */
export const receiptPdfQueueName = (config: ConfigService<EnvVars, true>): string =>
  config.get('RECEIPT_PDF_QUEUE_NAME', { infer: true }) || RECEIPT_PDF_QUEUE;

export const RECEIPT_PDF_JOB = 'render';

/**
 * The layout's version, part of a file's version (below): bump it with any change to receipt-pdf.ts or its texts,
 * so a file made by the older layout is never served after a deploy. Kept here, so the API never loads the renderer.
 */
export const RECEIPT_PDF_LAYOUT = 1;

/** Ids only: the worker reads the payment itself (and checks the owner and the status again). */
export interface ReceiptPdfJobData {
  userId: string;
  paymentId: string;
  locale: ReceiptPdfLocale;
}

export const RECEIPT_PDF_JOB_OPTIONS: JobsOptions = PDF_JOB_OPTIONS;
export const RECEIPT_PDF_TTL_SECONDS = PDF_FILE_TTL_SECONDS;

/** One cache-Redis hash per payment and language: field `v` the version it was made from, `pdf` the bytes. */
export const receiptPdfKey = (paymentId: string, locale: ReceiptPdfLocale): string =>
  `receipt-pdf:v1:${paymentId}:${locale}`;

/** The version of the file: a hash of everything printed, the language and the layout. */
export function receiptPdfVersion(input: ReceiptPdfInput, locale: ReceiptPdfLocale): string {
  return createHash('sha256')
    .update(JSON.stringify({ layout: RECEIPT_PDF_LAYOUT, locale, input }))
    .digest('hex')
    .slice(0, 32);
}

/** One job per payment, language and minute (and none while the previous minute's is still pending). */
export const receiptPdfJobId = (data: ReceiptPdfJobData, now: Date): string =>
  `receipt-pdf.${data.paymentId}.${data.locale}.${pdfJobMinute(now)}`;
