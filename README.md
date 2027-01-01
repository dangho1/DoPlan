# DoPlan

A shared family planner for separated and co-parenting families: one calendar,
custody schedules, activities, contacts, shared expenses and chat.

Expo Router (SDK 54) · React Native 0.81 · TypeScript · Supabase (Postgres, Auth,
Storage, Realtime) · React Query.

## Quick start

```bash
npm ci
cp .env.example .env.local        # fill in the Supabase URL and anon key
npx expo run:ios                  # builds the native app and starts Metro
```

Requirements: Node 22, Xcode 26+ for iOS. Android needs the current Android SDK
command-line tools (see [docs/android.md](./docs/android.md)).

Everyday commands:

| Command | What it does |
|---|---|
| `npm start` | Metro only |
| `npm run ios` / `npm run android` | Native run |
| `npm run type-check` | `tsc --noEmit --skipLibCheck` |
| `npm run lint` | `expo lint` |
| `npm test` | Unit tests (`node:test` + `tsx`) |
| `npm run smoke` | Bundles the iOS app; catches broken imports/config |
| `npm run codegen` | Regenerate `database.types.ts` from the live schema |

CI (`.github/workflows/ci.yml`) runs type-check, lint, tests and the smoke
bundle on every push and pull request; the release workflow refuses to start EAS
unless those pass.

## Environment variables

All client config is read once in `lib/env.ts`; a missing required value fails
loudly at startup instead of silently pointing at the wrong project.

| Variable | Required | Purpose |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | yes | Public anon key (shipped in the bundle) |
| `EXPO_PUBLIC_SENTRY_DSN` | no | Crash reporting; disabled when empty |
| `EXPO_PUBLIC_APP_ENV` | no | Sentry environment tag |
| `EXPO_PUBLIC_AUTH_REDIRECT_URL` | no | HTTPS password-reset redirect |
| `EXPO_PUBLIC_APP_LINK_HOST` | no | Public host for universal/share links |
| `EXPO_PUBLIC_TERMS_URL` / `EXPO_PUBLIC_PRIVACY_URL` | no | Legal pages |
| `EXPO_PUBLIC_REVENUECAT_IOS_KEY` | no | Apple SDK key for DoPlan Pro; empty = billing disabled |
| `EXPO_PUBLIC_GOOGLE_SIGN_IN` | no | `true` shows "Continue with Google" |
| `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` | no | Google SDK key for DoPlan Pro |
| `EXPO_PUBLIC_BILLING_DEV_UNLOCK` | no | `__DEV__`-only Pro unlock for local UI work |
| `APP_LINK_HOST` | no | Build-time only: adds the iOS/Android universal-link config |
| `SENTRY_ORG` / `SENTRY_PROJECT` | no | Enables the Sentry build plugin |

Never put a service-role key in an `EXPO_PUBLIC_*` variable — everything with
that prefix is inlined into the app bundle.

## Database

The schema lives in `supabase/*.sql`. There is no migration tool wired up; the
files are written to be **idempotent** and are applied in the Supabase SQL
editor. Apply the base file first, then the feature files once each (order
matters only where a file references another, e.g. invites depend on
`base_schema.sql`).

| Order | File | What it adds |
|---|---|---|
| 1 | `base_schema.sql` | `children`, `user_children`, `calendar_events`, `user_profiles` + RLS |
| 2 | `profile_privacy.sql` | Connected-profile RLS, `profile_directory`, exact invite lookup |
| 3 | `children_birth_date.sql` | Cleans invalid birthdays, constrains the column |
| 4 | `child_guardian_invites.sql` | Co-parent invites + accept/decline RPCs |
| 5 | `push_notifications.sql` | Push tokens, Expo fan-out triggers (`pg_net`) |
| 6 | `notification_preferences.sql` | Per-user push/reminder switches |
| 7 | `recurring_events.sql` | Single-occurrence exceptions, persisted reminders |
| 8 | `expenses_payer_user_id.sql` | Payer identity + backfill |
| 9 | `expenses_extras.sql` | Categories, receipts, recurring costs, settlements |
| 10 | `activities_weekday_migration.sql` | One-time Sunday→Monday weekday fix |
| 11 | `chat_cleanup.sql` | `conversation_overview()`, nullable group receiver |
| 12 | `chat_read_state.sql` | Mark-all-read RPC |
| 13 | `chat_attachments.sql` | Private attachment bucket + policies |
| 14 | `profile_age.sql` | Age derived from birthday |
| 15 | `contacts_address.sql` | Contact street address |
| 16 | `account_cleanup.sql` | Account deletion also removes stored files |
| 17 | `demo_account.sql` | Seeds the App Store review family |
| 18 | `family_subscriptions.sql` | DoPlan Pro entitlement + family-wide resolution |
| 19 | `children_color_backfill.sql` | Assign child colors where none is configured |
| 20 | `chat_group_message_insert.sql`, then re-run `chat_attachments.sql` | Allow group messages and attachment-only photo, file and voice messages |
| 21 | `chat_theme.sql` | Shared chat themes and private chat photos, after chat attachments |
| 22 | `realtime_today.sql`, then `realtime_calendar.sql` | Publish calendar changes and one-date cancellations to Home and Calendar |
| 23 | `custody_override_requests.sql` | Request and approve a shared custody change, after `custody_overrides_schema.sql` |
| 24 | `chat_reactions_replies.sql` | Message reactions, quoted replies and the `set_message_reaction` RPC |
| 25 | `custody_schedule_change_requests.sql` (re-run) | Proposal push trigger, Realtime publication, atomic `approve_custody_schedule_change_request()`, cancel-own-proposal policy (DOP-159/164) |
| 26 | `username_uniqueness.sql` | Stable unique usernames, 180-day `change_username()`, invite co-parent by user id (DOP-161/166) |
| 27 | `chat_block_report.sql` | Block and report in chat: `user_blocks`, `content_reports`, `block_user()`, `submit_report()`; `create_conversation()` now requires friends and refuses blocked pairs. Review open reports in the SQL editor (query at the bottom of the file) |
| 28 | `push_language.sql` | Pushes in the language of the receiving phone (Swedish/English). Replaces `send_push_to_users()` and every notification function, so re-run it after re-running an older file that defines one |
| 29 | `activity_decisions.sql` | Decline as well as approve an activity; `decided_by`/`decided_at`; editing a declined activity asks again; push to the author on a decision (DOP-189). After `activity_approvals.sql` and `push_language.sql` |
| 30 | `chat_admins.sql` | Chat admins (`admin_ids`, creator by default), admin-only delete/remove, `set_conversation_admin()`, leaving a two-person chat hides it for you only (`cleared_at`); members and admins can no longer be changed with a plain UPDATE (DOP-183) |
| 31 | `request_reminders.sql` | "Send reminder" for unanswered requests: `request_reminders`, `remind_about_request()` (at most one push a day per request). After `push_language.sql`, `activity_decisions.sql`, `child_guardian_invites.sql`, `custody_request_reminders.sql`, `custody_schedule_change_requests.sql` and `chat_block_report.sql` |
| 32 | `todos.sql` | To-do list per child or for yourself (homework and the like) with a start and a due day, seen by everyone who shares the child or only by those chosen: `todos`, push to the other guardians when something is added, realtime. After `base_schema.sql`, `notification_preferences.sql` and `push_language.sql` |
| 33 | `chat_leave.sql` | Leaving a chat is final, also with two people: the leaver is taken out for good, `conversations.departures` says who left, nobody can write in a chat where they are alone. Replaces `leave_conversation()`, `remove_conversation_participant()` and `add_conversation_participant()`. After `chat_admins.sql` and `chat_block_report.sql` |
| 34 | `change_settings.sql` | Each guardian chooses what the others' changes need: their approval, a push, or only a line in the list behind the bell (`muted`, `custody_days_require_approval`, `custody_schedules_require_approval`). `change_log` says who added, changed or removed what, for 30 days. Replaces `approve_custody_schedule_change_request()`, `notify_on_custody_schedule_change_request()` and `notify_on_todo_created()`. Before rows 35 and 36, which use its functions; after `todos.sql`, `activity_decisions.sql`, `custody_schedule_change_requests.sql`, `recurring_events.sql`, `expenses_extras.sql` and `push_language.sql` |
| 35 | `custody_request_groups.sql` | A change of responsibility for several children and days gets one answer and one push: answering any of its rows answers all of them, also from older app versions. Whoever asked is told who approved or declined. An activity for several children is one push. Replaces `notify_on_custody_override_request()`, `notify_on_custody_change()`, `remind_pending_custody_requests()`, `notify_on_activity_created()` and `notify_on_activity_decision()`, so run it again after re-running `push_language.sql` or `activity_decisions.sql`. After `custody_override_requests.sql`, `custody_request_reminders.sql`, `activity_decisions.sql` and `push_language.sql` |
| 36 | `expense_payments.sql` | A payment only counts when whoever was to get the money confirms it (`answer_payment()`). Payment requests in a chat or from Expenses (`request_payment()`, `messages.payment_id`). One payment can cover several children, with what is for each of them (`child_parts`), and one request can go to several people (`request_id`). An expense can be shared by some of the family (`shared_with`) and only be ticked off, changed or deleted by whoever paid for it. Pushes for all of it; replaces `notify_on_expense()`. After `expenses_extras.sql`, `expenses_payer_user_id.sql`, `children_currency.sql`, `chat_block_report.sql` and `push_language.sql`; run it again after re-running `expenses_extras.sql` or `push_language.sql` |
| 37 | `recurring_expense_intervals.sql` | Recurring expenses at any interval (`interval_unit`, `interval_count`) and split like any other (`shared_with`, `share_weights`), added by `add_due_recurring_expenses()`. After `expenses_extras.sql` and `expense_payments.sql` |
| 38 | `child_accounts.sql` | Children with an account of their own (`user_children.role`, chosen in the invite with `invite_family_child()`): they see the calendar and what they are part of, suggest activities, and cannot change custody, contacts, the child or who has access. Only someone's own new child or an accepted invite gives access. Run last, after re-running `request_reminders.sql`; run it again after re-running `change_settings.sql`, `activity_decisions.sql` or `delete_child.sql` |
| 39 | `packing_list.sql` | What a child brings on every handover (`children.packing_list`) or on one day only (`packing_once`), shown in the calendar. The reminder the evening before is planned on each phone |
| 40 | `chat_pins_deleted.sql` | A deleted chat message leaves a trace for everyone (`messages.deleted_at`), anyone in a chat can pin a message (`set_message_pinned()`), and nobody can change what someone else wrote. Run it again after re-running `chat_attachments.sql` |
| 41 | `push_token_owner.sql` | A phone gets pushes only for whoever signed in on it last: saving its token removes it from every other account. After `push_notifications.sql` |
| 42 | `care_requests.sql` | "Who can have the child these days?" asked in a chat (`request_care()`, `messages.care_request_id`): the first to say yes has the child, and it is saved in the calendar (`answer_care_request()`). Someone who does not share the child needs the other guardians' approval. After `custody_request_groups.sql`, `chat_pins_deleted.sql`, `push_language.sql` and `child_accounts.sql` |
| 43 | `calendar_links.sql` | DoPlan in Google Calendar, Outlook and Apple's calendar, with a private link for each person (`set_calendar_link()`). Run it again for the name of a parent who joined after the schedule was filled in. Then deploy the function that answers it: `supabase functions deploy calendar-feed --no-verify-jwt`. After a change to `lib/calendar/calendarFeed.ts` or what it imports, run `npm run build:calendar-feed` and deploy again |
| 44 | `cancelled_events.sql` | An event that is called off, or takes place after all, is listed under what has changed. After `change_settings.sql` |
| 45 | `expense_outside_people.sql` | A cost that is asked for in a chat counts for the child also when someone there does not share the child (`expenses.outside_amount`). After `expense_payments.sql`; run it again after re-running that one |
| 46 | `invite_codes.sql` | A code that lets the other parent in, also before they have an account (`create_invite_code()`, `use_invite_code()`): typed in, it becomes an ordinary invite to accept. Invites and codes from a guardian who leaves the child are taken back. Replaces `respond_child_guardian_invite()`; run it again after re-running `child_guardian_invites.sql`. After `child_guardian_invites.sql`, `username_uniqueness.sql` and `child_accounts.sql` |
| 47 | `minimum_age.sql` | The youngest that may have an account: 13, and more in countries where the law asks for it (triggers on `auth.users` and `user_profiles`). `account_onboarding` holds who has given both country and birthday, checked together by `complete_onboarding()`; accounts from before the file are exempt. The same list is in `lib/minimumAge.ts` |
| 48 | `family_safety.sql` | One parent cannot take the children or their history from the other: removing a child or deleting an account leaves it with the other guardian (what nobody had answered can still be seen, but not answered, and payments they never confirmed are closed as `unconfirmed` and count as paid), guardians and chats cannot be removed for others, and a friend request no longer shows e-mail and phone number. Replaces `delete_child()`, `delete_my_account()` and `can_view_profile()`; run it again after re-running the files it names at the top |
| 49 | `chat_polls_lists.sql` | Polls in a chat (`create_poll()`, `vote_poll()`, `messages.poll_id`) and to-dos shared with friends and family or with everyone in a chat, with days, notes and things to tick off (`create_shared_list()`, `send_list_in_chat()`, `get_shared_lists()`, `messages.list_id`). After `chat_block_report.sql`, `chat_pins_deleted.sql`, `push_language.sql` and `change_settings.sql` |
| 50 | `exact_people_search.sql` | People are only found by their whole @username (`find_profile_by_username()`) or e-mail, and `profile_directory` only holds people you already know or have sent a friend request to. After `family_safety.sql`; run it again after re-running `profile_privacy.sql`. Run it once the app that uses it is out: an older one can then no longer find new people by username |
| 51 | `family_chat.sql` | Those who share a child can start a chat, and be added to one, without a request first (`can_start_chat_with()`). Until it is run, the app offers to send a request instead. Replaces `create_conversation()` and `add_conversation_participant()`; run it again after re-running `chat_block_report.sql` or `chat_leave.sql`. After those and `child_accounts.sql` |
| 52 | `todos_without_due_date.sql` | The push about a new to-do leaves out the date of one that has no due date. Replaces `notify_on_todo_created()`; run it again after re-running `todos.sql` or `change_settings.sql`. After `change_settings.sql` |
| 53 | `without_schedule.sql` | A parent who does not use the custody schedule can say so (`user_children.without_schedule`, `set_without_schedule()`), and the other one sees it instead of waiting for an answer. Until it is run, the app asks all the same but the other parent is not told. After `child_accounts.sql` |
| 54 | `lapse_when_leaving.sql` | What a parent had asked about custody and nobody had answered is closed when they leave the child, so that it can no longer be approved. After `family_safety.sql` |
| 55 | `guardian_limit.sql` | A child has two guardians at most, and four when one of them has Pro, so that one purchase is not passed on to any number of people. Children with an account of their own do not count, and nobody is removed from children that have more. When the last place is taken, other invites and codes for the child stop working. Run it once Pro can be bought in the app: until then the app treats everyone as having Pro, but this file does not. After `family_subscriptions.sql`, `child_accounts.sql` and `invite_codes.sql` |
| 56 | `push_answers.sql` | A request about a day says in the notice who the child will be with and when, and can be approved or declined with the buttons that show when the notice is held down. Replaces `send_translated_push()` and `notify_on_custody_override_request()`, so run it again after re-running `push_language.sql` or `custody_request_groups.sql`. After those, `change_settings.sql` and `child_accounts.sql` |
| 57 | `calm_notifications.sql` | Calm notices: what others add, change and ask arrives as one notice at a chosen time of day (`notification_preferences.calm_at`, `calm_pushes`, a pg_cron job every five minutes), except messages in the chat, invitations and what cannot wait until the next one (today, and tomorrow when the notice of today has gone). Until it is run, the app says the choice works after the next update. Replaces `send_translated_push()`, so run it again after re-running `push_language.sql` or `push_answers.sql`. After those |
| 58 | `handover_notes.sql` | What the next parent needs to know when a child changes hands (`handover_notes`, `send_handover()`, `see_handover()`). Until it is run, Home shows nothing about it. After `push_language.sql` and `child_accounts.sql` |
| 59 | `own_repeating.sql` | Something of your own can repeat (`recurring_activities` without a child), and only you see it. Until it is run, only what is for a child can repeat, as before. After `recurring_activities_schema.sql`, `recurring_events.sql` and `child_accounts.sql`. Run `calendar_links.sql` again and deploy `calendar-feed` to have it in the calendar link too |
| 60 | `shared_costs.sql` | Costs that are not about a child, such as rent and food, for yourself or shared with family and friends (`expenses` and `recurring_expenses` without a child). Only those who pay or share one see it. Until it is run, a cost needs a child, as before. After `expense_payments.sql`, `recurring_expense_intervals.sql`, `child_accounts.sql` and `family_safety.sql`; run it again after re-running `expense_payments.sql` |
| 61 | `event_guests.sql` | Guests to an event, such as a birthday party, answer on a web page without having DoPlan (`event_invites`, `event_answers`, a pg_cron job that deletes the answers after 30 days). **Publish [`docs/guest-page.html`](docs/guest-page.md) first**: the app shows **Invite guests** as soon as this has been run. After `activity_approvals.sql`, `push_language.sql` and `child_accounts.sql` |

**Applied to production:** rows 1–17 were executed against the live project on
2026-11-21 (RLS verified, data counts unchanged before/after). Any future change
to them needs the same one-time run; every file is idempotent. Row 18 (billing)
was pending when this list was last verified.

On 2026-12-19, row 27 was confirmed live (function bodies identical to the file)
and row 28 was applied with the Supabase CLI. Rows 29–30 were applied with the
Supabase CLI on 2026-12-21.

On 2026-12-06, a read-only check of the linked production project confirmed the
group-message policy, attachment constraint and private bucket, calendar
Realtime publication, and custody approval schema. The Supabase CLI applied the
chat-photo schema and child-color backfill to that project the same day. A
follow-up query confirmed the chat-photo column and its validated constraint,
with zero children missing a stored color.

Older feature files (`guardian_view_and_policies.sql`, `custody_*`, `expenses_*`,
`friendships_schema.sql`, `chat_schema.sql`, `recurring_activities_schema.sql`,
`contacts_schema.sql`, `delete_child.sql`, `delete_my_account.sql`,
`user_profiles_*`, `children_*`, `profile_avatar_storage.sql`) are still needed
on a fresh project — apply them alongside the list above where they are
referenced.

Storage buckets used by the app:

- `avatars` — public; files under `<user-id>/…`
- `receipts` — private; `<child-id>/…`, guardian-only
- `chat-attachments` — private; `<conversation-id>/…`, participant-only

Other dashboard steps:

- **Auth → URL Configuration**: allow `doplan://auth/callback` and the
  production HTTPS callback. See [docs/auth-redirects.md](./docs/auth-redirects.md).
- **Invite page**: the web page behind the invite links lives with the website; the
  one to publish there is in [docs/invite-page.md](./docs/invite-page.md),
  and the page where guests answer in [docs/guest-page.md](./docs/guest-page.md).
- **Auth → Providers**: email/password; Apple enabled for iOS; Google is
  optional, see [docs/google-sign-in.md](./docs/google-sign-in.md).
- **Auth → Users**: create the review account; see
  [docs/app-store-review.md](./docs/app-store-review.md).
- **Storage**: buckets above; upload limits are enforced in the app (8 MB).

## Billing

DoPlan Pro is the optional subscription for Swish, receipts, recurring costs,
calendar import, more adults and more group chats; one purchase covers every guardian a child is shared with. Without a
RevenueCat key billing is disabled (Pro features stay open so the build works)
and the paywall explains that subscriptions are not configured. The full setup
checklist (RevenueCat project, store products, entitlement `pro`, webhook,
sandbox testing and the App Store review account) is in
[docs/billing.md](./docs/billing.md).

## Deep links

- Scheme: `doplan://`
- Routes: `/auth/callback`, `/invite/<invite-id>`, `/event/<event-id>`
- Universal links: set `APP_LINK_HOST` and `EXPO_PUBLIC_APP_LINK_HOST`; the
  association files and allow-list are covered in
  [docs/auth-redirects.md](./docs/auth-redirects.md).

## Releases

1. Bump `version` / `iosBuildNumber` / `androidVersionCode` in `app-version.js`.
2. Push to `main`. `.github/workflows/release-app.yml` runs CI and then
   `eas build --platform ios --auto-submit` from that version bump.
3. iOS submit uses the `ascAppId` in `eas.json`; Android submission is not wired
   up yet (see [docs/android.md](./docs/android.md)).
4. Build-time variables (`APP_LINK_HOST`, Sentry org/project) must exist in EAS
   for the profile you build:
   `eas env:create --name … --environment production`.

## Tests

Pure helpers have unit tests in `tests/` (dates, calendar maths, auth-link
parsing, config guards, billing entitlement parsing). UI verification is manual
on a simulator; the iOS/Android checklists live in `docs/app-store-review.md`
and `docs/android.md`.

## Troubleshooting

- **Port 8081 busy**: `npx expo start --port 8082`, then point the simulator app
  at it (`defaults write <bundle-id> RCT_jsLocation <lan-ip>:8082`).
- **“Missing Supabase configuration”**: `.env.local` is missing or empty; copy
  `.env.example` and restart Metro.
- **“column … does not exist / schema cache”**: the matching SQL file has not
  been applied, or PostgREST needs `notify pgrst, 'reload schema'` (every SQL
  file does this).
- **“Invalid Date / NaN years old”**: run `children_birth_date.sql` (DOP-99).
- **Activities on the wrong day**: run `activities_weekday_migration.sql`
  (DOP-111).
- **Reset e-mail opens nothing**: the redirect URL is not allow-listed; see
  `docs/auth-redirects.md`.
