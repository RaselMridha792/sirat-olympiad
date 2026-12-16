import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { CertificatePdfStatus } from '@sirat/shared';
import type Redis from 'ioredis';
import { errorLogFields } from '../../common/all-exceptions.filter';
import { withTimeout } from '../../common/with-timeout';
import { REDIS_CACHE } from '../../redis/redis.module';
import type { CertificatePdfLocale } from './certificate-pdf.texts';
import { certificatePdfKey, certificatePdfVersion } from './certificate-pdf-queue';
import { CertificatePdfReader } from './certificate-pdf-reader';
import { CertificatePdfQueue } from './certificate-pdf.queue';

const CACHE_TIMEOUT_MS = 2_000;

/**
 * The certificate PDF, API side (core C2; 06-API "Certificates"). The caller's own certificate only: the reader
 * re-reads the account and the owner before anything is queued or served. The worker renders the file; it waits in
 * the cache Redis for 3 minutes under its version, and is served only while the certificate still matches it.
 */
@Injectable()
export class CertificatePdfService {
  private readonly logger = new Logger(CertificatePdfService.name);

  constructor(
    private readonly reader: CertificatePdfReader,
    private readonly queue: CertificatePdfQueue,
    @Inject(REDIS_CACHE) private readonly cache: Redis,
  ) {}

  /** `ready` when the file for the certificate as it is now is waiting; otherwise queues the render (`pending`). */
  async request(
    userId: string,
    certificateId: string,
    locale: CertificatePdfLocale,
  ): Promise<CertificatePdfStatus> {
    const data = await this.reader.forOwner(userId, certificateId, locale);
    const cached = await this.cached(certificateId, locale);
    if (cached?.version === certificatePdfVersion(data, locale)) return { status: 'ready' };
    if (!(await this.queue.render({ userId, certificateId, locale })))
      throw new ServiceUnavailableException(['pdf_unavailable']);
    return { status: 'pending' };
  }

  /**
   * The file and its serial (for the file name), or 404 pdf_not_ready. While there is no file the poll answers
   * without a database read (the same 404 for any id, so it tells nothing); a file is served only after the owner
   * and the certificate are re-read and match its version.
   */
  async file(
    userId: string,
    certificateId: string,
    locale: CertificatePdfLocale,
  ): Promise<{ pdf: Buffer; serial: string }> {
    const cached = await this.cached(certificateId, locale);
    if (!cached) throw new NotFoundException(['pdf_not_ready']);
    const data = await this.reader.forOwner(userId, certificateId, locale);
    if (cached.version !== certificatePdfVersion(data, locale))
      throw new NotFoundException(['pdf_not_ready']);
    return { pdf: cached.pdf, serial: data.input.serial };
  }

  private async cached(
    certificateId: string,
    locale: CertificatePdfLocale,
  ): Promise<{ version: string; pdf: Buffer } | null> {
    let fields: Array<Buffer | null>;
    try {
      fields = await withTimeout(
        this.cache.hmgetBuffer(certificatePdfKey(certificateId, locale), 'v', 'pdf'),
        CACHE_TIMEOUT_MS,
      );
    } catch (e) {
      this.logger.error({ msg: 'certificate pdf: cache Redis unavailable', ...errorLogFields(e) });
      throw new ServiceUnavailableException(['pdf_unavailable']);
    }
    const [version, pdf] = fields;
    return version && pdf ? { version: version.toString('latin1'), pdf } : null;
  }
}
