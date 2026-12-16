import { Inject, Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { errorLogFields } from '../../common/all-exceptions.filter';
import { withTimeout } from '../../common/with-timeout';
import type { EnvVars } from '../../config/env';
import { REDIS_QUEUE } from '../../redis/redis.module';
import { PDF_PENDING_STATES } from '../pdf/pdf-jobs';
import {
  CERTIFICATE_PDF_JOB,
  CERTIFICATE_PDF_JOB_OPTIONS,
  certificatePdfJobId,
  certificatePdfQueueName,
  type CertificatePdfJobData,
} from './certificate-pdf-queue';

const ENQUEUE_TIMEOUT_MS = 2_000;

/** API side of the certificate PDF: puts the render job on the queue (the worker does the rest). */
@Injectable()
export class CertificatePdfQueue implements OnApplicationShutdown {
  private readonly logger = new Logger(CertificatePdfQueue.name);
  private readonly queue: Queue<CertificatePdfJobData>;

  constructor(
    @Inject(REDIS_QUEUE) private readonly redis: Redis,
    config: ConfigService<EnvVars, true>,
  ) {
    this.queue = new Queue<CertificatePdfJobData>(certificatePdfQueueName(config), {
      connection: redis,
    });
  }

  /**
   * Queues one render, unless the previous minute's job for this certificate and language is still pending. False
   * when the queue Redis is unreachable: the caller answers 503 and the page offers to try again.
   */
  async render(data: CertificatePdfJobData, now: Date = new Date()): Promise<boolean> {
    const jobId = certificatePdfJobId(data, now);
    if (this.redis.status !== 'ready') {
      this.logger.error({ msg: 'certificate pdf job not queued: queue Redis not ready', jobId });
      return false;
    }
    try {
      const previous = certificatePdfJobId(data, new Date(now.getTime() - 60_000));
      const state = await withTimeout(this.queue.getJobState(previous), ENQUEUE_TIMEOUT_MS);
      if (PDF_PENDING_STATES.has(state)) return true;
      await withTimeout(
        this.queue.add(CERTIFICATE_PDF_JOB, data, { ...CERTIFICATE_PDF_JOB_OPTIONS, jobId }),
        ENQUEUE_TIMEOUT_MS,
      );
      return true;
    } catch (e) {
      this.logger.error({ msg: 'certificate pdf job not queued', jobId, ...errorLogFields(e) });
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue.close();
  }
}
