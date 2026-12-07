/**
 * Registration without a password (payments P2; DECISIONS "The participant ID"): students and ambassadors sign in with
 * their email and participant ID (A2's login), so the form takes no password, the stored form keeps no hash, and
 * settlement creates the account with password_hash NULL, even for an attempt started before P2 that still carries a
 * hash. Migration *_registration_no_password clears in-between student hashes and stored hashes and adds the reverse of
 * A2's users_password_for_staff.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { EDUCATION_TYPES } from '@sirat/shared';
import { testPhone } from './helpers';
import {
  bootPaymentsApp,
  caller,
  email,
  startRegistration,
  type PaymentsApp,
} from './payments-app';

const PRISMA_DIR = join(__dirname, '..', 'prisma');
const MIGRATION_SUFFIX = '_registration_no_password';
const OLD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$aGFzaGhhc2hoYXNoaGFzaA';

let env: PaymentsApp;

beforeAll(async () => {
  env = await bootPaymentsApp();
}, 60_000);

afterAll(async () => {
  await env?.close();
});

describe('registration without a password', () => {
  it('refuses a password in the form (an unknown field) and starts nothing', async () => {
    const body = {
      startRequestId: randomUUID(),
      name: 'TEST Payer',
      phone: testPhone(),
      email: email(),
      password: 'Blue-river-moon-42',
      district: 'Dhaka',
      institution: 'Sirat Test School',
      educationType: EDUCATION_TYPES[0],
      gradeLevelId: env.gradeLevelId,
    };
    const res = await caller(env.base)('POST', '/registrations/start', { body });
    expect(res.status).toBe(400);
    expect(
      await env.prisma.pendingRegistration.count({
        where: { startRequestId: body.startRequestId },
      }),
    ).toBe(0);
  });

  it('settles an attempt started before P2 (its stored form still has a hash) into an account with no password', async () => {
    const s = await startRegistration(env);
    const attempt = await env.prisma.pendingRegistration.findUniqueOrThrow({
      where: { id: s.attemptId },
    });
    expect(attempt.payload).not.toHaveProperty('passwordHash');
    // What an attempt from before the deploy looks like.
    await env.prisma.pendingRegistration.update({
      where: { id: s.attemptId },
      data: { payload: { ...(attempt.payload as Prisma.JsonObject), passwordHash: OLD_HASH } },
    });
    await env.fake.pay(s.invoiceNumber);
    await env.verifier.verify(s.paymentId, 'callback');
    const user = await env.prisma.user.findUniqueOrThrow({ where: { email: s.email } });
    expect(user).toMatchObject({ role: 'student', passwordHash: null });
    const done = await env.prisma.pendingRegistration.findUniqueOrThrow({
      where: { id: s.attemptId },
    });
    expect(done).toMatchObject({ status: 'completed', userId: user.id, payload: null });
    // The CHECK holds the line: a student never gets a password back.
    await expect(
      env.prisma.user.update({ where: { id: user.id }, data: { passwordHash: OLD_HASH } }),
    ).rejects.toThrow(/users_no_password_for_students/);
  });
});

describe('the migration', () => {
  function prismaCli(args: string[], url: string): string {
    return execFileSync('prisma', args, {
      stdio: 'pipe',
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
      shell: process.platform === 'win32',
    });
  }

  /** A copy of the schema folder with only the migrations before this one. */
  function migrationsBefore(): string {
    const all = readdirSync(join(PRISMA_DIR, 'migrations')).sort();
    const mine = all.find((d) => d.endsWith(MIGRATION_SUFFIX));
    if (!mine) throw new Error('registration_no_password migration not found');
    const dir = mkdtempSync(join(tmpdir(), 'sirat-pre-p2-'));
    cpSync(join(PRISMA_DIR, 'schema.prisma'), join(dir, 'schema.prisma'));
    cpSync(
      join(PRISMA_DIR, 'migrations', 'migration_lock.toml'),
      join(dir, 'migrations', 'migration_lock.toml'),
    );
    for (const d of all.filter((d) => d < mine && !d.endsWith('.toml')))
      cpSync(join(PRISMA_DIR, 'migrations', d), join(dir, 'migrations', d), { recursive: true });
    return dir;
  }

  it('clears in-between student hashes and stored form hashes, keeps staff passwords, then refuses a student password', async () => {
    const base = new URL(process.env.TEST_DATABASE_URL as string);
    const name = `sirat_p2_${randomUUID().slice(0, 8)}_test`;
    const url = new URL(base.toString());
    url.pathname = `/${name}`;
    const adminUrl = new URL(base.toString());
    adminUrl.pathname = '/postgres';
    const admin = new PrismaClient({ datasourceUrl: adminUrl.toString() });
    const before = migrationsBefore();
    const db = new PrismaClient({ datasourceUrl: url.toString() });
    try {
      await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`); // generated name: safe identifier
      prismaCli(['migrate', 'deploy', '--schema', join(before, 'schema.prisma')], url.toString());
      // Raw SQL: the client's model is the newest schema, this database stops before P2.
      const user = async (role: string) => {
        const id = randomUUID();
        await db.$executeRaw`
          INSERT INTO "users" ("id", "email", "password_hash", "name", "role", "updated_at")
          VALUES (${id}::uuid, ${`${role}-${id.slice(0, 8)}@test.invalid`}, ${OLD_HASH}, 'Before P2',
                  ${role}::"Role", now())`;
        return id;
      };
      const student = await user('student');
      const ambassador = await user('ambassador');
      const staff = await user('admin');
      const form = (extra: Record<string, unknown>) => ({
        district: 'Dhaka',
        institution: 'Sirat Test School',
        educationType: EDUCATION_TYPES[0],
        gradeLevelId: randomUUID(),
        ...extra,
      });
      const attempt = async (payload: Record<string, unknown> | null) => {
        const id = randomUUID();
        await db.$executeRaw`
          INSERT INTO "pending_registrations" ("id", "email", "phone", "name", "payload", "start_request_id",
                                               "resume_token_hash", "updated_at")
          VALUES (${id}::uuid, ${`a-${id.slice(0, 8)}@test.invalid`}, ${testPhone()}, 'Before P2',
                  ${payload === null ? null : JSON.stringify(payload)}::jsonb, ${randomUUID()}::uuid,
                  ${randomUUID()}, now())`;
        return id;
      };
      const withHash = await attempt(form({ passwordHash: OLD_HASH }));
      const withoutHash = await attempt(form({}));
      const empty = await attempt(null);

      prismaCli(['migrate', 'deploy'], url.toString());

      const hashes = await db.$queryRaw<{ id: string; h: string | null }[]>`
        SELECT "id"::text AS id, "password_hash" AS h FROM "users"`;
      const hashOf = (id: string) => hashes.find((r) => r.id === id)?.h;
      expect([hashOf(student), hashOf(ambassador), hashOf(staff)]).toEqual([null, null, OLD_HASH]);
      const payloads = await db.$queryRaw<{ id: string; p: Record<string, unknown> | null }[]>`
        SELECT "id"::text AS id, "payload" AS p FROM "pending_registrations"`;
      const payloadOf = (id: string) => payloads.find((r) => r.id === id)?.p;
      expect(payloadOf(withHash)).toEqual(
        form({ gradeLevelId: payloadOf(withHash)?.gradeLevelId }),
      );
      expect(payloadOf(withHash)).not.toHaveProperty('passwordHash');
      expect(payloadOf(withoutHash)).toMatchObject({ district: 'Dhaka' });
      expect(payloadOf(empty)).toBeNull();
      await expect(
        db.$executeRaw`UPDATE "users" SET "password_hash" = ${OLD_HASH} WHERE "id" = ${student}::uuid`,
      ).rejects.toThrow(/users_no_password_for_students/);
      await expect(
        db.$executeRaw`UPDATE "users" SET "password_hash" = NULL WHERE "id" = ${staff}::uuid`,
      ).rejects.toThrow(/users_password_for_staff/);
    } finally {
      await db.$disconnect();
      await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await admin.$disconnect();
      rmSync(before, { recursive: true, force: true });
    }
  }, 120_000);
});
