/**
 * Traffic sources (M11; 06-API "Traffic sources"): the campaign cookie travels from POST /registrations/start to the
 * attempt and, at settlement, to the account; a malformed cookie counts as none and the body can never set one; the
 * admin report counts started attempts and completed registrations per campaign in a Dhaka-day range; the roles; the
 * database CHECKs. Real AppModule against the *_test database and the fake PayStation (payments-app.ts).
 */
import { randomUUID } from 'node:crypto';
import { EDUCATION_TYPES, type ApiError, type TrafficSourcesReport } from '@sirat/shared';
import { ACCESS_COOKIE } from '../src/modules/auth/access-token.service';
import { makePaidPayment, makeRegistrationAttempt, makeUser, testPhone } from './helpers';
import { bootPaymentsApp, caller, email, type PaymentsApp } from './payments-app';

let env: PaymentsApp;

beforeAll(async () => {
  env = await bootPaymentsApp();
}, 60_000);

afterAll(async () => {
  await env?.close();
});

beforeEach(() => env.fake.reset());

const startBody = () => ({
  startRequestId: randomUUID(),
  name: 'TEST Payer',
  phone: testPhone(),
  email: email(),
  district: 'Dhaka',
  institution: 'Sirat Test School',
  educationType: EDUCATION_TYPES[0],
  gradeLevelId: env.gradeLevelId,
});

async function start(
  cookie: string | undefined,
  body: Record<string, unknown> & { email: string } = startBody(),
) {
  const res = await caller(env.base)('POST', '/registrations/start', { body, cookie });
  return { res, body };
}

async function sessionCookie(role: 'admin' | 'manager' | 'jury' | 'student') {
  const user = await makeUser(env.prisma, { role });
  const issued = await env.sessions.start(
    { id: user.id, role },
    { ip: '203.0.113.30', userAgent: 'jest' },
  );
  return `${ACCESS_COOKIE}=${issued.accessToken}`;
}

const report = (cookie: string, query: string) =>
  caller(env.base)('GET', `/admin/traffic-sources${query}`, { cookie });

describe('the campaign cookie', () => {
  it('travels from the start to the attempt and, once paid, to the account', async () => {
    // Encoded as a browser sends it back: the web proxy (Next's cookies API) writes `|` as %7C.
    const { res, body } = await start('sirat_utm=facebook%7Cpaid-social%7Cwinter-2026');
    expect(res.status).toBe(201);
    const { invoiceNumber } = (await res.json()) as { invoiceNumber: string };
    const { id: paymentId } = await env.prisma.payment.findUniqueOrThrow({
      where: { invoiceNumber },
    });
    const attempt = await env.prisma.pendingRegistration.findFirstOrThrow({
      where: { email: body.email },
    });
    expect(attempt).toMatchObject({
      utmSource: 'facebook',
      utmMedium: 'paid-social',
      utmCampaign: 'winter-2026',
    });
    await env.fake.pay(invoiceNumber);
    expect(await env.verifier.verify(paymentId, 'callback')).toBe('applied_paid');
    const user = await env.prisma.user.findUniqueOrThrow({ where: { email: body.email } });
    expect(user).toMatchObject({
      utmSource: 'facebook',
      utmMedium: 'paid-social',
      utmCampaign: 'winter-2026',
      signupSource: 'registration',
    });
  });

  it('counts a malformed cookie as none, and the body can never set a campaign', async () => {
    for (const cookie of [
      undefined,
      'sirat_utm=%3Cscript%3E',
      'sirat_utm=FB||',
      'sirat_utm=fb|x',
    ]) {
      const { res, body } = await start(cookie);
      expect(res.status).toBe(201);
      const attempt = await env.prisma.pendingRegistration.findFirstOrThrow({
        where: { email: body.email },
      });
      expect([attempt.utmSource, attempt.utmMedium, attempt.utmCampaign]).toEqual([
        null,
        null,
        null,
      ]);
    }
    const { res } = await start(undefined, { ...startBody(), utmSource: 'facebook' });
    expect(res.status).toBe(400);
  });
});

describe('the admin report', () => {
  // A past window of its own (Dhaka 2025-03-01 .. 2025-03-10), so rows the other tests make now never count.
  const inside = new Date('2025-03-05T06:00:00Z');
  const before = new Date('2025-02-28T17:59:59Z'); // 23:59:59 on 28 Feb in Dhaka
  const firstMoment = new Date('2025-02-28T18:00:00Z'); // 00:00 on 1 Mar in Dhaka
  const after = new Date('2025-03-10T18:00:00Z'); // 00:00 on 11 Mar in Dhaka

  beforeAll(async () => {
    const attempt = (createdAt: Date, utm: Record<string, string | null> = {}) =>
      makeRegistrationAttempt(env.prisma, { createdAt, ...utm });
    await attempt(inside, { utmSource: 'facebook', utmMedium: 'ads', utmCampaign: 'winter' });
    await attempt(inside, { utmSource: 'facebook', utmMedium: 'ads', utmCampaign: 'winter' });
    await attempt(firstMoment, { utmSource: 'youtube' });
    await attempt(inside);
    await attempt(before, { utmSource: 'facebook' });
    await attempt(after, { utmSource: 'facebook' });
    const registered = async (createdAt: Date, utm: Record<string, string | null> = {}) => {
      const user = await makeUser(env.prisma, { role: 'student', ...utm });
      const payment = await makePaidPayment(env.prisma, user.id);
      await env.prisma.registration.create({
        data: { userId: user.id, paymentId: payment.id, createdAt },
      });
    };
    await registered(inside, { utmSource: 'facebook', utmMedium: 'ads', utmCampaign: 'winter' });
    await registered(inside, { utmSource: 'youtube' });
    await registered(inside, { utmSource: 'youtube' });
    await registered(inside);
    await registered(after, { utmSource: 'youtube' });
  });

  it('counts started and registered per source and campaign in the Dhaka range, the busiest first', async () => {
    const res = await report(await sessionCookie('admin'), '?from=2025-03-01&to=2025-03-10');
    expect(res.status).toBe(200);
    expect((await res.json()) as TrafficSourcesReport).toEqual({
      from: '2025-03-01',
      to: '2025-03-10',
      started: 4,
      registered: 4,
      sources: [
        { source: 'youtube', started: 1, registered: 2 },
        { source: 'facebook', started: 2, registered: 1 },
        { source: null, started: 1, registered: 1 },
      ],
      campaigns: [
        { source: 'youtube', medium: null, campaign: null, started: 1, registered: 2 },
        { source: 'facebook', medium: 'ads', campaign: 'winter', started: 2, registered: 1 },
      ],
    });
  });

  it('is for admins and managers; jury and students get 403, no session 401', async () => {
    expect(
      (await report(await sessionCookie('manager'), '?from=2025-03-01&to=2025-03-01')).status,
    ).toBe(200);
    for (const role of ['jury', 'student'] as const)
      expect((await report(await sessionCookie(role), '')).status).toBe(403);
    expect((await report('', '')).status).toBe(401);
  });

  it('refuses a bad or too long range and unknown parameters; no range is the last 30 days', async () => {
    const admin = await sessionCookie('admin');
    for (const [query, code] of [
      ['?from=2025-02-30', 'bad_range'],
      ['?from=2025-03-10&to=2025-03-01', 'bad_range'],
      ['?from=2024-01-01&to=2025-03-01', 'range_too_long'],
    ] as const) {
      const res = await report(admin, query);
      expect(res.status).toBe(400);
      expect(((await res.json()) as ApiError).details).toEqual([code]);
    }
    for (const query of ['?from=1.3.2025', '?source=facebook'])
      expect((await report(admin, query)).status).toBe(400);
    const res = await report(admin, '');
    const body = (await res.json()) as TrafficSourcesReport;
    const days = (Date.parse(body.to) - Date.parse(body.from)) / 86_400_000 + 1;
    expect(days).toBe(30);
  });
});

describe('database rules', () => {
  it('keeps only normalised values, and a medium or campaign only with a source', async () => {
    for (const utm of [
      { utmSource: 'Facebook' },
      { utmSource: 'face book' },
      { utmSource: '-fb' },
      { utmSource: 'x'.repeat(51) },
      { utmMedium: 'email' },
      { utmCampaign: 'winter' },
    ]) {
      await expect(makeRegistrationAttempt(env.prisma, utm)).rejects.toThrow();
      await expect(makeUser(env.prisma, { role: 'student', ...utm })).rejects.toThrow();
    }
    await expect(
      makeUser(env.prisma, { role: 'student', utmSource: 'fb', utmCampaign: 'w.2026_a-b' }),
    ).resolves.toBeTruthy();
  });
});
