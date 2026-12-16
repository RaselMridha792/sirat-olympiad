import { ADMIN_SETTING_LIMITS, type ApiError } from '@sirat/shared';

/*
 * The admin payment and settings forms' rules, as the API checks them (06-API "Admin payments and settings"), and
 * how their refusals are read. Pure, for node --test. The forms show only their own bn/en texts.
 */

/** The fee as the admin types it (whole taka) to paisa; null unless 10 to 10,000 whole taka. Bangla digits work too. */
export function parseFeeTaka(input: string): number | null {
  const western = input
    .trim()
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/,/g, '');
  if (!/^\d{1,5}$/.test(western)) return null;
  const taka = Number(western);
  if (taka < ADMIN_SETTING_LIMITS.feeMinTaka || taka > ADMIN_SETTING_LIMITS.feeMaxTaka) return null;
  return taka * 100;
}

/** The trx_id as PayStation's panel shows it (the API's ReconcilePaymentDto pattern). */
export function validTrxId(input: string): boolean {
  return /^[A-Za-z0-9._-]{6,64}$/.test(input.trim());
}

export function validReason(input: string, min: number, max: number): boolean {
  const length = input.trim().length;
  return length >= min && length <= max;
}

export interface Answer {
  status: number;
  body: ApiError | null;
}

export type ActionProblem =
  | 'SETTING_CHANGED'
  | 'RECONCILE_NOT_ALLOWED'
  | 'TRX_ID_IN_USE'
  | 'invalid'
  | 'denied'
  | 'busy'
  | 'network';

const CODES = new Set<ActionProblem>(['SETTING_CHANGED', 'RECONCILE_NOT_ALLOWED', 'TRX_ID_IN_USE']);

/** null: no answer came (network, timeout). */
export function actionProblem(answer: Answer | null): ActionProblem {
  if (!answer) return 'network';
  const code = answer.body?.code ?? '';
  if (CODES.has(code as ActionProblem)) return code as ActionProblem;
  if (answer.status === 400) return 'invalid';
  if (answer.status === 403) return 'denied';
  return 'busy';
}

/** Bangladesh has no daylight saving: Asia/Dhaka is always UTC+6. Settings are stored in UTC and shown in Dhaka time. */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const LOCAL_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * A `datetime-local` value, read as Dhaka time, to the ISO UTC string the API stores. '' means "not set" (null).
 * undefined for anything else (a malformed or impossible date such as 31 February).
 */
export function dhakaInputToIso(input: string): string | null | undefined {
  const value = input.trim();
  if (value === '') return null;
  const m = LOCAL_INPUT.exec(value);
  if (!m) return undefined;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const utc = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d ||
    h > 23 ||
    mi > 59
  )
    return undefined;
  return new Date(utc - DHAKA_OFFSET_MS).toISOString();
}

/** The stored ISO UTC value as a `datetime-local` value in Dhaka time ('' when not set or unreadable). */
export function isoToDhakaInput(iso: unknown): string {
  if (typeof iso !== 'string') return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  return new Date(ms + DHAKA_OFFSET_MS).toISOString().slice(0, 16);
}

export type WindowProblem = 'dateInvalid' | 'order' | 'unchanged';

/**
 * The registration window the admin typed, checked as the API checks it (opens before closes when both are set),
 * and the order of the two PUTs: the API compares each new value with the other's stored one, so moving both later
 * saves the close first, and moving both earlier saves the open first.
 */
export function planWindow(
  current: { opens: string | null; closes: string | null },
  typed: { opens: string; closes: string },
):
  | { problem: WindowProblem }
  | {
      steps: {
        key: 'registration_opens_at' | 'registration_closes_at';
        value: string | null;
        expected: string | null;
      }[];
    } {
  const opens = dhakaInputToIso(typed.opens);
  const closes = dhakaInputToIso(typed.closes);
  if (opens === undefined || closes === undefined) return { problem: 'dateInvalid' };
  if (opens !== null && closes !== null && Date.parse(opens) >= Date.parse(closes))
    return { problem: 'order' };
  const same = (a: string | null, b: string | null) =>
    a === b || (a !== null && b !== null && Date.parse(a) === Date.parse(b));
  const openStep = same(opens, current.opens)
    ? []
    : [{ key: 'registration_opens_at' as const, value: opens, expected: current.opens }];
  const closeStep = same(closes, current.closes)
    ? []
    : [{ key: 'registration_closes_at' as const, value: closes, expected: current.closes }];
  if (openStep.length === 0 && closeStep.length === 0) return { problem: 'unchanged' };
  // The new open would be at or after the stored close: save the close first.
  const closeFirst =
    opens !== null && current.closes !== null && Date.parse(opens) >= Date.parse(current.closes);
  return { steps: closeFirst ? [...closeStep, ...openStep] : [...openStep, ...closeStep] };
}
