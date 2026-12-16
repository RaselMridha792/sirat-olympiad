/**
 * The certificate PDF (core C2; 06-API "Certificates"; the lead's approval of 2026-11-11): POST /certificates/:id/pdf
 * queues the caller's own certificate, the worker renders it into the cache Redis, GET returns it. The text comes
 * from the template VERSION pinned at issue (exam's C1), never a later one, or the built-in default when none was
 * active. Owner only; a revoked certificate is never printed; a re-run gives the same bytes; a poll with no file
 * reads no database.
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import type { PrismaClient } from '@prisma/client';
import type { CertificatePdfStatus } from '@sirat/shared';
import type Redis from 'ioredis';
import type { EnvVars } from '../src/config/env';
import { certificatePdfKey } from '../src/modules/certificates/certificate-pdf-queue';
import { CertificatePdfReader } from '../src/modules/certificates/certificate-pdf-reader';
import { CertificatePdfWorker } from '../src/modules/certificates/certificate-pdf.worker';
import { ASSETS_DIR } from '../src/modules/pdf/pdf-assets';
import { actualTexts } from '../src/modules/pdf/pdf-inspect';
import type { PrismaService } from '../src/prisma/prisma.service';
import { REDIS_CACHE } from '../src/redis/redis.module';
import { bootCoreApp, call, sessionFor, type CoreApp } from './core-helpers';
import { applyReferenceData, makeUser, testPrisma } from './helpers';

const QUEUE = `certificate-pdf-test-${randomUUID().slice(0, 8)}`;

let env: CoreApp;
let prisma: PrismaClient;
let cache: Redis;
let worker: CertificatePdfWorker;
let round1: { id: string; name: string };
let admin: { id: string };

beforeAll(async () => {
  process.env.CERTIFICATE_PDF_QUEUE_NAME = QUEUE;
  env = await bootCoreApp();
  prisma = testPrisma();
  cache = env.app.get(REDIS_CACHE);
  if (!(await prisma.round.findUnique({ where: { sortOrder: 1 } })))
    await applyReferenceData(prisma);
  round1 = await prisma.round.findUniqueOrThrow({
    where: { sortOrder: 1 },
    select: { id: true, name: true },
  });
  admin = await makeUser(prisma, { role: 'admin' });
  // The same settings the API under test reads (APP_URL is part of the file's version: the verify link).
  const values: Record<string, string | undefined> = {
    REDIS_QUEUE_URL: process.env.REDIS_QUEUE_URL,
    CERTIFICATE_PDF_QUEUE_NAME: QUEUE,
    APP_URL: process.env.APP_URL,
  };
  const config = { get: (key: string) => values[key] } as unknown as ConfigService<EnvVars, true>;
  worker = new CertificatePdfWorker(
    new CertificatePdfReader(prisma as unknown as PrismaService, config),
    cache,
    config,
  );
  worker.onModuleInit();
}, 60_000);

afterAll(async () => {
  await worker?.onApplicationShutdown();
  delete process.env.CERTIFICATE_PDF_QUEUE_NAME;
  await env?.app.close();
  await prisma?.$disconnect();
});

const details = (json: unknown) => (json as { details?: string[] }).details;
const hex = (n: number) => randomUUID().replace(/-/g, '').slice(0, n).toUpperCase();

async function download(cookie: string, id: string, locale = 'en') {
  const res = await fetch(`${env.base}/api/certificates/${id}/pdf?locale=${locale}`, {
    headers: { cookie },
  });
  return {
    status: res.status,
    headers: res.headers,
    bytes: new Uint8Array(await res.arrayBuffer()),
  };
}

async function until<T>(read: () => Promise<T>, done: (v: T) => boolean, ms = 20_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > end) return value;
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** A student with a session and one certificate for Round 1. */
async function withCertificate(name: string, templateId: string | null = null) {
  const s = await sessionFor(env, prisma, { role: 'student', name });
  const certificate = await prisma.certificate.create({
    data: {
      userId: s.id,
      roundId: round1.id,
      type: 'participation',
      serial: `SLO-2026-${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`,
      verificationCode: hex(12),
      nameOnCertificate: name,
      templateId,
    },
  });
  return { ...s, certificate };
}

/** A template version (inactive: the pin, not the active flag, decides what prints) with signatories. */
async function templateVersion(
  lineageId: string,
  version: number,
  title: string,
  imageId: string | null,
) {
  const t = await prisma.certificateTemplate.create({
    data: {
      lineageId,
      version,
      type: 'participation',
      titleEn: title,
      titleBn: `${title} (বাংলা)`,
      bodyEn: 'For {name}, who took part in {round} on {date}.',
      bodyBn: '{name}-কে {round}-এ অংশগ্রহণের জন্য।',
      createdById: admin.id,
    },
  });
  await prisma.certificateTemplateSignatory.create({
    data: {
      templateId: t.id,
      position: 1,
      nameEn: `Signer v${version}`,
      nameBn: `স্বাক্ষরকারী ${version}`,
      titleEn: 'Chair',
      titleBn: 'সভাপতি',
      imageId,
    },
  });
  return t;
}

describe('the certificate PDF', () => {
  it("renders the owner's certificate through the queue: the name, serial, code and verify link; no email; owner only", async () => {
    const me = await withCertificate('Certificate PDF Student');
    const other = await withCertificate('Other Certificate Student');
    const id = me.certificate.id;
    const asked = await call<CertificatePdfStatus>(
      env,
      'POST',
      `/certificates/${id}/pdf`,
      me.cookie,
      {
        locale: 'en',
      },
    );
    expect(asked.status).toBe(200);
    expect(asked.headers.get('cache-control')).toBe('no-store');
    expect(asked.json).toEqual({ status: 'pending' });
    const res = await until(
      () => download(me.cookie, id),
      (r) => r.status === 200,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="certificate-${me.certificate.serial}.pdf"`,
    );
    const text = actualTexts(res.bytes).join('');
    for (const part of [
      'Certificate PDF Student',
      me.certificate.serial,
      me.certificate.verificationCode,
      `/verify/${me.certificate.verificationCode}`,
      // No template was active at issue: the built-in default.
      'Certificate of Participation',
      `For taking part in ${round1.name} of the International Sirat Olympiad.`,
    ])
      expect(text).toContain(part);
    expect(text).not.toContain('@');
    expect(text).not.toContain('Other Certificate Student');

    // Asked again: ready. Another student can neither ask for it nor fetch it (the same 404 as an unknown id).
    expect(
      (await call(env, 'POST', `/certificates/${id}/pdf`, me.cookie, { locale: 'en' })).json,
    ).toEqual({ status: 'ready' });
    expect(
      (await call(env, 'POST', `/certificates/${id}/pdf`, other.cookie, { locale: 'en' })).status,
    ).toBe(404);
    expect((await download(other.cookie, id)).status).toBe(404);
    expect(
      (await call(env, 'POST', `/certificates/${randomUUID()}/pdf`, me.cookie, { locale: 'en' }))
        .status,
    ).toBe(404);
  });

  it('prints the template version pinned at issue, never a later one, with its signature image', async () => {
    const mark = readFileSync(join(ASSETS_DIR, 'images', 'sirat-mark.png'));
    const image = await prisma.certificateImage.create({
      data: {
        contentType: 'image/png',
        data: mark,
        width: 512,
        height: 512,
        byteSize: mark.length,
        sha256: createHash('sha256').update(mark).digest('hex'),
        uploadedById: admin.id,
      },
    });
    const lineage = randomUUID();
    const v1 = await templateVersion(lineage, 1, 'Pinned Title One', image.id);
    await templateVersion(lineage, 2, 'Later Title Two', null);
    const me = await withCertificate('Pinned Student', v1.id);
    const job = (locale: 'bn' | 'en') => ({
      id: `pin-${locale}`,
      name: 'render',
      data: { userId: me.id, certificateId: me.certificate.id, locale },
    });
    expect(await worker.process(job('en'))).toBe('stored');
    const en = actualTexts((await download(me.cookie, me.certificate.id, 'en')).bytes).join('');
    expect(en).toContain('Pinned Title One');
    expect(en).toContain(`For Pinned Student, who took part in ${round1.name} on`);
    expect(en).toContain('Signer v1');
    expect(en).not.toContain('Later Title Two');
    expect(en).not.toContain('Signer v2');
    expect(en).not.toContain('Certificate of Participation');
    // The Bangla side of the same version, with Bangla digits in the date.
    expect(await worker.process(job('bn'))).toBe('stored');
    const bn = actualTexts((await download(me.cookie, me.certificate.id, 'bn')).bytes).join('');
    expect(bn).toContain('Pinned Title One (বাংলা)');
    expect(bn).toContain('স্বাক্ষরকারী 1');
    expect(bn).toMatch(/[০-৯]{4}/);
  });

  it('gives the same bytes on a re-run, and answers a poll with no file without a database read', async () => {
    const me = await withCertificate('Rerun Certificate Student');
    const job = {
      id: 'rerun',
      name: 'render',
      data: { userId: me.id, certificateId: me.certificate.id, locale: 'en' as const },
    };
    const before = env.appPrisma.statements.length;
    const empty = await download(me.cookie, me.certificate.id);
    expect(empty.status).toBe(404);
    expect(details(JSON.parse(Buffer.from(empty.bytes).toString('utf8')))).toEqual([
      'pdf_not_ready',
    ]);
    expect(env.appPrisma.statements.slice(before)).toEqual([]);

    expect(await worker.process(job)).toBe('stored');
    const key = certificatePdfKey(me.certificate.id, 'en');
    const [, first] = await cache.hmgetBuffer(key, 'v', 'pdf');
    expect(await worker.process(job)).toBe('stored');
    const [, second] = await cache.hmgetBuffer(key, 'v', 'pdf');
    expect(first && second && first.equals(second)).toBe(true);
    const ttl = await cache.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(180);
  });

  it('never prints a revoked certificate, even from a file made before the revoke; the worker skips it', async () => {
    const me = await withCertificate('Revoked Student');
    const job = {
      id: 'revoked',
      name: 'render',
      data: { userId: me.id, certificateId: me.certificate.id, locale: 'en' as const },
    };
    expect(await worker.process(job)).toBe('stored');
    expect((await download(me.cookie, me.certificate.id)).status).toBe(200);
    await prisma.certificate.update({
      where: { id: me.certificate.id },
      data: { revokedAt: new Date(), revokedById: admin.id, revokeReason: 'test revoke' },
    });
    const res = await download(me.cookie, me.certificate.id);
    expect(res.status).toBe(409);
    expect(details(JSON.parse(Buffer.from(res.bytes).toString('utf8')))).toEqual(['revoked']);
    const ask = await call(env, 'POST', `/certificates/${me.certificate.id}/pdf`, me.cookie, {
      locale: 'en',
    });
    expect(ask.status).toBe(409);
    expect(await worker.process(job)).toBe('skipped');
  });

  it('is refused to staff, without a session, for a bad id and for an unknown language', async () => {
    const me = await withCertificate('Refusals Student');
    const id = me.certificate.id;
    expect((await call(env, 'POST', `/certificates/${id}/pdf`, '', { locale: 'en' })).status).toBe(
      401,
    );
    expect((await download('', id)).status).toBe(401);
    for (const role of ['admin', 'manager', 'jury'] as const) {
      const staff = await sessionFor(env, prisma, { role });
      expect(
        (await call(env, 'POST', `/certificates/${id}/pdf`, staff.cookie, { locale: 'en' })).status,
      ).toBe(403);
      expect((await download(staff.cookie, id)).status).toBe(403);
    }
    expect(
      (await call(env, 'POST', '/certificates/not-a-uuid/pdf', me.cookie, { locale: 'en' })).status,
    ).toBe(400);
    for (const body of [{ locale: 'fr' }, {}, { locale: 'en', userId: randomUUID() }])
      expect((await call(env, 'POST', `/certificates/${id}/pdf`, me.cookie, body)).status).toBe(
        400,
      );
    expect((await download(me.cookie, id, 'fr')).status).toBe(400);
  });
});
