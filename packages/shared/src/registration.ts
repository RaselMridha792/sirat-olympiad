/**
 * Registration form constants and error codes shared by the API and the web (docs/plans/PAYMENTS-PLAN.md 6.1).
 * The API refuses anything outside these lists; the web shows them as choices.
 */
import type { AdmitCardPdfStatus } from './core';
import type { PageQuery } from './dashboard';
import type { Category, PaymentStatus } from './index';

/** Bangladesh's 64 districts, in the current official English spelling (8 divisions). */
export const BD_DISTRICTS = [
  // Dhaka (13)
  'Dhaka',
  'Faridpur',
  'Gazipur',
  'Gopalganj',
  'Kishoreganj',
  'Madaripur',
  'Manikganj',
  'Munshiganj',
  'Narayanganj',
  'Narsingdi',
  'Rajbari',
  'Shariatpur',
  'Tangail',
  // Chattogram (11)
  'Bandarban',
  'Brahmanbaria',
  'Chandpur',
  'Chattogram',
  "Cox's Bazar",
  'Cumilla',
  'Feni',
  'Khagrachhari',
  'Lakshmipur',
  'Noakhali',
  'Rangamati',
  // Rajshahi (8)
  'Bogura',
  'Chapai Nawabganj',
  'Joypurhat',
  'Naogaon',
  'Natore',
  'Pabna',
  'Rajshahi',
  'Sirajganj',
  // Khulna (10)
  'Bagerhat',
  'Chuadanga',
  'Jashore',
  'Jhenaidah',
  'Khulna',
  'Kushtia',
  'Magura',
  'Meherpur',
  'Narail',
  'Satkhira',
  // Barishal (6)
  'Barguna',
  'Barishal',
  'Bhola',
  'Jhalokathi',
  'Patuakhali',
  'Pirojpur',
  // Sylhet (4)
  'Habiganj',
  'Moulvibazar',
  'Sunamganj',
  'Sylhet',
  // Rangpur (8)
  'Dinajpur',
  'Gaibandha',
  'Kurigram',
  'Lalmonirhat',
  'Nilphamari',
  'Panchagarh',
  'Rangpur',
  'Thakurgaon',
  // Mymensingh (4)
  'Jamalpur',
  'Mymensingh',
  'Netrokona',
  'Sherpur',
] as const;
export type BdDistrict = (typeof BD_DISTRICTS)[number];

/** The old wizard's education types (owner-approved form, plan Q2). */
export const EDUCATION_TYPES = [
  'Bangla Medium (Bangla & English Version)',
  'English Medium (IGCSE & IB)',
  'Madrasha (Alia & Qawmi)',
  'Higher Education (University and Equivalent)',
  'Vocational, Diploma & Other Technical Education',
] as const;
export type EducationType = (typeof EDUCATION_TYPES)[number];

/** Machine codes in ApiError.code for the registration and payment endpoints; the web maps each to bn/en. */
export const REGISTRATION_ERROR_CODES = [
  'REGISTRATION_CLOSED',
  'PAYMENTS_UNAVAILABLE',
  'PAYMENTS_PAUSED',
  'EMAIL_REGISTERED',
  'EMAIL_IN_PROGRESS',
  'PHONE_REGISTERED',
  'PROMO_INVALID',
  'PROMO_USED_UP',
  'GRADE_LEVEL_UNKNOWN',
  'START_IN_PROGRESS',
  'START_REQUEST_REUSED',
  'PAYMENT_START_FAILED',
  'TOO_MANY_ATTEMPTS',
  'NO_REGISTRATION',
  'NOTHING_TO_RESUME',
  'RETRY_NOT_ALLOWED',
  'CANNOT_CANCEL',
  'START_OVER',
] as const;
export type RegistrationErrorCode = (typeof REGISTRATION_ERROR_CODES)[number];

/**
 * The owner's texts (DECISIONS 2026-10-31 "Duplicate email and phone at registration", owner, final). Any phone
 * conflict, an account or an attempt in progress, gets the one phone text.
 */
export const REGISTRATION_MESSAGES: Partial<
  Record<RegistrationErrorCode, { bn: string; en: string }>
> = {
  EMAIL_REGISTERED: {
    bn: 'এই email দিয়ে আগেই রেজিস্ট্রেশন হয়েছে। অনুগ্রহ করে login করুন।',
    en: 'Already registered. Please log in.',
  },
  PHONE_REGISTERED: {
    bn: 'এই ফোন নম্বর দিয়ে আগেই রেজিস্ট্রেশন হয়েছে। অন্য নম্বর দিন।',
    en: 'This phone number is already registered. Please use another number.',
  },
  PAYMENTS_PAUSED: { bn: 'পেমেন্ট এখন বন্ধ।', en: 'Payments are paused right now.' },
};

/** Where a registration attempt stands, as GET /registrations/current reports it (no personal data). */
export type RegistrationState =
  'awaiting_payment' | 'confirming' | 'completed' | 'failed' | 'expired' | 'needs_help';

/**
 * Short bn/en labels of each state, for a badge or a card (core's dashboard card, C4). The result page
 * (/register/result) shows the longer texts and the actions; a card links there for the states that need one.
 */
export const REGISTRATION_STATE_LABELS: Record<RegistrationState, { bn: string; en: string }> = {
  awaiting_payment: { bn: 'পেমেন্টের অপেক্ষায়', en: 'Waiting for payment' },
  confirming: { bn: 'পেমেন্ট নিশ্চিত করা হচ্ছে', en: 'Confirming the payment' },
  completed: { bn: 'রেজিস্ট্রেশন সম্পন্ন', en: 'Registered' },
  failed: { bn: 'পেমেন্ট সম্পন্ন হয়নি', en: 'Payment not completed' },
  expired: { bn: 'পেমেন্টের সময় শেষ', en: 'Payment time ran out' },
  needs_help: { bn: 'আমাদের দেখতে হবে', en: 'We are checking your payment' },
};

// ───────────── API shapes (docs/06-API.md "Registration and payment", "Admin payments and settings") ─────────────

/** The form's limits, as the API's StartRegistrationDto checks them. The web checks the same before it sends. */
export const REGISTRATION_FORM = {
  nameMin: 2,
  nameMax: 100,
  emailMax: 254,
  institutionMin: 2,
  institutionMax: 150,
  promoCodePattern: '^[A-Za-z0-9_-]{3,40}$',
} as const;

/** GET /registrations/info (public, cached 30 s). */
export interface RegistrationInfo {
  open: boolean;
  opensAt: string | null;
  closesAt: string | null;
  fee: { amountMinor: number; currency: string } | null;
  gradeLevels: { id: string; label: string }[];
  districts: string[];
  educationTypes: string[];
}

/** POST /registrations/start. Never an amount, a fee or a role. */
export interface StartRegistrationInput {
  startRequestId: string;
  name: string;
  phone: string;
  email: string;
  district: string;
  institution: string;
  educationType: string;
  gradeLevelId: string;
  promoCode?: string;
}

/**
 * Which checkout `paymentUrl` opens. 'paystation': the real gateway, followed over https only. 'fake': the dev/CI fake
 * server, which may be http. The API says 'fake' only while PAYSTATION_ENV=fake, which it refuses in production.
 */
export type CheckoutGateway = 'paystation' | 'fake';

/** 201 from start and retry: the PayStation checkout to send the browser to. */
export interface StartRegistrationResult {
  paymentUrl: string;
  gateway: CheckoutGateway;
  invoiceNumber: string;
  amountMinor: number;
  /** Always BDT (settings.currency is CHECKed to it), as the API's StartResponse says. */
  currency: 'BDT';
}

/** 200 from POST /registrations/current/resume: the open checkout again. */
export interface ResumeRegistrationResult {
  paymentUrl: string;
  gateway: CheckoutGateway;
}

/** GET /registrations/current: this browser's attempt (the `sirat_reg` cookie). No personal data. */
export interface CurrentRegistration {
  state: RegistrationState;
  invoiceNumber: string | null;
  amountMinor: number | null;
  currency: string | null;
  expiresAt: string | null;
  canResume: boolean;
  canRetry: boolean;
  /**
   * The new participant ID (canonical), only while `completed` and for PARTICIPANT_ID_SHOWN_HOURS after it: the
   * cookie can outlive the visit on a shared computer, and the email and the dashboard keep it. Otherwise null.
   */
  participantId: string | null;
}

/** How long the result page may show a new participant ID after the registration completes. */
export const PARTICIPANT_ID_SHOWN_HOURS = 24;

/** GET /registrations/me: the logged-in student's registration and its payment. */
export type MyRegistration =
  | { registered: false }
  | {
      registered: true;
      registeredAt: string;
      /**
       * Masked by the server (maskParticipantId, "ON •••• •••• •52"): with the email the full ID is a login, so it
       * leaves the API only on GET /admit-card (its owner, behind copy) and the result page's one-time read
       * (GET /registrations/current, 24 h). Shown as it is.
       */
      participantIdMasked: string;
      category: Category | null;
      gradeLevel: string | null;
      payment: {
        invoiceNumber: string;
        amountMinor: number;
        currency: string;
        status: PaymentStatus;
        paidAt: string | null;
      };
    };

/**
 * GET /payments/mine (S13): one of the logged-in user's own payments, newest first, with its real status. A payment
 * carries the account only once it is paid (pay-then-register), so the list is usually the one paid payment, plus a
 * second one when the student paid twice.
 */
export interface MyPayment {
  id: string;
  invoiceNumber: string;
  amountMinor: number;
  currency: string;
  status: PaymentStatus;
  createdAt: string;
  paidAt: string | null;
}

/** The payment receipt PDF's refusals (S13): the codes in an error answer's `details`. */
export const PAYMENT_RECEIPT_REFUSALS = [
  /** Only a paid payment has a receipt (409): never one that failed, expired or was refunded. */
  'not_paid',
  /** Not made yet, expired, or made from details that have changed since (404; ask again). */
  'pdf_not_ready',
  /** The queue or the cache Redis is down (503). */
  'pdf_unavailable',
] as const;
export type PaymentReceiptRefusal = (typeof PAYMENT_RECEIPT_REFUSALS)[number];

/**
 * POST /payments/:id/receipt {locale} (S13): the worker renders the receipt of the caller's own paid payment and
 * keeps it 3 minutes. `ready`: GET /payments/:id/receipt?locale= returns it now; `pending`: ask GET again shortly.
 * The same languages and answers as the admit card PDF.
 */
export type PaymentReceiptStatus = AdmitCardPdfStatus;

/** Review reasons the settlement and the verify job set on a payment (RUNBOOK §11 says what to do with each). */
export const PAYMENT_REVIEW_REASONS = [
  'success_without_trx_id',
  'email_taken',
  'phone_taken',
  'duplicate_payment',
  'abandoned_attempt_paid',
  'attempt_invalid',
  'amount_mismatch',
  'invoice_mismatch',
  'trx_id_reused',
  'paid_trx_mismatch',
  'refund_reported',
  'late_success',
  'failed_after_paid',
  'manually_reconciled',
] as const;
export type PaymentReviewReason = (typeof PAYMENT_REVIEW_REASONS)[number];

/** GET /admin/payments filters (all exact matches). */
export interface AdminPaymentQuery extends PageQuery {
  invoice?: string;
  trx?: string;
  phone?: string;
  email?: string;
  status?: PaymentStatus;
  review?: boolean;
}

export interface AdminPaymentRow {
  id: string;
  invoiceNumber: string;
  amountMinor: number;
  currency: string;
  status: PaymentStatus;
  trxId: string | null;
  paidAmountMinor: number | null;
  gatewayStatus: string | null;
  gatewayAccount: string;
  /** A reason this web does not know yet is shown as its raw text. */
  reviewReason: string | null;
  checkCount: number;
  lastCheckedAt: string | null;
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
  userId: string | null;
  attempt: { status: string; email: string; phone: string; name: string };
}

/** One entry of a payment's log (the stored gateway answer itself stays in the API). */
export interface AdminPaymentEvent {
  id: string;
  source: string;
  outcome: string;
  statusCode: string | null;
  trxStatus: string | null;
  trxId: string | null;
  byAdmin: boolean;
  createdAt: string;
}

export interface AdminPaymentDetail {
  payment: AdminPaymentRow;
  events: AdminPaymentEvent[];
}

/** PUT /admin/settings/:key: the keys an admin may change, and their limits. */
export const ADMIN_SETTING_KEYS = [
  'registration_fee_minor',
  'registration_open',
  'registration_opens_at',
  'registration_closes_at',
  'payment_expiry_minutes',
] as const;
export type AdminSettingKey = (typeof ADMIN_SETTING_KEYS)[number];
export const ADMIN_SETTING_LIMITS = {
  feeMinTaka: 10,
  feeMaxTaka: 10_000,
  reasonMin: 3,
  reasonMax: 200,
  reconcileReasonMin: 10,
  reconcileReasonMax: 200,
} as const;

export interface AdminSetting {
  key: AdminSettingKey;
  value: string | number | boolean | null;
  updatedAt: string;
}

/*
 * Demo data (exam's framework; payments' part: registrations, payments, book orders). Demo rows carry these markers,
 * and nothing real may: the registration form refuses the email domain, the payment config refuses the label, and a
 * real account's invoice prefix is 1-3 characters, so DEMO never collides.
 */
export const DEMO_EMAIL_DOMAIN = 'demo.sirat.invalid';
export const DEMO_ACCOUNT_LABEL = 'demo';
export const DEMO_INVOICE_PREFIX = 'DEMO';

/** True for an address on the demo marker domain (exactly that domain, any case). */
export function isDemoEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);
}
