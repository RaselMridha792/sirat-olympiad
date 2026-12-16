import { Writable } from 'node:stream';
import pino from 'pino';
import { errorLogFields } from '../all-exceptions.filter';
import { errorTrackingHooks, pinoHttpOptions } from '../logging/pino-http.options';
import {
  ErrorTracker,
  EVENTS_PER_MINUTE,
  normalizePath,
  parseDsn,
  parseFrames,
  pickEntry,
} from './error-tracker';

const DSN = 'https://abc123@errors.example.org/7';

function fakeFetch() {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fn = jest.fn((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(new Response(null, { status: 200 }));
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

function tracker(fetchFn: typeof fetch, now: () => number = () => 1_800_000_000_000) {
  const t = ErrorTracker.create({
    dsn: DSN,
    service: 'api',
    environment: 'production',
    release: 'abc1234',
    fetch: fetchFn,
    now,
  });
  if (!t) throw new Error('no tracker');
  return t;
}

/** The parts of a sent event the tests read. */
interface SentEvent {
  event_id: string;
  message?: { formatted: string };
  exception: {
    values: Array<{ type: string; value: string; stacktrace: { frames: unknown[] } }>;
  };
  [key: string]: unknown;
}

/** The event (third line) of a sent envelope. */
const eventOf = (init: RequestInit) =>
  JSON.parse(String(init.body).trimEnd().split('\n')[2]!) as SentEvent;

describe('parseDsn', () => {
  it('reads the key and builds the envelope endpoint, keeping a path prefix', () => {
    expect(parseDsn(DSN)).toEqual({
      endpoint: 'https://errors.example.org/api/7/envelope/',
      publicKey: 'abc123',
    });
    expect(parseDsn('http://k@localhost:8000/glitch/42')).toEqual({
      endpoint: 'http://localhost:8000/glitch/api/42/envelope/',
      publicKey: 'k',
    });
  });

  it.each([
    'not a url',
    'https://errors.example.org/7', // no key
    'https://abc@errors.example.org/', // no project
    'https://abc@errors.example.org/project', // not a number
    'https://abc:secret@errors.example.org/7', // the old secret form
    'ftp://abc@errors.example.org/7',
  ])('refuses %s', (dsn) => {
    expect(parseDsn(dsn)).toBeNull();
  });

  it('gives no tracker for a blank or broken DSN', () => {
    expect(ErrorTracker.create({ dsn: '', service: 'api', environment: 'x' })).toBeNull();
    expect(ErrorTracker.create({ dsn: '  ', service: 'api', environment: 'x' })).toBeNull();
    expect(ErrorTracker.create({ dsn: 'nope', service: 'api', environment: 'x' })).toBeNull();
  });
});

describe('normalizePath and parseFrames', () => {
  it('takes the values out of a path and keeps the route', () => {
    expect(
      normalizePath('/api/payments/0190f000-0000-7000-8000-0000000000aa/receipt?locale=en'),
    ).toBe('/api/payments/:id/receipt');
    expect(normalizePath('/api/payments/paystation/callback/TV2612051A2B3C')).toBe(
      '/api/payments/paystation/callback/:value',
    );
    expect(normalizePath('/api/certificates/check/A1B2C3D4E5F6')).toBe(
      '/api/certificates/check/:value',
    );
    expect(normalizePath('/api/admin/users')).toBe('/api/admin/users');
  });

  it('parses V8 frames oldest first and marks library frames', () => {
    const frames = parseFrames(
      [
        '    at ReceiptPdfService.request (/app/dist/modules/payments/receipt/receipt-pdf.service.js:40:13)',
        '    at /app/node_modules/@nestjs/core/router/router-execution-context.js:46:28',
        '    at async Promise.all (index 0)',
        '    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)',
      ].join('\n'),
    );
    expect(frames).toEqual([
      {
        function: 'process.processTicksAndRejections',
        filename: 'node:internal/process/task_queues',
        lineno: 95,
        colno: 5,
        in_app: false,
      },
      { function: 'async Promise.all (index 0)', filename: '<unknown>', in_app: false },
      {
        function: '?',
        filename: '/app/node_modules/@nestjs/core/router/router-execution-context.js',
        lineno: 46,
        colno: 28,
        in_app: false,
      },
      {
        function: 'ReceiptPdfService.request',
        filename: '/app/dist/modules/payments/receipt/receipt-pdf.service.js',
        lineno: 40,
        colno: 13,
        in_app: true,
      },
    ]);
  });
});

describe('pickEntry', () => {
  it("keeps only the named safe fields: never the error's message, a body, an email or anything else", () => {
    const error = new Error('duplicate key: email=student@example.com phone=01712345678');
    const entry = {
      context: 'AllExceptionsFilter',
      msg: 'unhandled error',
      ...errorLogFields(error),
      method: 'POST',
      path: '/api/payments/0190f000-0000-7000-8000-0000000000aa/receipt',
      email: 'student@example.com',
      body: { password: 'hunter2' },
      err: error,
    };
    const picked = pickEntry(entry);
    expect(picked).toMatchObject({
      msg: 'unhandled error',
      errName: 'Error',
      context: 'AllExceptionsFilter',
      method: 'POST',
      path: '/api/payments/:id/receipt',
    });
    const json = JSON.stringify(picked);
    for (const secret of ['student@example.com', '01712345678', 'hunter2', 'duplicate key'])
      expect(json).not.toContain(secret);
  });

  it("keeps a Prisma error's code and the names in its meta", () => {
    expect(
      pickEntry({
        msg: 'unhandled error',
        errName: 'PrismaClientKnownRequestError',
        code: 'P2002',
        meta: { target: ['email'], modelName: 'User', other: 'x@y' },
      }),
    ).toMatchObject({ code: 'P2002', meta: { target: 'email', modelName: 'User' } });
  });

  it("skips a string, an Error, an entry without its own msg, and pino-http's request line", () => {
    expect(pickEntry('boom')).toBeNull();
    expect(pickEntry(new Error('boom'))).toBeNull();
    expect(pickEntry({ errName: 'Error' })).toBeNull();
    expect(pickEntry({ msg: 'request errored', req: {}, res: {}, responseTime: 3 })).toBeNull();
  });
});

describe('ErrorTracker.capture', () => {
  it('posts one envelope to the endpoint with the key, the release, the service and the safe fields only', () => {
    const f = fakeFetch();
    const t = tracker(f.fn);
    expect(
      t.capture({
        context: 'ReceiptPdfWorker',
        msg: 'receipt pdf job error',
        ...errorLogFields(new TypeError('cannot read name of student@example.com')),
        jobId: 'receipt-pdf.x.en.1',
      }),
    ).toBe(true);
    expect(f.calls).toHaveLength(1);
    const { url, init } = f.calls[0]!;
    expect(url).toBe('https://errors.example.org/api/7/envelope/');
    expect((init.headers as Record<string, string>)['X-Sentry-Auth']).toContain(
      'sentry_key=abc123',
    );
    const lines = String(init.body).trimEnd().split('\n');
    expect(lines).toHaveLength(3);
    expect(JSON.parse(lines[1]!)).toEqual({ type: 'event' });
    const event = eventOf(init);
    expect(event).toMatchObject({
      level: 'error',
      platform: 'node',
      environment: 'production',
      release: 'abc1234',
      logger: 'ReceiptPdfWorker',
      tags: { service: 'api', context: 'ReceiptPdfWorker' },
      extra: { jobId: 'receipt-pdf.x.en.1' },
    });
    const [exception] = event.exception.values;
    expect(exception?.type).toBe('TypeError');
    expect(exception?.value).toBe('receipt pdf job error');
    expect(exception?.stacktrace.frames.length).toBeGreaterThan(0);
    expect(String(init.body)).not.toContain('student@example.com');
    expect(JSON.parse(lines[0]!).event_id).toBe(event.event_id);
  });

  it('sends a message event for an error entry without an error object', () => {
    const f = fakeFetch();
    tracker(f.fn).capture({ msg: 'payments: the status check keeps failing' });
    expect(eventOf(f.calls[0]!.init).message).toEqual({
      formatted: 'payments: the status check keeps failing',
    });
  });

  it('sends the same error once per 5 minutes, and at most EVENTS_PER_MINUTE a minute', () => {
    let now = 1_800_000_000_000;
    const f = fakeFetch();
    const t = tracker(f.fn, () => now);
    const same = { msg: 'unhandled error', errName: 'Error' };
    expect(t.capture(same)).toBe(true);
    expect(t.capture(same)).toBe(false);
    for (let i = 0; i < EVENTS_PER_MINUTE + 5; i += 1) t.capture({ msg: `error ${i}` });
    expect(f.calls).toHaveLength(EVENTS_PER_MINUTE);
    now += 60_000; // a minute later: room again, but the first error is still within its 5 minutes
    expect(t.capture(same)).toBe(false);
    expect(t.capture({ msg: 'another error' })).toBe(true);
    now += 5 * 60_000;
    expect(t.capture(same)).toBe(true);
  });

  it('never throws, even when the send fails', async () => {
    const failing = jest.fn(() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    expect(tracker(failing).capture({ msg: 'unhandled error' })).toBe(true);
    await new Promise((r) => setImmediate(r));
    const throwing = jest.fn(() => {
      throw new Error('sync');
    }) as unknown as typeof fetch;
    expect(() => tracker(throwing).capture({ msg: 'unhandled error' })).not.toThrow();
  });
});

describe('the pino hook', () => {
  const sink = () =>
    new Writable({
      write(_chunk, _enc, done) {
        done();
      },
    });

  it('hands error and fatal entries to the tracker, from child loggers too, and writes every line as before', () => {
    const capture = jest.fn(() => true);
    const lines: string[] = [];
    const out = new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    });
    const logger = pino({ level: 'debug', hooks: errorTrackingHooks({ capture }) }, out);
    logger.info({ msg: 'fine' });
    logger.warn({ msg: 'careful' });
    logger.error({ msg: 'unhandled error', errName: 'Error' });
    logger.child({ req: { id: 'r1' } }).error({ msg: 'from a child' });
    logger.fatal({ msg: 'fatal' });
    expect(capture.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      { msg: 'unhandled error', errName: 'Error' },
      { msg: 'from a child' },
      { msg: 'fatal' },
    ]);
    expect(lines).toHaveLength(5);
  });

  it('is not installed without a DSN, and is with one', () => {
    expect(pinoHttpOptions({ NODE_ENV: 'production' }).hooks).toBeUndefined();
    expect(pinoHttpOptions({ SENTRY_DSN: 'nope' }).hooks).toBeUndefined();
    const options = pinoHttpOptions({ SENTRY_DSN: DSN }, 'worker');
    expect(options.hooks?.logMethod).toBeInstanceOf(Function);
    // A logger built from these options still writes (the hook calls through).
    expect(() => pino(options as pino.LoggerOptions, sink()).info('ok')).not.toThrow();
  });
});
