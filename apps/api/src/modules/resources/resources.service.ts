import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  isAllowedResourceUrl,
  type AdminLearningResource,
  type Category,
  type LearningResource,
  type Paginated,
  type ResourceKind,
  type ResourceRefusal,
  type ResourceStatus,
} from '@sirat/shared';
import type Redis from 'ioredis';
import { withTimeout } from '../../common/with-timeout';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS_CACHE } from '../../redis/redis.module';
import type {
  AdminResourceQueryDto,
  CreateResourceDto,
  ResourcePageQueryDto,
  UpdateResourceDto,
} from './dto/resource.dto';

export interface Actor {
  id: string;
  ip: string | null;
}

type Tx = Prisma.TransactionClient;

const STUDENT_PAGE_SIZE = 20;
const ADMIN_PAGE_SIZE = 20;
const CACHE_TTL_S = 60;
const REDIS_TIMEOUT_MS = 300;
const GENERATION_KEY = 'resources:gen';

const refuse = (...codes: ResourceRefusal[]) => new ConflictException(codes);
const invalid = (...codes: ResourceRefusal[]) => new BadRequestException(codes);

const ROW = {
  id: true,
  title: true,
  description: true,
  url: true,
  kind: true,
  category: true,
  position: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { name: true } },
} satisfies Prisma.LearningResourceSelect;
type Row = Prisma.LearningResourceGetPayload<{ select: typeof ROW }>;

/** The students' order, and the admins' too: position, then the oldest first. */
const ORDER: Prisma.LearningResourceOrderByWithRelationInput[] = [
  { position: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
];

function toAdmin(row: Row): AdminLearningResource {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    url: row.url,
    kind: row.kind as ResourceKind,
    category: row.category,
    position: row.position,
    status: row.archivedAt ? 'archived' : 'live',
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    authorName: row.createdBy?.name ?? null,
  };
}

function statusWhere(status: ResourceStatus | undefined): Prisma.LearningResourceWhereInput {
  if (status === 'archived') return { archivedAt: { not: null } };
  if (status === 'live') return { archivedAt: null };
  return {};
}

function checkUrl(url: string): string {
  if (!isAllowedResourceUrl(url)) throw invalid('url_not_allowed');
  return url;
}

/**
 * Learning resources ("My Courses", S16; 06-API "Learning resources"): admins add links (a course, a video, a document)
 * for everyone or one category; students see the live ones for their category in the admins' order. The content lives
 * in the database, never in the code. The students' pages are cached in the cache Redis for 60 s; every admin write
 * bumps a generation number in the key, so a change shows at once. Redis trouble falls back to Postgres.
 */
@Injectable()
export class ResourcesService {
  private readonly logger = new Logger(ResourcesService.name);
  private lastWarnAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CACHE) private readonly redis: Redis,
  ) {}

  // ───────────── students ─────────────

  async listForStudent(
    userId: string,
    query: ResourcePageQueryDto,
  ): Promise<Paginated<LearningResource>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { category: true, isBlocked: true },
    });
    if (!user || user.isBlocked) throw new ForbiddenException(['account_blocked']);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? STUDENT_PAGE_SIZE;
    const generation = (await this.safe(() => this.redis.get(GENERATION_KEY))) ?? '0';
    const key = `resources:v${generation}:${user.category ?? 'none'}:${page}:${pageSize}`;
    const cached = await this.safe(() => this.redis.get(key));
    if (cached) return JSON.parse(cached) as Paginated<LearningResource>;

    const where: Prisma.LearningResourceWhereInput = {
      archivedAt: null,
      OR: [{ category: null }, ...(user.category ? [{ category: user.category }] : [])],
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.learningResource.count({ where }),
      this.prisma.learningResource.findMany({
        where,
        orderBy: ORDER,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { id: true, title: true, description: true, url: true, kind: true },
      }),
    ]);
    const result: Paginated<LearningResource> = {
      items: rows.map((r) => ({ ...r, kind: r.kind as ResourceKind })),
      page,
      pageSize,
      total,
    };
    await this.safe(() => this.redis.set(key, JSON.stringify(result), 'EX', CACHE_TTL_S));
    return result;
  }

  // ───────────── admins ─────────────

  async list(
    query: AdminResourceQueryDto,
    actor: Actor,
  ): Promise<Paginated<AdminLearningResource>> {
    await assertAdmin(this.prisma, actor.id);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? ADMIN_PAGE_SIZE;
    const where = statusWhere(query.status);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.learningResource.count({ where }),
      this.prisma.learningResource.findMany({
        where,
        orderBy: [{ archivedAt: { sort: 'desc', nulls: 'first' } }, ...ORDER],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: ROW,
      }),
    ]);
    return { items: rows.map(toAdmin), page, pageSize, total };
  }

  async create(dto: CreateResourceDto, actor: Actor): Promise<AdminLearningResource> {
    const url = checkUrl(dto.url);
    const row = await this.prisma.$transaction(async (tx) => {
      await assertAdmin(tx, actor.id);
      const created = await tx.learningResource.create({
        data: {
          title: dto.title,
          description: dto.description ?? null,
          url,
          kind: dto.kind,
          category: dto.category,
          position: dto.position ?? 0,
          createdById: actor.id,
        },
        select: ROW,
      });
      await audit(tx, actor, 'resource.created', created.id, {
        title: created.title,
        kind: created.kind,
        category: created.category,
        url: created.url,
      });
      return created;
    });
    await this.bumpGeneration();
    return toAdmin(row);
  }

  async update(id: string, dto: UpdateResourceDto, actor: Actor): Promise<AdminLearningResource> {
    if (dto.url !== undefined) checkUrl(dto.url);
    const row = await this.prisma.$transaction(async (tx) => {
      await assertAdmin(tx, actor.id);
      const current = await lock(tx, id, dto.expectedUpdatedAt);
      if (current.archivedAt) throw refuse('archived');
      const data: Prisma.LearningResourceUpdateInput = {};
      if (dto.title !== undefined && dto.title !== current.title) data.title = dto.title;
      if (dto.description !== undefined && dto.description !== current.description)
        data.description = dto.description;
      if (dto.url !== undefined && dto.url !== current.url) data.url = dto.url;
      if (dto.kind !== undefined && dto.kind !== current.kind) data.kind = dto.kind;
      if (dto.category !== undefined && dto.category !== current.category)
        data.category = dto.category as Category | null;
      if (dto.position !== undefined && dto.position !== current.position)
        data.position = dto.position;
      const fields = Object.keys(data);
      if (fields.length === 0) throw invalid('nothing_to_update');
      const updated = await tx.learningResource.update({ where: { id }, data, select: ROW });
      await audit(tx, actor, 'resource.updated', id, {
        title: updated.title,
        fields,
        ...(data.url !== undefined ? { url: updated.url } : {}),
      });
      return updated;
    });
    await this.bumpGeneration();
    return toAdmin(row);
  }

  archive(id: string, expectedUpdatedAt: string, actor: Actor): Promise<AdminLearningResource> {
    return this.setArchived(id, expectedUpdatedAt, actor, true);
  }

  restore(id: string, expectedUpdatedAt: string, actor: Actor): Promise<AdminLearningResource> {
    return this.setArchived(id, expectedUpdatedAt, actor, false);
  }

  private async setArchived(
    id: string,
    expectedUpdatedAt: string,
    actor: Actor,
    archived: boolean,
  ): Promise<AdminLearningResource> {
    const row = await this.prisma.$transaction(async (tx) => {
      await assertAdmin(tx, actor.id);
      const current = await lock(tx, id, expectedUpdatedAt);
      if (archived && current.archivedAt) throw refuse('archived');
      if (!archived && !current.archivedAt) throw refuse('not_archived');
      const updated = await tx.learningResource.update({
        where: { id },
        data: { archivedAt: archived ? new Date() : null },
        select: ROW,
      });
      await audit(tx, actor, archived ? 'resource.archived' : 'resource.restored', id, {
        title: updated.title,
      });
      return updated;
    });
    await this.bumpGeneration();
    return toAdmin(row);
  }

  /** After a commit: new cache keys for every students' page. A failure only delays the change by the TTL. */
  private async bumpGeneration(): Promise<void> {
    const done = await this.safe(() => this.redis.incr(GENERATION_KEY));
    if (done === undefined)
      this.logger.warn({ msg: 'resources cache not invalidated', ttlSeconds: CACHE_TTL_S });
  }

  private async safe<T>(op: () => Promise<T>): Promise<T | undefined> {
    try {
      return await withTimeout(op(), REDIS_TIMEOUT_MS);
    } catch (e) {
      const now = Date.now();
      if (now - this.lastWarnAt >= 30_000) {
        this.lastWarnAt = now;
        this.logger.warn({
          msg: 'resources cache unavailable, reading Postgres',
          errName: (e as Error).name,
        });
      }
      return undefined;
    }
  }
}

/** Roles come from the token (15 min); every admin call re-reads them, so a demoted or blocked admin stops at once. */
async function assertAdmin(db: Tx | PrismaService, userId: string): Promise<void> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, isBlocked: true },
  });
  if (!user || user.role !== 'admin' || user.isBlocked)
    throw new ForbiddenException('Forbidden resource');
}

/** Locks the row for the rest of the transaction and checks it is the version the admin's form showed. */
async function lock(tx: Tx, id: string, expectedUpdatedAt: string) {
  await tx.$queryRaw`SELECT 1 FROM "learning_resources" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const row = await tx.learningResource.findUnique({ where: { id } });
  if (!row) throw new NotFoundException('Resource not found');
  if (row.updatedAt.getTime() !== new Date(expectedUpdatedAt).getTime()) throw refuse('stale');
  return row;
}

function audit(tx: Tx, actor: Actor, action: string, id: string, meta: Prisma.InputJsonValue) {
  return tx.auditLog.create({
    data: {
      action,
      actorId: actor.id,
      entityType: 'learning_resource',
      entityId: id,
      ip: actor.ip,
      meta,
    },
  });
}
