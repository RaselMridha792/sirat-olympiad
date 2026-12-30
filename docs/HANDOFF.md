# HANDOFF — read this first on a new machine (written 2026-12-30)

Rasel is moving to a fresh machine (Kali Linux). This file is for the Claude Code session that opens this repo there: what the project is, where it stands, what was done in the last sessions, and what comes next.

The Claude Code memory of the old machine does not move by itself: its folder name depends on the old Windows path. A copy of that memory, and the files that must never be in this public repo, are in the **private** repo `RaselMridha792/sirat-olympiad-archive`, branch `handoff/2026-12-30` (section 7).

## 1. Read order

1. **This file.**
2. `CLAUDE.md`: the rules, which still hold.
   - Reply to Rasel in Bengali; code, comments and docs stay in English.
   - Commits are authored by the owner only, with no AI co-author trailers.
   - Branch, then pull request, then merge. Never push to `main`.
   - Before every push, `git merge-base --is-ancestor 7587f2f HEAD` must fail.
3. From the private handoff branch (section 7):
   - `HANDOFF-PRIVATE.md`: access, the security steps for the new machine, and the client items;
   - `claude-memory/sirat-status.md`: the detailed status snapshot.
4. As needed: `docs/DECISIONS.md` (newest first), `docs/RUNBOOK.md` (operations, deploy section 2, load test section 19), `docs/plans/LAUNCH-PLAN.md`.

## 2. How we work (Rasel's preferences)

- Since 2026-12-16 Claude handles the project day to day: picks the next task, reviews, merges and deploys.
- Merges, pushes and deploys go ahead on Rasel's go for the tasks he named. Ask again for any new outward step.
- **Pace:** one task at a time, fast; then PR, CI, merge, and deploy live in the same go.
- **Decisions:** ask them as a multiple-choice quiz (the AskUserQuestion tool), with a recommended option first.
- **At the end of every work session:** update the status memory (`sirat-status`), so the next session has the full picture.
- **CI:**
  - 4 jobs, about 15 minutes; `deploy.sh` needs a green run on the exact `main` SHA.
  - Two known flakes, each fixed by `gh run rerun <id> --failed`: the bootstrap apt step and the admit-card PDF statement-count test.

## 3. Where it stands (2026-12-30)

- **Live:** https://sirat.raselmridha.com on the Hostinger VPS, release **1760fa7** since 2026-12-19 14:51 UTC (`main` = 1760fa77, merge of #65).
  - The previous release is f8129537. Its images are kept, so `scripts/deploy.sh --rollback` works.
  - PayStation is in sandbox and registration is closed.
  - The admin 2FA requirement is off for testing.
  - `SENTRY_DSN` is blank, so error tracking is off.
- **No open pull requests.** Nothing was merged or deployed after 19 Dec.
- **Built:** every feature that does not wait on the client:
  - registration and payment, participant-ID login, staff accounts with 2FA;
  - the exam engine, results and the answer-key correction;
  - leaderboards, ambassadors, points, tasks, teams, rounds, the video round and the jury;
  - the certificate, admit card and receipt PDFs; learning resources (S16); traffic sources (M11);
  - error tracking for the API and the web (off until a DSN);
  - deploy, backup and monitoring; the load test (L14 part 2).
- **Load test** (17 and 19 Dec, k6 inside a staging copy on the VPS; DECISIONS "2026-12-19 — Load test on the VPS"):
  - zero lost submissions in every run: 4,000 students in the exam surge, 4,000 in the time-up burst, and 8,000 as 2× stress;
  - the login knee is between 200 and 300 logins/s;
  - PgBouncer's 0.5-core cap was the bottleneck. It now has 1 core (#65), and the 4,000-student surge passes every threshold.

## 4. What was done in the last sessions (newest first)

- **2026-12-19:**
  - **Load test:** login rates of 300, 400 and 600/s; the exam surge, the time-up burst and the 8,000-student stress.
    - Found and fixed: k6 could not read mode-600 scripts, so `load-staging.sh` now runs k6 as the clone's user.
    - Found: a root cron `docker image prune -af` deleted the rollback images. Rasel fixed it as root (now `-f`). RUNBOOK §2 "Keep the images".
    - Merged as #64.
  - **PgBouncer to 1 core** (#65): applied on the VPS as a data-service step, then deployed 1760fa7.
  - **Decision quiz** (section 5).
- **2026-12-17:**
  - **Web error tracking** (#63):
    - the Next server's `onRequestError`;
    - browsers report to the web's own `POST /client-errors`;
    - no message or URL values are ever sent.

    Deployed f812953.
  - **Decision quiz:** M12 means an admin-granted extra attempt; the profile photo is stored on the VPS; GlitchTip; k6 now; old worktrees deleted.
  - **Load test, login part:** 25–200 logins/s, all passed.
- **2026-12-16:**
  - Claude took over the project.
  - Merged #45–#62: the admit card and certificate PDFs; payment history with the receipt PDF (S13); staff accounts with block and unblock; registration dates in settings; error tracking for the API; learning resources (S16); Next 16.4.5; traffic sources (M11).
  - Deployed three times.

## 5. Rasel's decisions not yet built (quiz of 2026-12-19)

| Item | Decision |
|---|---|
| **M12 extra attempt** | Only the NEW attempt counts (the old one is kept, voided, as history). Grant only while the exam window is open; the new timer is min(start + duration, window_end). **Admin and manager** may grant, with a required reason, audited. |
| **S10 profile photo** | Optional; the student can add, change or remove it. Shown only on the student's own profile and on the admin and manager student pages, never in PDFs. Stored on the VPS (a Docker volume, in backups). |
| **GlitchTip** | On the same VPS as its own compose project; the UI only through an SSH tunnel (no public port); email alerts wait for SES. Then `SENTRY_DSN` (set by the operator) and browser source maps. |
| **Admin and manager 2FA requirement** | Turn it on **now**. Check first what happens to admins who have not enrolled, then guide Rasel through enrolling his authenticator. |
| **Jury 2FA** | Not required. Fix CLAUDE.md §4, which still lists it as pending. |
| **Off-server backup (O1)** | Cloudflare R2. Rasel creates the account, the bucket and the keys. |
| **Fallback server (O2)** | Not now; reconsider after launch. |
| **Domain (O3)** | A new domain (name to come) with Cloudflare in front; then an Origin CA certificate, with no renewals. |
| **On-call (O6)** | Rasel and one more person (name and email to come). |
| **Categories** | Wait for the client (C1); three categories meanwhile. |
| **Brand name** | "Sirat Leadership Olympiad" is final. Remove it from the pending lists. |

## 6. Next steps, in order

1. **M12 extra attempt.**
   - `Attempt` has `@@unique([userId, examId])`, and the `attempts_guard` trigger refuses DELETE and any new row that is not `in_progress`.
   - So this needs a plan first: a schema change (e.g. an attempt number or a voided status, plus a grants table with the reason and who granted it), then scoring, the leaderboard snapshot, results and the admin UI. Read EXAM-PLAN and the RULEBOOK exam rules before coding.
2. **S10 profile photo** (decisions above; image validation and re-encoding, EXIF stripped; served only with authorisation).
3. **GlitchTip** setup (decisions above).
4. **Small items:**
   - an admin editor for the ambassador rank thresholds (data in `rank_thresholds`);
   - an alert for payments still `pending` past their expiry (RUNBOOK "Payments stuck");
   - fix the flaky admit-card statement-count test;
   - RUNBOOK §2: recreating PgBouncer waits the whole 60 s stop timeout, because the API's pooled connections never close;
   - fix the certificate date in the docs: the Let's Encrypt certificate ends on **2027-02-08**, not ~2027-01-09. Renewing it needs root, and the question goes away once the new domain is on Cloudflare;
   - the jury-2FA and brand-name doc fixes.
5. **Turn the admin 2FA requirement on** with Rasel.
6. **Waits on Rasel:**
   - the Cloudflare account and the R2 bucket;
   - the new domain;
   - the second on-call person;
   - SES domain verification (O4);
   - the live PayStation merchant (O5).
7. **Waits on the client** (details in the private handoff): the categories, the legal texts, the business facts, the dates, the design and the certificate wording.

   Registration cannot open before C1, C3, C4 and C6, plus O4 and O5.

## 7. Setting up the new machine

1. **Tools:** git, the GitHub CLI (`gh auth login` with a NEW token or key), Node `^22.13.0` or `>=24`, pnpm 10.34.9 (`corepack enable`, from `package.json` `packageManager`), Docker with Compose v2.
2. **Code:**
   - Clone `RaselMridha792/sirat-olympiad`.
   - Clone the private `RaselMridha792/sirat-olympiad-archive`, then `git -C sirat-olympiad-archive checkout handoff/2026-12-30`.
   - The old reference project (`reference/`) is in the archive too. It stays local and git-ignored, never in the public repo.
3. **Local setup:** `pnpm install`, `pnpm --filter @sirat/shared build`, then RUNBOOK section 0. Make new local `.env` files from `.env.example`; never copy the old ones.
4. **Claude memory:**
   - Open Claude Code in the clone once, so it creates `~/.claude/projects/<folder for this path>/`.
   - Copy `claude-memory/*.md` from the private branch into that folder's `memory/`.
   - `MEMORY.md` is the index.
5. **VPS access:** make a NEW SSH key on the new machine. Rasel puts its public half on the VPS and removes the old one, as root from the Hostinger console. The steps are in `HANDOFF-PRIVATE.md`. Never reuse the old laptop's key.
6. **Branches saved on 2026-12-30:**
   - this branch `backup/2026-12-30-handoff`;
   - `backup/2026-12-30/<name>` for 4 local branches that were never pushed (all of them old, stale work);
   - in the private archive, 3 more `backup/2026-12-30/<name>` branches whose history predates the public repo.

   None of them needs merging.
