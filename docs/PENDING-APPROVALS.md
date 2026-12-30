# Pending Approvals — Sirat Leadership Olympiad

**Prepared:** 2026-12-07  
**Purpose:** Keep outstanding client/owner decisions separate from implementation work. The defaults below are already documented in the project plans; confirm or change them before the affected launch/configuration step. No client response is recorded here unless it is explicitly marked as approved.

## Client decisions

| ID | Approval needed | Current documented proposal/default | Why it matters | Needed by / impact |
|---|---|---|---|---|
| C1 | Confirm the grade-to-category mapping for all 17 grades: Activist, Ambassador and Achiever. | Use the previous bands: grades 1–4 Activist, 5–10 Ambassador, 11–17 Achiever. | Category affects registration, eligibility and reporting. | Before confirming category seed data and opening registration. |
| C2 | Confirm the Ambassador program rules: approval flow, referral reward and rank thresholds. | Admin approves a paid student (no application form); 10 points per paid referral; Bronze 0, Silver 100, Gold 250; task points are set per task by admins. These values are configurable in the admin panel. | Confirms what ambassadors are promised. The panel and admin controls are planned/built; changing the values is configuration, not a new panel design. | Before publicly announcing the program or its rewards. |
| C3 | Provide final Bangla and English Privacy, Terms and Refund Policy text, and verify the refund wording. | Placeholder text remains; the current proposal says the registration fee is non-refundable. | Required for accurate public/legal pages and PayStation review. | Before replacing placeholders and before live merchant review. |
| C4 | Confirm the registered business/organiser name, address, public contact email and phone shown on the site. | Values are supplied by the client and kept in the site's shared content configuration. | Required public business facts; placeholder/noindex status must not be removed until verified. | Before live merchant review and public launch. |
| C5 | Confirm the final public brand/design and any requested marketing content beyond the current entry/About pages. | Phase D marketing design is deferred until the client confirms it. | Prevents polishing the public site against an unapproved design. | Before starting Phase D. |
| C6 | Confirm registration open/close dates and the public schedule. | The fee is already set to 400 BDT; dates remain configurable and are not hard-coded. | Controls registration availability and public messaging. | Before opening registration. |
| C7 | Confirm the expected peak number of users and whether many users will start an exam at the same time. | Current load-test estimate is 1,300–3,800 concurrent users. | Determines the surge-test target and launch capacity decision. | Before final load test and go/no-go. |
| C8 | Confirm the support commitment to the client: exam-day coverage or 24/7. | Current default is exam-day coverage. | Sets operational staffing and support expectations. | Before agreeing the service/support commitment. |
| C9 | Confirm final certificate wording, signature images, and which awards/categories should appear on the certificate. | Current plan: participation, promotion and winner certificates; final client wording and signature images are still required. | Required to finish and approve certificate output. | Before certificates are issued with final branding/content. |

## Owner / operations decisions and supplied items

| ID | Decision or item | Current documented proposal/default | Why it matters | Needed by / impact |
|---|---|---|---|---|
| O1 | Choose the off-server backup destination. | Local verified backups exist; the off-server target is still open. | A local-only backup does not protect against loss of the VPS. | Before production backup drill/go-live. |
| O2 | Decide whether to maintain a Malaysia/AWS fallback plan. | Single VPS is the current operating model; fallback plan remains open. | Defines recovery expectations if the primary VPS fails. | Before final disaster-recovery sign-off. |
| O3 | Supply/verify the production domain, Cloudflare account and DNS/TLS setup. | Cloudflare Full (strict) with Origin CA is the documented TLS approach. | Required for the production hostname, HTTPS and live gateway review. | Before production deployment and merchant review. |
| O4 | Complete Amazon SES sending-domain verification and SPF/DKIM/DMARC. | Amazon SES is the selected provider; dev email uses Mailpit. | Account emails and payment notifications must work in production. | Before registration opens. |
| O5 | Supply the approved live PayStation merchant account and confirm enabled payment methods. | Sandbox implementation is the current basis; production credentials are not stored in this document. | Required for live payment processing. | Before the real-payment check and opening registration. |
| O6 | Decide the promised support coverage with the client (see C8) and document the on-call owner. | Exam-day coverage is the current default. | Must match the actual operations rota. | Before launch/support agreement. |

## Already decided — no approval currently pending

- Registration fee: **400 BDT**.
- Student and ambassador login: email + participant ID; no password.
- Admin and manager use password + 2FA. The current decision does **not** require jury 2FA; an older progress note calling this pending should not be treated as an approval item.
- Ambassador panel scope: promo code, referrals, points/rank, tasks and team; admin approval/revocation and configurable points/ranks are documented in the Core plan.
- Core ambassador defaults: admin approves a paid student; referral code is server-generated; revoked codes stop new referrals while old referrals remain.

## Approval record

Record answers in `docs/DECISIONS.md` with the date, then update this table to **Approved** or replace the proposal with the agreed value.

| ID | Decision / response | Approved by | Date | Status |
|---|---|---|---|---|
| C1–C9, O1–O6 | No new approvals recorded in this document. | — | — | Pending confirmation |

## Source documents

- `docs/OPEN-QUESTIONS.md`
- `docs/plans/CORE-PLAN.md` (especially C5 Ambassadors, Q4 rounds/certificates, Q5 public texts)
- `docs/plans/LAUNCH-PLAN.md`
- `docs/DECISIONS.md`
- `docs/RUNBOOK.md`
