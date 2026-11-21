# DoPlan — app audit and design pass

Date: 21 November 2026  
Scope: every screen under `app/`, the shared components/hooks, the Supabase schema files, and a live run on an iPhone 17 Pro simulator (iOS 26.5).

---

## 1. Run health

| Check | Result |
|---|---|
| `npx tsc --noEmit --skipLibCheck` | Passes (0 errors) |
| `npx expo lint` | Passes (no errors; a few old warnings remain) |
| iOS build (`npx expo run:ios`) | Builds and installs |
| App launch | Runs; welcome, sign-up and every signed-in screen were exercised |
| Screenshots | `docs/screens/` (17 screens) |
| Automated tests | None in the repo |
| CI | Only builds/submits on a version bump in `app-version.js`; it does not type-check or test |

**Signed-in check:** done on 21 Nov with a real account. The throwaway
unconfirmed QA user created earlier (`qa.doplan.…@gmail.com`) can be deleted
from Supabase → Authentication → Users.

---

## 2. Screen-by-screen status

| Screen | Status | What is left / what to watch |
|---|---|---|
| Welcome | **Redesigned** | Native Apple sign-in, email, sign-in link. Google/Facebook dead buttons removed. Terms/Privacy are still plain text, not tappable links. |
| Sign up | **Rebuilt** | Inline validation, real date picker, keyboard toolbar, “check your inbox” state. Needs a resend-confirmation action and a clearer post-confirmation path. |
| Sign in | **Rebuilt** | Inline errors, show/hide password, keyboard toolbar. Needs “resend verification email” and better handling for unconfirmed accounts. |
| Reset password | **Rebuilt** | No longer leaks whether an email exists. **Blocked by configuration:** `doplan://auth/callback` must be in Supabase Auth → URL Configuration; a production universal link is still needed. |
| New password | **Rebuilt** | Works once the recovery session is applied. |
| Home (family) | **Rebuilt** | Greeting, child cards with next event, empty state, add-child sheet with date picker. Pull-to-refresh added. Needs a first-run “add your first child” nudge after signup. |
| Child menu | **Rebuilt** | Avatar, age, next-up card, icon tiles. |
| Calendar | **Partially rebuilt** | New header, month grid, FAB, add-event sheet, date/time pickers, readable event pills. Still month + day only: **no week view, no year view, no month swipe**. Edit-event and custody-schedule modals still use the old manual keyboard handling. |
| Combined calendar | **Rebuilt** | Cleaner month grid, calendar filter chips, selected-day events, custody bars. Read-only. |
| Day view | **Kept, restyled** | Swipe between days, day timeline, all-day chips, custody banner. Needs the same visual pass as the month view and better empty slots. |
| Add event | **Rebuilt as a sheet** | Uses the new calendar date picker and wheel time pickers, sticky save button, reminder chips. Recurring events still cannot have an alert. |
| Edit event | **Legacy UI** | Still the old modal with raw text inputs and `InputAccessoryView`. Migrate to the same sheet as add-event. |
| Custody schedule | **Legacy UI** | Functional, but the time editor asks for `HH:MM` text and the modal still has hard-coded light colours. Needs the `TimeField` and a design pass. |
| Custody override | **Legacy UI** | Functional; same keyboard/colour issues. |
| Expenses | **Rebuilt** | Summary card, currency, period/paid filters, balance + “who owes whom”, payer chips, native date picker, paid checkbox, edit/delete. Balance is matched by payer **display name** (fragile — add `payer_user_id`). |
| Contacts | **Rebuilt** | Cards, call/email links, add/edit sheet, empty state. |
| Activities | **Rebuilt** | Day chips, real time pickers, pause/resume, colour, empty state. Fixed the Sunday/Monday off-by-one bug (see §5). |
| Child settings | **Rebuilt** | Details, date picker, colour swatches, parent access, delete child. Adding a parent still grants access immediately with no invite/consent. |
| Profile | **Rebuilt** | Avatar, grouped info, inline edit, calendar colour, keyboard toolbar. Birth date is read-only; `age` can go stale. |
| Settings | **Rebuilt** | Reset email, sign out, typed-confirmation delete sheet. |
| Messages list | **Rebuilt** | Segmented Chats/Requests/Friends, avatars, unread badges, name-or-email search, new-chat sheet (no `Alert.prompt`). |
| Chat | **Rebuilt** | Own header, normal message order, keyboard-avoiding composer, group member management, add/remove participants, leave/delete. No attachments or push notifications. |
| Not found / auth callback | **Rebuilt** | Branded, no dead spinner. |

---

## 3. Launch blockers (P0)

1. **Password-reset redirect configuration.** The app now calls `Linking.createURL("auth/callback")`. Add `doplan://auth/callback` (and the production HTTPS universal link) to Supabase Auth → URL Configuration. Without this, reset emails dead-end.
2. **Base database schema is not in version control.** `children`, `user_children`, `calendar_events`, `user_profiles` and their RLS policies are not in `supabase/*.sql`. The later tables are. Run a security review and commit the base schema + policies. The anon key is shipped in `lib/supabase.ts`, so RLS is the only thing protecting family data.
3. **No error boundary.** A single render error shows a blank/red screen in production. Add a root error boundary with a “try again” path.
4. **No automated checks in CI.** Add a job that runs `tsc`, `expo lint` and at least a smoke/E2E flow before EAS builds.
5. **Co-parent access has no invite or consent.** Entering an email grants access immediately and silently. Add an invitation record + accept/decline flow, and a notification.
6. **No push notifications.** `expo-notifications` is only used for local event alerts. Chat messages, invitations, custody changes and expense updates produce no notification when the app is closed.

---

## 4. Important gaps before calling it complete (P1)

- **Calendar views:** the product is a shared calendar, but there is no week or year view. Decide whether month + day is enough for launch.
- **Legacy modals:** edit event, custody schedule and custody override still use raw `HH:MM` text and the old keyboard accessory. Migrate them to `Sheet` + `DateField`/`TimeField`.
- **Activities day migration:** existing `recurring_activities.days_of_week` rows were written with Sunday = 0 while the calendar reads Monday = 0. New edits are correct; older rows may need a one-off data migration.
- **Expense payer identity:** balances compare `expenses.payer` to a display name. Renaming a parent or typing a variant breaks the balance. Add `payer_user_id` and keep the name as a display fallback.
- **Event alerts** live only in AsyncStorage (`lib/eventNotifications.ts`). Reinstalling loses them, and recurring activities cannot have alerts. Move alert preferences to the database or document the limitation.
- **Notifications settings:** no screen to enable/disable reminders, no permission explainer, no Android channel icon/colour configured.
- **i18n:** the UI is English-only. The team and early users are Swedish; decide whether Swedish is required before launch.
- **Offline/error states:** most queries show empty data on failure. Add explicit error states and retry actions.
- **iPad:** `supportsTablet: true`, but layouts are phone-first. Test on the iPad simulator; the month grid and chat may stretch awkwardly.
- **Dark mode sweep:** new screens use tokens, but legacy calendar modals still hard-code `#fff`/`#e0e0e0`.
- **Profile age:** `user_profiles.age` is stored at signup and never recomputed. Derive it from `birth_date`.
- **Avatar upload validation:** any file type/size is accepted. Add a size cap, image compression and clearer failure text.
- **Account deletion:** verify the RPC also removes stored avatar files, not just rows.
- **Accessibility:** new screens have labels and 44pt targets; legacy custody/calendar controls still need labels and hit slop.
- **No `README`/runbook** describing Supabase setup, required SQL migrations and deep-link configuration.

---

## 4b. Signed-in walkthrough findings

- **Home:** fixed the truncated greeting (now uses first name and a smaller
  display size) and “NaN years old” (invalid stored birthday now reads “Birthday
  not set”).
- **Child menu / settings:** the same invalid birthday showed as “Invalid Date ·
  NaN years old”; fixed with a defensive `lib/dateUtils.ts`.
- **Calendar:** all six weeks now fit without scrolling and the FAB no longer
  hides the final week. The day view opens around the current hour for today
  (07:00 otherwise) and draws a now line.
- **Add event:** sheet and nested date picker work; the save action stays above
  the keyboard. Reminder/time controls need a scroll on smaller screens.
- **Expenses / activities:** add sheets work; with the keyboard up, the lower
  fields need a scroll because the sticky footer takes the bottom space.
- **Chat:** composer stays above the keyboard; fixed the only message sitting at
  the top by bottom-anchoring the list.
- **Profile:** avatar loads; added an initials fallback for broken/empty URLs.
  Birthday now parses as a local date (previously 31 Dec 1999 displayed instead
  of 1 Jan 2000 in a negative UTC offset).
- **Messages:** chats, requests and friends sections all render; the request
  was a sent request and the friends list shows the existing friend.
- **Family calendar:** month grid, child filter, selected day and custody hint
  work.

Still visible/remaining from this run: plain text/spinner loaders, the
expense/activity sheets need more room when the keyboard is open, and the child’s
stored birthday is invalid and should be corrected in the database.

## 5. Bugs found and fixed

- Activities weekday mapping was Sunday=0 in the UI but Monday=0 everywhere else → activities landed on the wrong day. UI now uses Monday=0. Existing rows should be audited.
- Chat marked only one participant's messages as read; group chats kept unread badges. Fixed to mark every non-self message.
- Conversation unread counts only counted one other participant; fixed per conversation.
- Chat used an inverted `FlatList` with ascending data and `scrollToEnd`, which put the oldest message at the bottom. Replaced with a normal list.
- Chat header title was white on a white header and the settings icon was dark on a green header. Replaced with the shared header.
- Contacts/Activities subtitles rendered “undefined's …” because they used the prop instead of the resolved child name.
- Welcome had dead Google/Facebook buttons that showed “coming soon”. Removed.
- Calendar helper files (`DayTimeline.tsx`, `types.ts`, `utils.ts`) lived under `app/` and were being scanned as routes, producing warnings. Moved to `components/calendar/` and `lib/calendar/`.
- Event pills used white text on every colour; light colours (yellow, sky) were unreadable. Text colour now follows luminance.
- Home child cards used an invisible overlay button; the card itself is now the press target.
- Password reset leaked whether an account existed and called a custom `email_exists_for_reset` RPC. Removed; it always reports success.
- Date fields asked for `YYYY-MM-DD` text on signup, child creation/settings and expenses. Replaced with a real calendar sheet with year jump.
- Time fields asked for `HH:MM` on activities and expenses. Replaced with a wheel picker (expenses use a date; activities use time).
- Sign-up/inline validation no longer uses blocking system alerts for field errors.
- Keyboard: forms now use `KeyboardAwareScrollView` + `KeyboardToolbar` or the keyboard-aware `Sheet`, so the save button stays reachable.
- **Home greeting** was clipped (“Good afternoon, dangh…”). It now uses the
  profile first name and a headline size that fits.
- **Invalid birth dates** produced “NaN years old” / “Invalid Date”. A shared
  `lib/dateUtils.ts` validates the stored value and shows “Birthday not set”.
- **Profile birthday** shifted by one day in negative UTC offsets because it was
  parsed as UTC. It now parses as a local date.
- **Chat** started with the only message at the top of the screen; the list is
  now bottom-anchored.
- **Day view** always opened at 00:00; it now opens around the current hour and
  draws a live “now” line.
- **Month grid** needed a scroll to see the sixth week; row height was reduced so
  all six weeks fit above the tab bar.
- **Avatar** could render as an empty circle when the stored image URL failed;
  it now falls back to initials.

---

## 6. Design pass

**Direction:** a quiet family planner. Chrome stays neutral so the child/guardian colours carry the meaning; one deep spruce accent marks interactive things.

**Tokens** (`constants/theme.ts`):
- Light: canvas `#F4F6F3`, surface `#FFFFFF`, sunken `#EAEEE8`, ink `#16201B`, secondary `#5A675F`, line `#DFE5DD`, primary `#2E6B55`, primary-soft `#E1EDE6`, danger `#B5483A`.
- Dark: canvas `#0E1411`, surface `#161E1A`, sunken `#1D2721`, ink `#EEF2EE`, primary `#7FC7A8`.
- 4/8/12/16/20/24/32 spacing, 10/14/20/28 radii, one type scale (`display`→`label`), one soft elevation for floating elements.
- Legacy `Colors` keys were kept and remapped, so old screens inherit the new palette without a risky rewrite.

**New shared UI kit** (`components/ui/`): `AppText`, `Screen`, `ScreenHeader`, `Button`, `Card`, `Field`, `Section`, `EmptyState`, `Avatar`, `Segmented`/`Chip`, `Sheet`, `DateField`, `TimeField`, `Logo`/`LogoMark`.

**Brand:** replaced the “LOGO” placeholder and Expo template icon with a drawn calendar-check mark, and regenerated `icon.png`, `adaptive-icon.png`, `splash-icon.png`, `favicon.png`; splash background now matches the canvas.

**Screens rewritten end-to-end:** welcome, sign-up/sign-in, reset password, new password, home, child menu, contacts, activities, expenses, child settings, profile, settings, messages, chat, calendar header/month/add-event, combined calendar, not-found, auth callback.

---

## 7. Keyboard and UX work

- Every rewritten form uses either `KeyboardAwareScrollView` + `KeyboardToolbar` (with Done) or the bottom `Sheet`, which keeps the primary action above the keyboard.
- `keyboardShouldPersistTaps="handled"` and `keyboardDismissMode="interactive"` where appropriate.
- Chat uses `KeyboardAvoidingView` with a sticky composer and a send icon; no more margin-bottom hack.
- Real date and time pickers replace free-text dates/times; the date picker has month + year navigation.
- Inline field errors instead of one system alert per validation failure.
- Larger touch targets (44pt minimum), labels, `accessibilityRole`/`accessibilityState`, and hit slop on icon buttons.
- Haptics on primary buttons.
- Empty states now explain the next action.
- Consistent destructive-action confirmation.
- Pull-to-refresh on Home, Messages and Family calendar.
- Child colour is used consistently in avatars, cards, chips and event rails.

---

## 8. Recommended next steps

1. Configure Supabase redirect URLs and commit the base schema/RLS; add an error boundary and CI type-check/lint.
2. Add a week view (and decide on year view) + migrate the edit-event/custody modals to the new sheet/time pickers.
3. Add push notifications for messages, invitations and custody changes; add a notification settings screen.
4. Add the co-parent invitation/accept flow and `payer_user_id` on expenses.
5. Run the full flow on a real account (sign-up → confirm → add child → add event → invite parent → chat → expense → delete child) and on iPad and Android.
6. Decide on i18n (Swedish) and terms/privacy links.

---

## 9. How to verify locally

```bash
npm install
npx tsc --noEmit --skipLibCheck
npx expo lint
npx expo run:ios          # or the device you prefer
```

If another project is already using port 8081, run Metro on 8082 and set the simulator app's packager location:

```bash
npx expo start --port 8082
xcrun simctl spawn <UDID> defaults write com.doplan.doplan RCT_jsLocation <LAN-IP>:8082
```

The app will then load from that Metro instance.
