# DoPlan execution plan

Baseline commit: `60b602d` — design system, screen overhaul, audit fixes.
Linear workspace: **Doplan** (team `DOP`), project **Doplan V1**.
Audit: [AUDIT.md](./AUDIT.md). Screens: [docs/screens](./docs/screens).

## Working rules

- Work directly on `main`. **No branches.**
- One commit per ticket. Group tickets into one commit only when the change is
  genuinely shared (e.g. env + CI setup, card + filter in the same feature).
- Move the ticket to **In Progress** before starting, **In Review** after the
  commit lands. Add a short comment with the commit hash and any deployment step
  that still has to be done in Supabase/App Store Connect.
- Do not push unless the user asks.
- Keep `tsc --noEmit --skipLibCheck` and `expo lint` clean before each commit.
- Some work cannot be completed from the repo alone (Supabase service-role
  migrations, edge-function deploys, App Store Connect, EAS, analytics).
  Implement the code/SQL, document the one manual step, and leave the ticket In
  Review only when nothing else can be done locally.

## External prerequisites

- Supabase dashboard access for applying migrations and deploying edge functions.
- A service-role key (or dashboard access) for the RLS/policy tests.
- EAS/App Store Connect access for the review account, screenshots and builds.
  **Blocked since 2026-11-21: the Apple Developer membership has expired and
  there is no card on file.** Renew it before any iOS build, TestFlight upload,
  universal-link test or App Store submission.
- Android emulator/SDK for DOP-103 (the local command-line tools are too old),
  and a first Android build to produce the signing fingerprint for
  `www.doplan.se/.well-known/assetlinks.json`.
- Production domain: decided — **www.doplan.se** (DOP-89/118). AASA is live;
  assetlinks is pending the Android build.
- GitHub Actions secrets `EXPO_PUBLIC_SUPABASE_URL` and
  `EXPO_PUBLIC_SUPABASE_ANON_KEY` (the local gh token cannot write secrets).

## Order

| # | Ticket | Title | Status |
|---|---|---|---|
| 1 | DOP-124 | Move Supabase credentials to environment variables | In Review |
| 2 | DOP-90 | Add a root error boundary and crash reporting | In Review |
| 3 | DOP-93 | CI: type-check, lint and smoke tests before EAS builds | In Review |
| 4 | DOP-99 | Data: fix invalid child birth dates and validate on save | In Review |
| 5 | DOP-89 | Auth: allow-list password-reset redirects and add a universal link | In Review |
| 6 | DOP-94 | Auth: add a demo/review account and resend-confirmation flow | In Review |
| 7 | DOP-95 | Database: version the base schema and RLS policies | In Review |
| 8 | DOP-91 | Privacy: stop profile email enumeration | In Review |
| 9 | DOP-96 | Co-parent access: replace silent grant with an invite/consent flow | In Review |
| 10 | DOP-92 | Push notifications for messages, invites, custody and expenses | In Review |
| 11 | DOP-102 | Migrate edit-event and custody modals to the new form kit | In Review |
| 12 | DOP-104 | Calendar: add week view (and decide on year view) | In Review |
| 13 | DOP-100 | Calendar: month swipe, tap-any-hour creation and drag-to-move | In Review |
| 14 | DOP-98 | Recurring events: edit single vs series, alerts, persist reminders | In Review |
| 15 | DOP-101 | Expenses: add payer_user_id and calculate balances by user | In Review |
| 16 | DOP-97 | Expenses: categories, receipts, recurring expenses and settle-up history | In Review |
| 17 | DOP-111 | Activities: migrate weekday data, add exceptions and conflict warnings | In Review |
| 18 | DOP-109 | Onboarding after signup: add first child and invite a co-parent | In Review |
| 19 | DOP-113 | Offline cache and explicit error/retry states | In Review |
| 20 | DOP-116 | Dark mode and accessibility sweep of legacy calendar/custody UI | In Review |
| 21 | DOP-120 | Notification settings screen and Android notification assets | In Review |
| 22 | DOP-103 | Platform: decide Android scope, add Google sign-in if needed, test Android | In Review |
| 23 | DOP-105 | Chat: remove N+1 conversation queries and clean up group message model | In Review |
| 24 | DOP-106 | Chat: pagination, read receipts, typing indicators and mark-all-read | In Review |
| 25 | DOP-112 | Chat: add photo and file attachments | In Review |
| 26 | DOP-107 | Profile: derive age from birth date and allow birthday editing | In Review |
| 27 | DOP-108 | Contacts and activities: search, contact import and address field | In Review |
| 28 | DOP-110 | Avatar upload validation and account-deletion storage cleanup | In Review |
| 29 | DOP-114 | Signed-in polish: sheet keyboard room, skeleton loaders, photo permission UX | In Review |
| 30 | DOP-115 | iPad layout pass | In Review |
| 31 | DOP-118 | Legal links and universal links for invites and events | In Review |
| 32 | DOP-119 | Localisation: implement Swedish (decision: ships in v1) | In Review |
| 33 | DOP-125 | Add README/runbook for Supabase, deep links and releases | In Review |
| 34 | DOP-117 | Home: today-across-the-family summary and global search | In Review |
| 35 | DOP-121 | Analytics and App Store release assets | In Review |
| 36 | DOP-122 | Remove unused template components and assets | In Review |
| 37 | DOP-123 | Calendar import (ICS/Google) and public holidays | In Review |

## Why this order

1. Foundation first: config, error handling, CI, data integrity, auth and privacy
   make every later ticket safer.
2. Consent and notifications come before feature work because they affect the
   data model (invites, tokens, alerts).
3. Calendar and expenses next: the largest product gaps and the most code.
4. Chat and profile after that, then platform/UX sweeps.
5. Backlog items last.

## Resuming in a fresh context

1. Read this file, `AUDIT.md`, and `git log --oneline -10`.
2. Query Linear: `team DOP`, exclude `completed`/`canceled`; the first `Todo` in
   this table is the next ticket.
3. Claim it in Linear (In Progress), implement, run `tsc`/`lint`, commit as
   `DOP-XXX: <title>`, then set it In Review with the commit hash.
4. Update the Status column here as you go (or leave the table and use Linear).
