import { BadRequestException } from '@nestjs/common';
import {
  campaignLink,
  decodeUtmCookie,
  encodeUtmCookie,
  normalizeUtmValue,
  utmFromQuery,
} from '@sirat/shared';
import { buildReport, dhakaDate, dhakaRange, type CountRow } from './traffic-report';

const details = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).getResponse();
  }
  throw new Error('expected a refusal');
};

describe('dhakaRange', () => {
  // 2026-12-16 20:30 UTC is already 2026-12-17 in Dhaka (UTC+6).
  const now = new Date('2026-12-16T20:30:00Z');

  it('defaults to the last 30 Dhaka days, today included', () => {
    const r = dhakaRange(undefined, undefined, now);
    expect(dhakaDate(now)).toBe('2026-12-17');
    expect(r).toEqual({
      from: '2026-11-18',
      to: '2026-12-17',
      start: new Date('2026-11-17T18:00:00Z'),
      end: new Date('2026-12-17T18:00:00Z'),
    });
  });

  it('takes one or both ends; one day is a 24-hour window from Dhaka midnight', () => {
    expect(dhakaRange('2026-12-01', '2026-12-01', now)).toMatchObject({
      start: new Date('2026-11-30T18:00:00Z'),
      end: new Date('2026-12-01T18:00:00Z'),
    });
    expect(dhakaRange('2026-12-10', undefined, now)).toMatchObject({
      from: '2026-12-10',
      to: '2026-12-17',
    });
    expect(dhakaRange(undefined, '2026-01-30', now)).toMatchObject({
      from: '2026-01-01',
      to: '2026-01-30',
    });
  });

  it('refuses dates that do not exist, a reversed range and more than 366 days', () => {
    expect(details(() => dhakaRange('2026-02-30', '2026-03-01', now))).toMatchObject({
      message: ['bad_range'],
    });
    expect(details(() => dhakaRange('2026-12-10', '2026-12-01', now))).toMatchObject({
      message: ['bad_range'],
    });
    expect(details(() => dhakaRange('2026/12/01', undefined, now))).toMatchObject({
      message: ['bad_range'],
    });
    expect(dhakaRange('2025-12-17', '2026-12-17', now).from).toBe('2025-12-17'); // 366 days
    expect(details(() => dhakaRange('2025-12-16', '2026-12-17', now))).toMatchObject({
      message: ['range_too_long'],
    });
  });
});

describe('buildReport', () => {
  const row = (
    source: string | null,
    medium: string | null,
    campaign: string | null,
    n: number,
  ): CountRow => ({
    source,
    medium,
    campaign,
    n,
  });

  it('groups by source and by campaign, the most registrations first; no campaign is its own source row', () => {
    const report = buildReport(
      { from: '2026-12-01', to: '2026-12-16' },
      [
        row(null, null, null, 40),
        row('facebook', 'ads', 'winter', 30),
        row('facebook', null, null, 5),
        row('youtube', null, null, 9),
      ],
      [
        row(null, null, null, 10),
        row('facebook', 'ads', 'winter', 12),
        row('youtube', null, null, 12),
      ],
    );
    expect(report.started).toBe(84);
    expect(report.registered).toBe(34);
    expect(report.sources).toEqual([
      { source: 'facebook', started: 35, registered: 12 },
      { source: 'youtube', started: 9, registered: 12 },
      { source: null, started: 40, registered: 10 },
    ]);
    expect(report.campaigns).toEqual([
      { source: 'facebook', medium: 'ads', campaign: 'winter', started: 30, registered: 12 },
      { source: 'youtube', medium: null, campaign: null, started: 9, registered: 12 },
      { source: 'facebook', medium: null, campaign: null, started: 5, registered: 0 },
    ]);
  });

  it('keeps at most 50 campaign rows and an empty range is all zeros', () => {
    const many = Array.from({ length: 60 }, (_, i) => row('src', null, `c${i}`, i + 1));
    expect(buildReport({ from: 'a', to: 'b' }, many, []).campaigns).toHaveLength(50);
    expect(buildReport({ from: 'a', to: 'b' }, [], [])).toEqual({
      from: 'a',
      to: 'b',
      started: 0,
      registered: 0,
      sources: [],
      campaigns: [],
    });
  });
});

describe('the shared UTM helpers', () => {
  it('normalises values the way they are stored', () => {
    expect(normalizeUtmValue('  Facebook Ads ')).toBe('facebook-ads');
    expect(normalizeUtmValue('news+letter')).toBe('news-letter');
    expect(normalizeUtmValue('__x.y')).toBe('x.y');
    expect(normalizeUtmValue('ফেসবুক')).toBeNull();
    expect(normalizeUtmValue('<script>')).toBe('script');
    expect(normalizeUtmValue('a'.repeat(80))).toHaveLength(50);
    expect(normalizeUtmValue(undefined)).toBeNull();
    expect(normalizeUtmValue(['x'])).toBeNull();
  });

  it('reads a landing query only with a source', () => {
    const q = (o: Record<string, string>) => (k: string) => o[k] ?? null;
    expect(
      utmFromQuery(q({ utm_source: 'FB', utm_medium: 'Paid Social', utm_campaign: 'Winter 2026' })),
    ).toEqual({
      source: 'fb',
      medium: 'paid-social',
      campaign: 'winter-2026',
    });
    expect(utmFromQuery(q({ utm_medium: 'email' }))).toBeNull();
    expect(utmFromQuery(q({ utm_source: '!!!' }))).toBeNull();
  });

  it('round-trips the cookie and refuses anything else', () => {
    const utm = { source: 'fb', medium: null, campaign: 'winter' };
    expect(encodeUtmCookie(utm)).toBe('fb||winter');
    expect(decodeUtmCookie('fb||winter')).toEqual(utm);
    expect(decodeUtmCookie('fb|email|x')).toEqual({ source: 'fb', medium: 'email', campaign: 'x' });
    for (const bad of [
      undefined,
      42,
      '',
      'fb',
      'fb|x',
      '|x|y',
      'FB||',
      'fb|x|y|z',
      'fb|<x>|',
      'a'.repeat(200),
    ])
      expect(decodeUtmCookie(bad)).toBeNull();
  });

  it('builds a campaign link on any base', () => {
    expect(
      campaignLink('https://sirat.example.org/', { source: 'fb', medium: null, campaign: 'w' }),
    ).toBe('https://sirat.example.org/?utm_source=fb&utm_campaign=w');
    expect(
      campaignLink('https://sirat.example.org/register?x=1#top', {
        source: 'yt',
        medium: 'video',
        campaign: null,
      }),
    ).toBe('https://sirat.example.org/register?x=1&utm_source=yt&utm_medium=video');
  });
});
