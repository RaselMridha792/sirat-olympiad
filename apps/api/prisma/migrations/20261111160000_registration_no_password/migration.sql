-- Registration without a password (payments P2; owner decision 2026-11-10, DECISIONS "The participant ID"): students
-- and ambassadors sign in with their email and participant ID (A2's 20261111120000_participant_login_passwords). The
-- registration form no longer asks for a password, settlement creates the account with password_hash NULL, and this
-- migration closes the gap and adds the reverse of A2's users_password_for_staff. Hand-written: Prisma sees no change.

-- 1. A student's or ambassador's hash written between A2's migration and this one (settlement still wrote one).
UPDATE "users" SET "password_hash" = NULL
  WHERE "role"::text IN ('student', 'ambassador') AND "password_hash" IS NOT NULL;

-- 2. Attempts started before P2 still keep the form's password hash in their stored form: it goes, as the D6 scrub
--    (housekeeping/attempt-scrub.ts) clears old forms. Settlement ignores a hash anyway (payment-settlement.ts).
UPDATE "pending_registrations" SET "payload" = "payload" - 'passwordHash'
  WHERE "payload" IS NOT NULL AND jsonb_typeof("payload") = 'object' AND "payload" ? 'passwordHash';

-- 3. Students and ambassadors have no password; staff always have one (A2's CHECK).
ALTER TABLE "users" ADD CONSTRAINT "users_no_password_for_students"
  CHECK ("role"::text NOT IN ('student', 'ambassador') OR "password_hash" IS NULL);
