import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PaymentReceiptStatus } from '@sirat/shared';
import type Redis from 'ioredis';
import { errorLogFields } from '../../../common/all-exceptions.filter';
import { withTimeout } from '../../../common/with-timeout';
import { REDIS_CACHE } from '../../../redis/redis.module';
import { receiptPdfKey, receiptPdfVersion } from './receipt-pdf-queue';
import { ReceiptPdfQueue } from './receipt-pdf.queue';
import type { ReceiptPdfLocale } from './receipt-pdf.texts';
import { ReceiptReader } from './receipt-reader';

const CACHE_TIMEOUT_MS = 2_000;

/**
 * The payment receipt PDF, API side (S13; 06-API "Registration and payments"). The caller's own paid payment only:
 * the reader re-reads the account, the owner and the status before anything is queued or served. The worker renders
 * the file; it waits in the cache Redis for 3 minutes under its version, and is served only while the payment still
 * matches it (a payment refunded since is never served).
 */
@Injectable()
export class ReceiptPdfService {
  private readonly logger = new Logger(ReceiptPdfService.name);

  constructor(
    private readonly reader: ReceiptReader,
    private readonly queue: ReceiptPdfQueue,
    @Inject(REDIS_CACHE) private readonly cache: Redis,
  ) {}

  /** `ready` when the file for the payment as it is now is waiting; otherwise queues the render (`pending`). */
  async request(
    userId: string,
    paymentId: string,
    locale: ReceiptPdfLocale,
  ): Promise<PaymentReceiptStatus> {
    const input = await this.reader.forOwner(userId, paymentId);
    const cached = await this.cached(paymentId, locale);
    if (cached?.version === receiptPdfVersion(input, locale)) return { status: 'ready' };
    if (!(await this.queue.render({ userId, paymentId, locale })))
      throw new ServiceUnavailableException(['pdf_unavailable']);
    return { status: 'pending' };
  }

  /**
   * The file and its invoice number (for the file name), or 404 pdf_not_ready. While there is no file the poll
   * answers without a database read (the same 404 for any id, so it tells nothing); a file is served only after the
   * owner and the payment are re-read and match its version.
   */
  async file(
    userId: string,
    paymentId: string,
    locale: ReceiptPdfLocale,
  ): Promise<{ pdf: Buffer; invoiceNumber: string }> {
    const cached = await this.cached(paymentId, locale);
    if (!cached) throw new NotFoundException(['pdf_not_ready']);
    const input = await this.reader.forOwner(userId, paymentId);
    if (cached.version !== receiptPdfVersion(input, locale))
      throw new NotFoundException(['pdf_not_ready']);
    return { pdf: cached.pdf, invoiceNumber: input.invoiceNumber };
  }

  private async cached(
    paymentId: string,
    locale: ReceiptPdfLocale,
  ): Promise<{ version: string; pdf: Buffer } | null> {
    let fields: Array<Buffer | null>;
    try {
      fields = await withTimeout(
        this.cache.hmgetBuffer(receiptPdfKey(paymentId, locale), 'v', 'pdf'),
        CACHE_TIMEOUT_MS,
      );
    } catch (e) {
      this.logger.error({ msg: 'receipt pdf: cache Redis unavailable', ...errorLogFields(e) });
      throw new ServiceUnavailableException(['pdf_unavailable']);
    }
    const [version, pdf] = fields;
    return version && pdf ? { version: version.toString('latin1'), pdf } : null;
  }
}
