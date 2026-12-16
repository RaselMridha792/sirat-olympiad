/**
 * Learning resources over HTTP (S16; 06-API "Learning resources"): what students see (live, everyone or their
 * category, in the admins' order), the admin's create/edit/archive/restore with optimistic concurrency and the audit
 * rows, the link rule, the cache that shows a write at once, the roles, and the database rules. Real AppModule against
 * the *_test database. Each test tags its titles with its own marker and reads only those.
 */
import type { PrismaClient } from '@prisma/client';
import type { AdminLearningResource, ApiError, LearningResource, Paginated } from '@sirat/shared';
import { bootCoreApp, call, marker, sessionFor, type CoreApp } from './core-helpers';
import { testPrisma } from './helpers';

let env: CoreApp;
let prisma: PrismaClient;
let admin: { id: string; cookie: string };

beforeAll(async () => {
  env = await bootCoreApp();
  prisma = testPrisma();
  admin = await sessionFor(env, prisma, { role: 'admin', name: 'S16 Admin' });
}, 60_000);

afterAll(async () => {
  await env?.app.close();
  await prisma?.$disconnect();
});

type Item = AdminLearningResource & ApiError;
const URL_OK = 'https://learn.example.org/course/1';
const create = (body: Record<string, unknown>, cookie = admin.cookie) =>
  call<Item>(env, 'POST', '/admin/resources', cookie, {
    url: URL_OK,
    kind: 'course',
    category: null,
    ...body,
  });
const studentList = async (cookie: string, mk: string) => {
  const res = await call<Paginated<LearningResource>>(env, 'GET', '/resources?pageSize=50', cookie);
  expect(res.status).toBe(200);
  return res.json.items.filter((r) => r.title.includes(mk)).map((r) => r.title);
};

describe('what students see', () => {
  it('only live resources for everyone or their own category, in position order', async () => {
    const mk = marker();
    const activist = await sessionFor(env, prisma, { role: 'student', category: 'activist' });
    const achiever = await sessionFor(env, prisma, { role: 'ambassador', category: 'achiever' });
    expect((await create({ title: `${mk} second`, position: 20 })).status).toBe(201);
    expect(
      (await create({ title: `${mk} activists`, position: 10, category: 'activist' })).status,
    ).toBe(201);
    expect((await create({ title: `${mk} first`, position: 5, kind: 'video' })).status).toBe(201);
    const gone = await create({ title: `${mk} gone`, position: 1 });
    expect(
      (
        await call(env, 'POST', `/admin/resources/${gone.json.id}/archive`, admin.cookie, {
          expectedUpdatedAt: gone.json.updatedAt,
        })
      ).status,
    ).toBe(200);

    expect(await studentList(activist.cookie, mk)).toEqual([
      `${mk} first`,
      `${mk} activists`,
      `${mk} second`,
    ]);
    expect(await studentList(achiever.cookie, mk)).toEqual([`${mk} first`, `${mk} second`]);
    const res = await call<Paginated<LearningResource>>(
      env,
      'GET',
      '/resources?pageSize=50',
      activist.cookie,
    );
    const first = res.json.items.find((r) => r.title === `${mk} first`);
    expect(first).toEqual({
      id: expect.any(String),
      title: `${mk} first`,
      description: null,
      url: URL_OK,
      kind: 'video',
    });
    expect(res.text).not.toMatch(/createdBy|created_by|authorName|archivedAt|position|category/);
  });

  it('pages on the server and refuses bad parameters', async () => {
    const s = await sessionFor(env, prisma, { role: 'student' });
    const res = await call<Paginated<LearningResource>>(
      env,
      'GET',
      '/resources?page=1&pageSize=2',
      s.cookie,
    );
    expect(res.json).toMatchObject({ page: 1, pageSize: 2 });
    expect(res.json.items.length).toBeLessThanOrEqual(2);
    for (const q of ['?pageSize=51', '?page=0', '?category=activist', '?status=archived'])
      expect((await call(env, 'GET', `/resources${q}`, s.cookie)).status).toBe(400);
  });

  it("shows an admin's change at once, though the pages are cached", async () => {
    const mk = marker();
    const s = await sessionFor(env, prisma, { role: 'student', category: 'activist' });
    expect(await studentList(s.cookie, mk)).toEqual([]); // fills the cache
    const made = await create({ title: `${mk} fresh` });
    expect(await studentList(s.cookie, mk)).toEqual([`${mk} fresh`]);
    await call(env, 'PATCH', `/admin/resources/${made.json.id}`, admin.cookie, {
      expectedUpdatedAt: made.json.updatedAt,
      title: `${mk} renamed`,
    });
    expect(await studentList(s.cookie, mk)).toEqual([`${mk} renamed`]);
  });

  it('is for students and ambassadors; staff and a blocked student get 403', async () => {
    for (const role of ['admin', 'manager', 'jury'] as const) {
      const staff = await sessionFor(env, prisma, { role });
      expect((await call(env, 'GET', '/resources', staff.cookie)).status).toBe(403);
    }
    const s = await sessionFor(env, prisma, { role: 'student' });
    await prisma.user.update({ where: { id: s.id }, data: { isBlocked: true } });
    const res = await call<ApiError>(env, 'GET', '/resources', s.cookie);
    expect(res.status).toBe(403);
    expect(res.json.details).toEqual(['account_blocked']);
    expect((await call(env, 'GET', '/resources', '')).status).toBe(401);
  });
});

describe('admin writes', () => {
  it('creates with an audit row in the same transaction; text trimmed, an empty description is none', async () => {
    const mk = marker();
    const res = await create({
      title: `  ${mk}   guide  `,
      description: '  Line one\nLine <b>two</b>  ',
      url: '  https://learn.example.org/a?b=1#c  ',
      kind: 'document',
    });
    expect(res.status).toBe(201);
    expect(res.json).toMatchObject({
      title: `${mk} guide`,
      description: 'Line one\nLine <b>two</b>',
      url: 'https://learn.example.org/a?b=1#c',
      kind: 'document',
      category: null,
      position: 0,
      status: 'live',
      authorName: 'S16 Admin',
      archivedAt: null,
    });
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'resource.created', entityId: res.json.id },
    });
    expect(audit).toMatchObject({ actorId: admin.id, entityType: 'learning_resource' });
    expect(audit?.meta).toMatchObject({ title: `${mk} guide`, kind: 'document', category: null });
    const empty = await create({ title: `${mk} bare`, description: '   ' });
    expect(empty.json.description).toBeNull();
  });

  it('refuses bad input, unknown fields and links that are not plain https', async () => {
    for (const body of [
      { title: 'ab' },
      { title: 'x'.repeat(151) },
      { title: 'Fine title', description: 'x'.repeat(1001) },
      { title: 'Fine title', kind: 'podcast' },
      { title: 'Fine title', category: 'sdg' },
      { title: 'Fine title', position: -1 },
      { title: 'Fine title', position: 10_000 },
      { title: 'Fine title', position: 1.5 },
      { title: 'Fine title', url: '' },
      { title: 'Fine title', createdById: admin.id },
      { title: 'Fine title', archivedAt: null },
    ])
      expect((await create(body)).status).toBe(400);
    const noCategory = await call(env, 'POST', '/admin/resources', admin.cookie, {
      title: 'Fine title',
      url: URL_OK,
      kind: 'link',
    });
    expect(noCategory.status).toBe(400); // null for everyone must be said
    for (const url of [
      'http://learn.example.org/x',
      'javascript:alert(1)',
      'https://user:pass@learn.example.org/',
      'https://localhost/x',
      'https://learn.example.org/a b',
      'ftp://learn.example.org/x',
      `https://learn.example.org/${'x'.repeat(2000)}`,
    ]) {
      const res = await create({ title: 'Fine title', url });
      expect(res.status).toBe(400);
    }
    const bad = await create({ title: 'Fine title', url: 'http://learn.example.org/x' });
    expect(bad.json.details).toEqual(['url_not_allowed']);
  });

  it('edits only the version the form showed, and audits the changed fields', async () => {
    const made = await create({ title: `${marker()} v1`, description: 'About' });
    const path = `/admin/resources/${made.json.id}`;
    const stale = await call<Item>(env, 'PATCH', path, admin.cookie, {
      expectedUpdatedAt: new Date(Date.parse(made.json.updatedAt) - 1000).toISOString(),
      title: 'Lost edit',
    });
    expect(stale.status).toBe(409);
    expect(stale.json.details).toEqual(['stale']);
    const same = await call<Item>(env, 'PATCH', path, admin.cookie, {
      expectedUpdatedAt: made.json.updatedAt,
      title: made.json.title,
    });
    expect(same.json.details).toEqual(['nothing_to_update']);
    const badUrl = await call<Item>(env, 'PATCH', path, admin.cookie, {
      expectedUpdatedAt: made.json.updatedAt,
      url: 'http://insecure.example.org/',
    });
    expect(badUrl.json.details).toEqual(['url_not_allowed']);
    const ok = await call<Item>(env, 'PATCH', path, admin.cookie, {
      expectedUpdatedAt: made.json.updatedAt,
      description: null,
      category: 'achiever',
      url: 'https://videos.example.org/watch/2',
      position: 7,
    });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({
      description: null,
      category: 'achiever',
      url: 'https://videos.example.org/watch/2',
      position: 7,
    });
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'resource.updated', entityId: made.json.id },
    });
    const meta = audit?.meta as { fields: string[]; url?: string };
    expect(meta.fields.sort()).toEqual(['category', 'description', 'position', 'url']);
    expect(meta.url).toBe('https://videos.example.org/watch/2');
  });

  it('archives and restores, never deletes; an archived one is not edited', async () => {
    const made = await create({ title: `${marker()} arch` });
    const path = `/admin/resources/${made.json.id}`;
    const archived = await call<Item>(env, 'POST', `${path}/archive`, admin.cookie, {
      expectedUpdatedAt: made.json.updatedAt,
    });
    expect(archived.json).toMatchObject({ status: 'archived' });
    const again = await call<Item>(env, 'POST', `${path}/archive`, admin.cookie, {
      expectedUpdatedAt: archived.json.updatedAt,
    });
    expect(again.json.details).toEqual(['archived']);
    const edit = await call<Item>(env, 'PATCH', path, admin.cookie, {
      expectedUpdatedAt: archived.json.updatedAt,
      title: 'Edited after archive',
    });
    expect(edit.json.details).toEqual(['archived']);
    const restored = await call<Item>(env, 'POST', `${path}/restore`, admin.cookie, {
      expectedUpdatedAt: archived.json.updatedAt,
    });
    expect(restored.json).toMatchObject({ status: 'live', archivedAt: null });
    const notArchived = await call<Item>(env, 'POST', `${path}/restore`, admin.cookie, {
      expectedUpdatedAt: restored.json.updatedAt,
    });
    expect(notArchived.json.details).toEqual(['not_archived']);
    expect(
      await prisma.auditLog.count({
        where: {
          entityId: made.json.id,
          action: { in: ['resource.archived', 'resource.restored'] },
        },
      }),
    ).toBe(2);
    expect(await prisma.learningResource.count({ where: { id: made.json.id } })).toBe(1);
    const unknown = await call(
      env,
      'POST',
      '/admin/resources/00000000-0000-4000-8000-000000000000/archive',
      admin.cookie,
      {
        expectedUpdatedAt: new Date().toISOString(),
      },
    );
    expect(unknown.status).toBe(404);
  });

  it('lists live first for admins and filters by status', async () => {
    const mk = marker();
    await create({ title: `${mk} live` });
    const old = await create({ title: `${mk} old` });
    await call(env, 'POST', `/admin/resources/${old.json.id}/archive`, admin.cookie, {
      expectedUpdatedAt: old.json.updatedAt,
    });
    const titles = async (q: string) =>
      (
        await call<Paginated<AdminLearningResource>>(
          env,
          'GET',
          `/admin/resources?pageSize=50${q}`,
          admin.cookie,
        )
      ).json.items
        .filter((r) => r.title.includes(mk))
        .map((r) => `${r.title}:${r.status}`);
    expect(await titles('&status=live')).toEqual([`${mk} live:live`]);
    expect(await titles('&status=archived')).toEqual([`${mk} old:archived`]);
    expect((await titles('')).sort()).toEqual([`${mk} live:live`, `${mk} old:archived`]);
  });

  it('is for admins only: students, managers and a demoted admin get 403', async () => {
    const made = await create({ title: `${marker()} roles` });
    for (const role of ['student', 'ambassador', 'manager', 'jury'] as const) {
      const other = await sessionFor(env, prisma, { role });
      expect((await call(env, 'GET', '/admin/resources', other.cookie)).status).toBe(403);
      expect((await create({ title: 'Nope nope' }, other.cookie)).status).toBe(403);
    }
    const demoted = await sessionFor(env, prisma, { role: 'admin' });
    await prisma.user.update({
      where: { id: demoted.id },
      data: { role: 'student', passwordHash: null },
    });
    expect((await create({ title: 'Nope nope' }, demoted.cookie)).status).toBe(403);
    expect(
      (
        await call(env, 'PATCH', `/admin/resources/${made.json.id}`, demoted.cookie, {
          expectedUpdatedAt: made.json.updatedAt,
          title: 'Taken over',
        })
      ).status,
    ).toBe(403);
  });
});

describe('database rules', () => {
  it('refuses a bad kind, out-of-range text or position, a non-https link and an early archive time', async () => {
    const base = { title: 'Long enough', url: URL_OK, kind: 'course', createdById: admin.id };
    for (const data of [
      { ...base, kind: 'podcast' },
      { ...base, title: 'ab' },
      { ...base, description: '' },
      { ...base, description: 'x'.repeat(1001) },
      { ...base, url: 'http://learn.example.org/' },
      { ...base, url: 'https://learn.example.org/a b' },
      { ...base, position: 10_000 },
      { ...base, archivedAt: new Date('2000-01-01T00:00:00Z') },
    ])
      await expect(prisma.learningResource.create({ data })).rejects.toThrow();
    const [index] = await prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE indexname = 'learning_resources_live_position_idx'`;
    expect(index?.indexdef).toMatch(/WHERE \(archived_at IS NULL\)/);
  });
});
