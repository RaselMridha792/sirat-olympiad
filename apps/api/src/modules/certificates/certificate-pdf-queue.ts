import { createHash } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { JobsOptions } from 'bullmq';
import type { EnvVars } from '../../config/env';
import { PDF_FILE_TTL_SECONDS, PDF_JOB_OPTIONS, pdfJobMinute } from '../pdf/pdf-jobs';
import type { CertificatePdfLocale } from './certificate-pdf.texts';
import type { CertificatePdfData } from './certificate-pdf-reader';

/** The certificate PDF on the queue Redis (core C2): its own queue, so a long issue run never delays a download. */
export const CERTIFICATE_PDF_QUEUE = 'certificate-pdf';
/** CERTIFICATE_PDF_QUEUE, or CERTIFICATE_PDF_QUEUE_NAME (tests give each run its own, as for the other queues). */
export const certificatePdfQueueName = (config: ConfigService<EnvVars, true>): string =>
  config.get('CERTIFICATE_PDF_QUEUE_NAME', { infer: true }) || CERTIFICATE_PDF_QUEUE;

export const CERTIFICATE_PDF_JOB = 'render';

/**
 * The layout's version, part of a file's version (below): bump it with any change to certificate-pdf.ts or its
 * texts, so a file made by the older layout is never served after a deploy. Kept here, so the API never loads the
 * renderer.
 */
export const CERTIFICATE_PDF_LAYOUT = 1;

/** Ids only: the worker reads the certificate itself (and checks the owner again). */
export interface CertificatePdfJobData {
  userId: string;
  certificateId: string;
  locale: CertificatePdfLocale;
}

export const CERTIFICATE_PDF_JOB_OPTIONS: JobsOptions = PDF_JOB_OPTIONS;
export const CERTIFICATE_PDF_TTL_SECONDS = PDF_FILE_TTL_SECONDS;

/** One cache-Redis hash per certificate and language: field `v` the version it was made from, `pdf` the bytes. */
export const certificatePdfKey = (certificateId: string, locale: CertificatePdfLocale): string =>
  `certificate-pdf:v1:${certificateId}:${locale}`;

/**
 * The version of the file: a hash of everything printed (the certificate, the template version's id and its images'
 * SHA-256, the verify link, the language and the layout), so a file is served only while it still matches.
 */
export function certificatePdfVersion(
  data: CertificatePdfData,
  locale: CertificatePdfLocale,
): string {
  const { template, ...rest } = data.input;
  const printed = {
    ...rest,
    template: template && {
      title: template.title,
      body: template.body,
      signatories: template.signatories.map((s) => ({ name: s.name, title: s.title })),
    },
  };
  return createHash('sha256')
    .update(
      JSON.stringify({
        layout: CERTIFICATE_PDF_LAYOUT,
        locale,
        printed,
        templateId: data.templateId,
        images: data.imageHashes,
      }),
    )
    .digest('hex')
    .slice(0, 32);
}

/** One job per certificate, language and minute (and none while the previous minute's is still pending). */
export const certificatePdfJobId = (data: CertificatePdfJobData, now: Date): string =>
  `certificate-pdf.${data.certificateId}.${data.locale}.${pdfJobMinute(now)}`;
