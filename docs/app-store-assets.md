# Analytics and App Store assets (DOP-121)

## Analytics decision

No vendor SDK ships in v1. `lib/analytics.ts` is a tiny interface:

- development builds log events to the console;
- production batches events and POSTs them to `EXPO_PUBLIC_ANALYTICS_ENDPOINT`
  when that variable is set (otherwise events are dropped);
- screen tracking strips record ids (`/child/:id/...`), and the call sites only
  send event names and booleans/counts.

Events currently tracked:

| Event | When |
|---|---|
| `account_created` | sign-up succeeds |
| `child_created` | first/next child is added |
| `co_parent_invite_sent` | an invite is created |
| `co_parent_invite_answered` | invite accepted/declined (`accepted` boolean) |
| `expense_created` | a new expense is saved |
| `chat_message_sent` | a message (or attachment) is sent |
| `screen_view` | route change, coarse path |

Never send: names, e-mails, message text, event titles, notes, amounts, child
ids. Add new events in the same spirit.

Pick a backend before launch if product analytics matter (PostHog, Amplitude or
a tiny collector). Whatever is chosen, update the privacy policy and the App
Store privacy answers before the first build that enables it.

## App Store assets

Existing screenshots live in `docs/screens/` (Home, child menu, calendar, day
view, add event, expenses, contacts, activities, …). They were captured on an
iPhone 17 Pro simulator, which is the 6.9" class.

Required screenshot sets (App Store Connect):

| Display | Size (portrait) | Notes |
|---|---|---|
| iPhone 6.9" | 1320 × 2868 | current set; keep 5–8 screens |
| iPhone 6.5" | 1242 × 2688 | optional if the 6.9" set is provided |
| iPad 13" | 2064 × 2752 | required while `supportsTablet` is true |

Capture on the simulator:

```bash
xcrun simctl io <udid> screenshot docs/screens/01-home.png
```

Take the tablet set on the iPad Pro 13" simulator after the layout pass
(DOP-115). Show the Today summary, month and week calendar, expenses with the
balance card, chat and the invite flow.

## Store listing checklist

- [ ] Name: **DoPlan**
- [ ] Subtitle: *Shared calendar for co-parents*
- [ ] Category: Lifestyle (secondary: Productivity)
- [ ] Privacy policy URL and Terms URL (`docs/auth-redirects.md` covers hosting)
- [ ] Privacy answers: contact info (e-mail), user content (messages, photos),
      identifiers (account id); no tracking across apps
- [ ] Review account credentials (see `docs/app-store-review.md`)
- [ ] Age rating questionnaire (no user-generated content shown publicly, but
      chat exists — answer the UGC questions)
- [ ] App icon (1024) and the generated notification icon
- [ ] Version/build numbers bumped in `app-version.js`
