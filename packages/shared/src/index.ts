/**
 * @sirat/shared — types and constants used by BOTH apps/web and apps/api.
 * Rule: no runtime dependencies, no secrets, no business logic that decides money/time/score.
 */

export const ROLES = ['student', 'ambassador', 'manager', 'jury', 'admin'] as const;
export type Role = (typeof ROLES)[number];
/**
 * The roles that log in with email + participant ID, the ID on the admit card, and have no password (owner,
 * 2026-11-10; docs/plans/PARTICIPANT-LOGIN-PLAN.md). Staff (admin, manager, jury) keep the password.
 */
export const PARTICIPANT_ID_ROLES = ['student', 'ambassador'] as const satisfies readonly Role[];
export const logsInWithParticipantId = (role: Role): boolean =>
  (PARTICIPANT_ID_ROLES as readonly Role[]).includes(role);

export const CATEGORIES = ['activist', 'ambassador', 'achiever'] as const;
export type Category = (typeof CATEGORIES)[number];

export const PAYMENT_STATUSES = [
  'initiated',
  'pending',
  'paid',
  'failed',
  'expired',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ATTEMPT_STATUSES = ['in_progress', 'submitted', 'expired', 'scored'] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

/** Hard product limits (see docs/RULEBOOK.md section 7.1). */
export const EXAM_MAX_DURATION_MINUTES = 30;
export const CHECKPOINT_INTERVAL_SECONDS = { min: 60, max: 120 } as const;
export const AUTO_SUBMIT_JITTER_SECONDS = { min: 0, max: 20 } as const;
/** Pre-fill for the admin exam form only. The server reads exams.grace_seconds (per exam) and nothing else. */
export const SUBMIT_GRACE_SECONDS_DEFAULT = 30;

/** Standard API error shape returned by the global exception filter. */
export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
  details?: unknown;
}

/** Standard paginated list shape. Every list endpoint returns this. */
export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

/** Two-factor login of the session user (GET /auth/me; DECISIONS "Admin two-factor login"). */
export interface SessionTwoFactor {
  /** Enrolled and confirmed with a code. */
  enabled: boolean;
  /** This role must sign in with a second factor on this server (admin, manager; never while 2FA is off). */
  required: boolean;
  /** This session proved the second factor. `required && !verified`: the admin pages answer 403 TWO_FACTOR_REQUIRED. */
  verified: boolean;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Always sent by GET /auth/me; optional so older mocks still type-check. */
  twoFactor?: SessionTwoFactor;
}

// Schema mirrors and the dashboard response contract (web data layer + API).
export * from './records';
export * from './dashboard';
export * from './phone';
export * from './registration';
export * from './participant-id';
export * from './discount';
export * from './book';
export * from './exam';
export * from './core';
export * from './traffic';
export * from './demo';
export * from './brand';
export * from './certificate-templates';
export * from './resources';
