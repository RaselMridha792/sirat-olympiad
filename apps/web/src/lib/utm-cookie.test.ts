import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeUtmCookie, UTM_COOKIE } from '@sirat/shared';
import { utmCookieFor } from './utm-cookie.ts';

const q = (query: string) => new URLSearchParams(query);

test('a campaign link sets the normalised campaign, HttpOnly, for 30 days', () => {
  const cookie = utmCookieFor(
    q('utm_source=Facebook&utm_medium=Paid+Social&utm_campaign=Winter%202026&fbclid=abc'),
    undefined,
    true,
  );
  assert.deepEqual(cookie, {
    name: UTM_COOKIE,
    value: 'facebook|paid-social|winter-2026',
    options: { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 2_592_000 },
  });
  assert.deepEqual(decodeUtmCookie(cookie?.value), {
    source: 'facebook',
    medium: 'paid-social',
    campaign: 'winter-2026',
  });
});

test('nothing without a usable source, or when the same campaign is already stored', () => {
  assert.equal(utmCookieFor(q('utm_medium=email'), undefined, true), null);
  assert.equal(utmCookieFor(q('utm_source=%3C%3E'), undefined, true), null);
  assert.equal(utmCookieFor(q(''), undefined, true), null);
  assert.equal(utmCookieFor(q('utm_source=fb'), 'fb||', true), null);
});

test('a newer campaign link replaces the stored one; development cookies are not Secure', () => {
  const cookie = utmCookieFor(q('utm_source=youtube'), 'fb||', false);
  assert.equal(cookie?.value, 'youtube||');
  assert.equal(cookie?.options.secure, false);
});
