# App Store review account

> **Blocked (2026-11-21):** the Apple Developer membership has expired and there
> is no payment method on file. The account and seed below are ready, but
> App Store Connect, TestFlight and any EAS iOS build require renewal first.

App Review needs a working sign-in and a family that already has data. An empty
app looks broken and slows the review down.

## 1. Create the account

Supabase → Authentication → Users. The account already exists; to recreate it:

| Field | Value |
|---|---|
| Email | `demo@doplan.se` (exists; confirmed on 2026-11-21) |
| Password | `Doplan-Demo-2026!` — move it into the password manager and rotate after the first review round |
| Auto confirm user | **on** (otherwise review cannot sign in) |

Use a different address if you prefer; update `demo_email` in
`supabase/demo_account.sql` (already applied on 2026-11-21) to match.

## 2. Seed the family

Run `supabase/demo_account.sql` (already applied on 2026-11-21) in the Supabase SQL editor. It creates:

- the “Demo Parent” profile (not searchable, so real users never find it),
- two children, Alma and Nils,
- events for today and the next two days,
- a Monday–Thursday custody pattern,
- three expenses (one paid), contacts and two weekly activities.

Re-running it replaces the demo family; it never touches real data.

Keep the dates relative — the script uses `current_date`, so re-run it before a
submission if the last seed is old and the calendar looks empty.

## 3. App Store Connect

App Store Connect → your app → **App Information** → *App Review Information*:

- **Sign-in required**: yes
- **User name**: `demo@doplan.app`
- **Password**: the one you set

Notes for the reviewer:

```
DoPlan is a shared family planner. Sign in with the demo account above; it
already has two children, calendar events, a custody schedule, expenses,
contacts and activities.

To try the main flows: Home → tap a child → Calendar (add an event) →
Economics (add an expense, mark it paid) → Messages. Profile → Settings has
sign-out and account deletion.

DoPlan Pro is an optional auto-renewing subscription (monthly or yearly). The
paywall is under Profile → Settings → DoPlan Pro, with restore, terms and
privacy. Everything in the main flows above works without it.
```

The demo account intentionally has no co-parent: that flow needs a second
confirmed mailbox. Mention it if the reviewer asks rather than leaving a
half-set account behind.

## 4. Maintenance

- Re-run the seed script before each submission or TestFlight round.
- Rotate the password after review and update App Store Connect.
- If Apple reports “account not confirmed”, check the user still has
  *Email confirmed* set in Supabase.
- The account is excluded from user search (`is_searchable = false`), so it does
  not leak into real families’ contact pickers.
