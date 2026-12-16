/**
 * The payment receipt PDF (S13; 06-API "Registration and payments"): POST /payments/:id/receipt queues the caller's
 * own paid payment, the worker renders it into the cache Redis, GET returns it. Owner only; only a paid payment; a
 * re-run gives the same bytes; a poll with no file reads no database; a file made from details that changed since
 * is never served.
 */
import { randomUUID } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { PrismaClient } from '@prisma/client';
import type { PaymentReceiptStatus } from '@sirat/shared';
import type Redis from 'ioredis';
import type { EnvVars } from '../src/config/env';
import { receiptPdfKey } from '../src/modules/payments/receipt/receipt-pdf-queue';
import { ReceiptPdfWorker } from '../src/modules/payments/receipt/receipt-pdf.worker';
import { RECEIPT_PDF_TEXTS } from '../src/modules/payments/receipt/receipt-pdf.texts';
import { ReceiptReader } from '../src/modules/payments/receipt/receipt-reader';
import { actualTexts } from '../src/modules/pdf/pdf-inspect';
import type { PrismaService } from '../src/prisma/prisma.service';
import { REDIS_CACHE } from '../src/redis/redis.module';
import { bootCoreApp, call, sessionFor, type CoreApp } from './core-helpers';
import { makePaidPayment, makeRegistrationAttempt, paymentData, testPrisma } from './helpers';

const QUEUE = `receipt-pdf-test-${randomUUID().slice(0, 8)}`;

let env: CoreApp;
let prisma: PrismaClient;
let cache: Redis;
let worker: ReceiptPdfWorker;

beforeAll(async () => {
  process.env.RECEIPT_PDF_QUEUE_NAME = QUEUE;
  env = await bootCoreApp();
  prisma = testPrisma();
  cache = env.app.get(REDIS_CACHE);
  const values: Record<string, string | undefined> = {
    REDIS_QUEUE_URL: process.env.REDIS_QUEUE_URL,
    RECEIPT_PDF_QUEUE_NAME: QUEUE,
  };
  const config = { get: (key: string) => values[key] } as unknown as ConfigService<EnvVars, true>;
  worker = new ReceiptPdfWorker(
    new ReceiptReader(prisma as unknown as PrismaService),
    cache,
    config,
  );
  worker.onModuleInit();
}, 60_000);

afterAll(async () => {
  await worker?.onApplicationShutdown();
  delete process.env.RECEIPT_PDF_QUEUE_NAME;
  await env?.app.close();
  await prisma?.$disconnect();
});

const details = (json: unknown) => (json as { details?: string[] }).details;
const bodyOf = (bytes: Uint8Array) => JSON.parse(Buffer.from(bytes).toString('utf8')) as unknown;

async function download(cookie: string, id: string, locale = 'en') {
  const res = await fetch(`${env.base}/api/payments/${id}/receipt?locale=${locale}`, {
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

/** A student with a session and one paid payment of their own. */
async function withPaidPayment(name: string) {
  const s = await sessionFor(env, prisma, { role: 'student', name });
  const payment = await makePaidPayment(prisma, s.id);
  return { ...s, payment };
}

const job = (userId: string, paymentId: string, locale: 'bn' | 'en' = 'en') => ({
  id: `receipt-${paymentId}-${locale}`,
  name: 'render',
  data: { userId, paymentId, locale },
});

describe('the payment receipt PDF', () => {
  it("renders the owner's paid payment through the queue: the name, invoice, transaction ID and amount; owner only", async () => {
    const me = await withPaidPayment('Receipt PDF Student');
    const other = await withPaidPayment('Other Receipt Student');
    const id = me.payment.id;
    const asked = await call<PaymentReceiptStatus>(
      env,
      'POST',
      `/payments/${id}/receipt`,
      me.cookie,
      { locale: 'en' },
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
      `attachment; filename="receipt-${me.payment.invoiceNumber}.pdf"`,
    );
    const text = actualTexts(res.bytes).join('');
    for (const part of [
      'Payment receipt',
      'Receipt PDF Student',
      me.payment.invoiceNumber,
      me.payment.trxId ?? 'no trx id',
      '৳400',
      // The test helper's payments are made on the fake gateway: never a live payment. (The box's text wraps, and
      // the extracted lines join without a space, so only its start is matched.)
      'TEST PAYMENT',
    ])
      expect(text).toContain(part);
    expect(text).not.toContain('@');
    expect(text).not.toContain('Other Receipt Student');

    // Asked again: ready. Another student can neither ask for it nor fetch it (the same 404 as an unknown id).
    expect(
      (await call(env, 'POST', `/payments/${id}/receipt`, me.cookie, { locale: 'en' })).json,
    ).toEqual({ status: 'ready' });
    expect(
      (await call(env, 'POST', `/payments/${id}/receipt`, other.cookie, { locale: 'en' })).status,
    ).toBe(404);
    expect((await download(other.cookie, id)).status).toBe(404);
    expect(
      (await call(env, 'POST', `/payments/${randomUUID()}/receipt`, me.cookie, { locale: 'en' }))
        .status,
    ).toBe(404);
  });

  it('has no receipt for a payment that is not paid; the worker skips it', async () => {
    const me = await sessionFor(env, prisma, { role: 'student', name: 'Unpaid Receipt Student' });
    const attempt = await makeRegistrationAttempt(prisma);
    const payment = await prisma.payment.create({
      data: paymentData(attempt.id, { userId: me.id }),
    });
    await prisma.payment.update({ where: { id: payment.id }, data: { status: 'pending' } });
    const ask = await call(env, 'POST', `/payments/${payment.id}/receipt`, me.cookie, {
      locale: 'en',
    });
    expect(ask.status).toBe(409);
    expect(details(ask.json)).toEqual(['not_paid']);
    expect(await worker.process(job(me.id, payment.id))).toBe('skipped');
    expect(await cache.exists(receiptPdfKey(payment.id, 'en'))).toBe(0);
  });

  it('gives the same bytes on a re-run, and answers a poll with no file without a database read', async () => {
    const me = await withPaidPayment('Rerun Receipt Student');
    const before = env.appPrisma.statements.length;
    const empty = await download(me.cookie, me.payment.id);
    expect(empty.status).toBe(404);
    expect(details(bodyOf(empty.bytes))).toEqual(['pdf_not_ready']);
    expect(env.appPrisma.statements.slice(before)).toEqual([]);

    expect(await worker.process(job(me.id, me.payment.id))).toBe('stored');
    const key = receiptPdfKey(me.payment.id, 'en');
    const [, first] = await cache.hmgetBuffer(key, 'v', 'pdf');
    expect(await worker.process(job(me.id, me.payment.id))).toBe('stored');
    const [, second] = await cache.hmgetBuffer(key, 'v', 'pdf');
    expect(first && second && first.equals(second)).toBe(true);
    const ttl = await cache.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(180);
  });

  it('never serves a file made before the details changed, and prints Bangla', async () => {
    const me = await withPaidPayment('Name Before Change');
    expect(await worker.process(job(me.id, me.payment.id))).toBe('stored');
    expect((await download(me.cookie, me.payment.id)).status).toBe(200);
    await prisma.user.update({ where: { id: me.id }, data: { name: 'Name After Change' } });
    const stale = await download(me.cookie, me.payment.id);
    expect(stale.status).toBe(404);
    expect(details(bodyOf(stale.bytes))).toEqual(['pdf_not_ready']);

    expect(await worker.process(job(me.id, me.payment.id, 'bn'))).toBe('stored');
    const bn = actualTexts((await download(me.cookie, me.payment.id, 'bn')).bytes).join('');
    expect(bn).toContain('Name After Change');
    expect(bn).toContain(RECEIPT_PDF_TEXTS.bn.title);
    expect(bn).toContain('৳৪০০');
  });

  it('is refused to staff and blocked accounts, without a session, for a bad id and for an unknown language', async () => {
    const me = await withPaidPayment('Refusals Receipt Student');
    const id = me.payment.id;
    expect((await call(env, 'POST', `/payments/${id}/receipt`, '', { locale: 'en' })).status).toBe(
      401,
    );
    expect((await download('', id)).status).toBe(401);
    for (const role of ['admin', 'manager', 'jury'] as const) {
      const staff = await sessionFor(env, prisma, { role });
      expect(
        (await call(env, 'POST', `/payments/${id}/receipt`, staff.cookie, { locale: 'en' })).status,
      ).toBe(403);
      expect((await download(staff.cookie, id)).status).toBe(403);
    }
    expect(
      (await call(env, 'POST', '/payments/not-a-uuid/receipt', me.cookie, { locale: 'en' })).status,
    ).toBe(400);
    for (const body of [{ locale: 'fr' }, {}, { locale: 'en', userId: randomUUID() }])
      expect((await call(env, 'POST', `/payments/${id}/receipt`, me.cookie, body)).status).toBe(
        400,
      );
    expect((await download(me.cookie, id, 'fr')).status).toBe(400);

    // A file made before the block is not served after it (the reader re-reads the account), and the worker skips.
    expect(await worker.process(job(me.id, id))).toBe('stored');
    await prisma.user.update({ where: { id: me.id }, data: { isBlocked: true } });
    expect((await download(me.cookie, id)).status).toBe(403);
    expect(await worker.process(job(me.id, id))).toBe('skipped');
  });
});
