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
import { errorLogFields } from '../../../common/all-exceptions.filter';
import type { EnvVars } from '../../../config/env';
import { PrismaModule } from '../../../prisma/prisma.module';
import { QUEUE_REDIS_OPTIONS, REDIS_CACHE, RedisModule } from '../../../redis/redis.module';
import { renderReceiptPdf, type ReceiptPdfInput } from './receipt-pdf';
import {
  RECEIPT_PDF_JOB,
  RECEIPT_PDF_TTL_SECONDS,
  receiptPdfKey,
  receiptPdfQueueName,
  receiptPdfVersion,
  type ReceiptPdfJobData,
} from './receipt-pdf-queue';
import { ReceiptReader } from './receipt-reader';

export type ReceiptPdfOutcome = 'stored' | 'skipped';

const LOCALES: readonly string[] = ['bn', 'en'];

/**
 * Worker side of the receipt PDF (the `worker` service), RECEIPT_PDF_CONCURRENCY renders at a time (default 2; CPU
 * work, ~0.1 s each). Idempotent: it reads the payment as it is now (the owner and the status checked again),
 * renders it (the same payment gives the same bytes) and writes the version and the file to one key in a single
 * MULTI, so a re-run or a retry overwrites safely. A payment gone, not paid or no longer the user's is skipped, not
 * retried. Logs the job id and the size only. Any other error is logged here and rethrown with its NAME only
 * (BullMQ keeps failedReason for 7 days).
 */
@Injectable()
export class ReceiptPdfWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(ReceiptPdfWorker.name);
  private connection?: Redis;
  private worker?: Worker<ReceiptPdfJobData>;

  constructor(
    private readonly reader: ReceiptReader,
    @Inject(REDIS_CACHE) private readonly cache: Redis,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  onModuleInit(): void {
    this.connection = new Redis(this.config.get('REDIS_QUEUE_URL', { infer: true }), {
      ...QUEUE_REDIS_OPTIONS,
    });
    this.connection.on('error', () => undefined); // BullMQ reconnects; job failures are logged below
    this.worker = new Worker<ReceiptPdfJobData>(
      receiptPdfQueueName(this.config),
      (job) => this.process(job),
      {
        connection: this.connection,
        concurrency: this.config.get('RECEIPT_PDF_CONCURRENCY', { infer: true }) ?? 2,
      },
    );
    this.worker.on('failed', (job, err) =>
      this.logger.warn({
        msg: 'receipt pdf job failed',
        jobId: job?.id,
        attempt: job?.attemptsMade,
        ...errorLogFields(err),
      }),
    );
  }

  async process(
    job: Pick<Job<ReceiptPdfJobData>, 'id' | 'name' | 'data'>,
  ): Promise<ReceiptPdfOutcome> {
    if (job.name !== RECEIPT_PDF_JOB)
      throw new UnrecoverableError(`unknown receipt pdf job ${job.name}`);
    const { userId, paymentId, locale } = job.data;
    if (!LOCALES.includes(locale)) throw new UnrecoverableError('receipt pdf job: unknown locale');
    try {
      let input: ReceiptPdfInput;
      try {
        input = await this.reader.forOwner(userId, paymentId);
      } catch (e) {
        if (
          e instanceof NotFoundException ||
          e instanceof ForbiddenException ||
          e instanceof ConflictException
        ) {
          this.logger.log({
            msg: 'receipt pdf skipped: no receipt for this user now',
            jobId: job.id,
          });
          return 'skipped';
        }
        throw e;
      }
      const pdf = await renderReceiptPdf(input, locale);
      const key = receiptPdfKey(paymentId, locale);
      const results = await this.cache
        .multi()
        .hset(key, 'v', receiptPdfVersion(input, locale), 'pdf', Buffer.from(pdf))
        .expire(key, RECEIPT_PDF_TTL_SECONDS)
        .exec();
      const failed = results?.find(([err]) => err)?.[0];
      if (!results || failed) throw failed ?? new Error('the cache write was discarded');
      this.logger.log({ msg: 'receipt pdf stored', jobId: job.id, bytes: pdf.length });
      return 'stored';
    } catch (e) {
      // The details go to this log only (errorLogFields); BullMQ keeps the name alone as failedReason.
      this.logger.error({ msg: 'receipt pdf job error', jobId: job.id, ...errorLogFields(e) });
      throw new Error(`receipt render failed: ${e instanceof Error ? e.name : typeof e}`);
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
  providers: [ReceiptReader, ReceiptPdfWorker],
})
export class ReceiptPdfWorkerModule {}
