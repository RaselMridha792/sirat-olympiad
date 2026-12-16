import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import Redis from 'ioredis';
import { errorLogFields } from '../../common/all-exceptions.filter';
import type { EnvVars } from '../../config/env';
import { PrismaModule } from '../../prisma/prisma.module';
import { QUEUE_REDIS_OPTIONS, REDIS_CACHE, RedisModule } from '../../redis/redis.module';
import { renderCertificatePdf } from './certificate-pdf';
import { CertificatePdfReader, type CertificatePdfData } from './certificate-pdf-reader';
import {
  CERTIFICATE_PDF_JOB,
  CERTIFICATE_PDF_TTL_SECONDS,
  certificatePdfKey,
  certificatePdfQueueName,
  certificatePdfVersion,
  type CertificatePdfJobData,
} from './certificate-pdf-queue';

export type CertificatePdfOutcome = 'stored' | 'skipped';

const LOCALES: readonly string[] = ['bn', 'en'];

/**
 * Worker side of the certificate PDF (the `worker` service), CERTIFICATE_PDF_CONCURRENCY renders at a time (default 2;
 * CPU work, ~0.1 s each). Idempotent: it reads the certificate as it is now (the owner checked again), renders it (the
 * same certificate gives the same bytes) and writes the version and the file to one key in a single MULTI, so a
 * re-run or a retry overwrites safely. A certificate revoked, gone or no longer the user's is skipped, not retried.
 * Any other error is logged here and rethrown with its NAME only (BullMQ keeps failedReason for 7 days).
 */
@Injectable()
export class CertificatePdfWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(CertificatePdfWorker.name);
  private connection?: Redis;
  private worker?: Worker<CertificatePdfJobData>;

  constructor(
    private readonly reader: CertificatePdfReader,
    @Inject(REDIS_CACHE) private readonly cache: Redis,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  onModuleInit(): void {
    this.connection = new Redis(this.config.get('REDIS_QUEUE_URL', { infer: true }), {
      ...QUEUE_REDIS_OPTIONS,
    });
    this.connection.on('error', () => undefined); // BullMQ reconnects; job failures are logged below
    this.worker = new Worker<CertificatePdfJobData>(
      certificatePdfQueueName(this.config),
      (job) => this.process(job),
      {
        connection: this.connection,
        concurrency: this.config.get('CERTIFICATE_PDF_CONCURRENCY', { infer: true }) ?? 2,
      },
    );
    this.worker.on('failed', (job, err) =>
      this.logger.warn({
        msg: 'certificate pdf job failed',
        jobId: job?.id,
        attempt: job?.attemptsMade,
        ...errorLogFields(err),
      }),
    );
  }

  async process(
    job: Pick<Job<CertificatePdfJobData>, 'id' | 'name' | 'data'>,
  ): Promise<CertificatePdfOutcome> {
    if (job.name !== CERTIFICATE_PDF_JOB)
      throw new UnrecoverableError(`unknown certificate pdf job ${job.name}`);
    const { userId, certificateId, locale } = job.data;
    if (!LOCALES.includes(locale))
      throw new UnrecoverableError('certificate pdf job: unknown locale');
    try {
      let data: CertificatePdfData;
      try {
        data = await this.reader.forOwner(userId, certificateId, locale);
      } catch (e) {
        if (
          e instanceof NotFoundException ||
          e instanceof ForbiddenException ||
          e instanceof ConflictException
        ) {
          this.logger.log({
            msg: 'certificate pdf skipped: not printable for this user now',
            jobId: job.id,
          });
          return 'skipped';
        }
        throw e;
      }
      const pdf = await renderCertificatePdf(data.input, locale);
      const key = certificatePdfKey(certificateId, locale);
      const results = await this.cache
        .multi()
        .hset(key, 'v', certificatePdfVersion(data, locale), 'pdf', Buffer.from(pdf))
        .expire(key, CERTIFICATE_PDF_TTL_SECONDS)
        .exec();
      const failed = results?.find(([err]) => err)?.[0];
      if (!results || failed) throw failed ?? new Error('the cache write was discarded');
      this.logger.log({ msg: 'certificate pdf stored', jobId: job.id, bytes: pdf.length });
      return 'stored';
    } catch (e) {
      // The details go to this log only (errorLogFields); BullMQ keeps the name alone as failedReason.
      this.logger.error({ msg: 'certificate pdf job error', jobId: job.id, ...errorLogFields(e) });
      throw new Error(`certificate render failed: ${e instanceof Error ? e.name : typeof e}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close(); // lets a running render finish
    this.connection?.disconnect();
  }
}

/** Registered in worker.ts only. */
@Module({
  imports: [PrismaModule, RedisModule],
  providers: [CertificatePdfReader, CertificatePdfWorker],
})
export class CertificatePdfWorkerModule {}
