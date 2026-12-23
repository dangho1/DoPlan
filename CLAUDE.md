# DoPlan

A shared family planner for co-parents: calendar, custody schedules, activities,
contacts, shared expenses and chat. Expo Router (SDK 54), React Native 0.81,
TypeScript (strict), Supabase, React Query. Shipped to the App Store as DoPlan;
the package name `divorceapp` is historical.

The README is the reference for setup, environment variables, the SQL file
order and releases. This file covers what an agent needs to work safely here.

## First-time setup on a new Mac

Ask before installing anything system-wide. In order:

1. Xcode 26+ from the App Store, opened once so it installs its components and
   an iOS simulator runtime (Xcode → Settings → Components if none is listed).
   `xcode-select -p` should point inside Xcode.app.
2. Homebrew, then `brew install node@22 cocoapods gh` (Node 22 is what CI uses).
3. `gh auth login`, and set `git config user.name` / `user.email`.
4. Clone, then `npm ci` (`.npmrc` sets `legacy-peer-deps`; keep it).
5. `cp .env.example .env.local` and fill in `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
   The maintainer sends it; never invent one or ask for a service-role key.
   For local work on Pro screens, set `EXPO_PUBLIC_BILLING_DEV_UNLOCK=true`.
6. `npx expo run:ios`. The first run generates `ios/` (gitignored, never commit
   it), installs pods and builds the dev client; later runs only need
   `npm start` while the app is installed on the simulator.

No Apple Developer account is needed for the simulator.

## Commands

| Command | Use |
|---|---|
| `npm run type-check` | Must pass (it is clean; keep it that way) |
| `npm run lint` | Must pass |
| `npm test` | Unit tests in `tests/` (`node:test` + `tsx`) |
| `npm run smoke` | Bundles the iOS app; catches broken imports and config |
| `npm start` / `npx expo run:ios` | Metro only / native build + Metro |

CI runs all four checks on every pull request. Run them before pushing.

## Rules

- **Never push to `main`.** Work on a branch and open a pull request for the
  maintainer to review and merge.
- **New TestFlight builds come from `app-version.js`.** When a change to it
  lands on `main`, CI builds the app and submits it to TestFlight. Edit it only
  when the user asks for a new TestFlight build, and then only raise
  `iosBuildNumber` by one from the value on the latest `origin/main` (fetch
  first; App Store Connect rejects a number it has already seen). Leave
  `version` and `androidVersionCode` alone unless asked. Include the bump in
  the pull request and mention it in the description. Never edit
  `.github/workflows/release-app.yml`.
- **The app talks to the production database.** There is one Supabase project
  (`ifhmpedzbaoehjrevvlr`); accounts and data made on the simulator are real
  rows. Use clearly named test accounts, don't spam invites or pushes to other
  people, and never bulk-delete or bulk-edit data.
- **Database changes are applied by hand by the maintainer.** Schema lives in
  `supabase/*.sql` (no migration tool). New or changed SQL files must be
  idempotent (`if not exists`, `create or replace`, `drop policy if exists`),
  enable RLS with policies scoped through `user_children`, and end with
  `notify pgrst, 'reload schema';`. Add the file to the ordered table in the
  README and say in the PR, near the top, which files must be run. Update
  `database.types.ts` by hand to match (`npm run codegen` needs access you
  don't have). Do not run SQL against the project yourself.
- **Secrets:** only public values go in `EXPO_PUBLIC_*` variables; everything
  with that prefix ships inside the app. Never commit `.env.local`, keys,
  certificates or build output (`build/`, `*.ipa`).

## Code conventions

- **Every visible string is translated.** Text lives in `lib/i18n.ts` with an
  English and a Swedish entry; the Swedish dictionary is typed on the English
  keys, so a missing translation fails type-check. In components use
  `const { t } = useLanguage()` and `t("area.key", { name })`; outside React use
  `translate()`. Dates and numbers use `getLocale()`. `locales/*.json` holds only
  iOS permission strings.
- **Data access** goes through React Query hooks in `hooks/queries/` that call
  `supabase` from `@/lib/supabase`: throw on `error`, key queries by entity and
  id, invalidate related keys after mutations. Don't fetch in components
  directly.
- **UI** is built from `components/ui` (`Screen`, `ScreenHeader`, `AppText`,
  `Button`, `Sheet`, `Field`, `DateField`, `TimeField`, `showToast`, ...) and the
  theme in `constants/theme.ts`. Reuse them before adding new primitives.
- **Pure logic** (dates, calendar maths, custody, search) goes in `lib/` with a
  unit test in `tests/`. Keep Supabase calls out of those files (see the
  `*Api.ts` split in `lib/calendar/`).
- Routes are in `app/` (Expo Router). The sign-in screens in `app/(auth)` are
  not routed; `components/Auth.tsx` switches between them.
- Config comes from `lib/env.ts`; read `process.env.EXPO_PUBLIC_*` only there.

## Tickets, branches and pull requests

- Tickets are in Linear as `DOP-<number>` and are often written in Swedish.
  Read the ticket fully; if the reported problem doesn't reproduce or is
  already fixed, say so in the PR instead of inventing a change.
- Branch: `dop/<number>-<short-slug>` (e.g. `dop/185-month-picker`).
- Commit and PR titles: short and imperative, prefixed with the ticket, e.g.
  `DOP-185: tap the calendar title to jump to any month`.
- PR description: what changed and why, how it was tested (simulator steps,
  screenshots for UI changes), and any SQL the maintainer must run.
- Keep PRs focused on one ticket or a small related group.

## Testing a change

Run the four checks, then try the change on the iOS simulator, in both Swedish
and English if it touches text, and in light and dark mode if it touches UI.
Features that involve two parents (invites, approvals, chat) need two test
accounts. `docs/app-store-review.md` has the manual QA checklist.
