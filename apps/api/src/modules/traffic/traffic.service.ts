import { ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import type { TrafficSourcesReport } from '@sirat/shared';
import type Redis from 'ioredis';
import { withTimeout } from '../../common/with-timeout';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS_CACHE } from '../../redis/redis.module';
import { buildReport, dhakaRange, type CountRow } from './traffic-report';

const CACHE_TTL_S = 60;
const REDIS_TIMEOUT_MS = 300;
const STAFF = new Set(['admin', 'manager']);

/**
 * Traffic sources (M11; 06-API "Traffic sources"): registrations started and completed per campaign in a Dhaka-day
 * range. "Started" counts registration attempts by when they began (their campaign from the `sirat_utm` cookie);
 * "registered" counts registrations by when they completed (the campaign copied to the account). Reads only; one
 * REPEATABLE READ snapshot so the two counts agree; each range cached 60 s in the cache Redis.
 */
@Injectable()
export class TrafficService {
  private readonly logger = new Logger(TrafficService.name);
  private lastWarnAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CACHE) private readonly redis: Redis,
  ) {}

  async report(
    actorId: string,
    query: { from?: string; to?: string },
    now: Date = new Date(),
  ): Promise<TrafficSourcesReport> {
    await this.assertStaff(actorId);
    const range = dhakaRange(query.from, query.to, now);
    const key = `traffic-sources:v1:${range.from}:${range.to}`;
    const cached = await this.safe(() => this.redis.get(key));
    if (cached) return JSON.parse(cached) as TrafficSourcesReport;

    const [started, registered] = await this.prisma.$transaction(
      [
        this.prisma.$queryRaw<CountRow[]>`
          SELECT "utm_source" AS "source", "utm_medium" AS "medium", "utm_campaign" AS "campaign",
                 count(*)::int AS "n"
          FROM "pending_registrations"
          WHERE "created_at" >= ${range.start} AND "created_at" < ${range.end}
          GROUP BY 1, 2, 3`,
        this.prisma.$queryRaw<CountRow[]>`
          SELECT u."utm_source" AS "source", u."utm_medium" AS "medium", u."utm_campaign" AS "campaign",
                 count(*)::int AS "n"
          FROM "registrations" r JOIN "users" u ON u."id" = r."user_id"
          WHERE r."created_at" >= ${range.start} AND r."created_at" < ${range.end}
          GROUP BY 1, 2, 3`,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const report = buildReport(range, started, registered);
    await this.safe(() => this.redis.set(key, JSON.stringify(report), 'EX', CACHE_TTL_S));
    return report;
  }

  /** Roles come from the token (15 min): every call re-reads them, so a demoted or blocked user stops at once. */
  private async assertStaff(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isBlocked: true },
    });
    if (!user || !STAFF.has(user.role) || user.isBlocked)
      throw new ForbiddenException('Forbidden resource');
  }

  private async safe<T>(op: () => Promise<T>): Promise<T | undefined> {
    try {
      return await withTimeout(op(), REDIS_TIMEOUT_MS);
    } catch (e) {
      const now = Date.now();
      if (now - this.lastWarnAt >= 30_000) {
        this.lastWarnAt = now;
        this.logger.warn({
          msg: 'traffic sources cache unavailable, reading Postgres',
          errName: (e as Error).name,
        });
      }
      return undefined;
    }
  }
}
