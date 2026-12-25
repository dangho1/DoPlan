# Android scope and test checklist (DOP-103)

## Decision

**Android ships in v1 with email/password and Apple sign-in hidden.** Google
sign-in is built but stays off until it is set up; see
[google-sign-in.md](./google-sign-in.md). The reasons it was left out at first:

Why:

- The app already supports e-mail/password everywhere. The only platform-specific
  sign-in is Apple, which is iOS-only by design and hidden on Android (the
  welcome screen checks `Platform.OS`).
- Google sign-in means an OAuth client, a consent screen and a second identity
  path to test and support. It adds review surface but no capability the app
  needs: nothing requires a Google account.
- The team’s early users are on iPhone. Android is a compatibility target, not a
  launch-channel requirement.

Revisit if Android installs grow or if users ask for one-tap sign-in. Adding it
later is additive: `expo-auth-session` + a Google provider, no data migration.

## What is already Android-ready

- Bundle id `com.doplan.doplan`, `edgeToEdgeEnabled`, adaptive icon, splash.
- Notification channel `default` plus a white-on-transparent notification icon
  and the spruce accent colour (`app.config.ts`, `assets/images/notification-icon.png`).
- `doplan://` deep links and the auth callback; universal links are generated
  when `APP_LINK_HOST` is set (`docs/auth-redirects.md`).
- Bottom sheets are React Native `Modal`s with `onRequestClose`, so the hardware
  back button dismisses them.
- Keyboard handling uses `react-native-keyboard-controller` and avoids iOS-only
  `InputAccessoryView` in the migrated screens.

## Not verified locally

The Android SDK command-line tools on this machine are too old for the device
tooling, so the app could not be built or launched on the emulator here. Nothing
in this ticket depends on a code change beyond the assets above.

## Checklist before calling Android supported

1. Update Android SDK command-line tools (Android Studio → SDK Manager → SDK
   Tools → Android SDK Command-line Tools), then create/boot an emulator.
2. `npx expo prebuild -p android --clean`
3. `npx expo run:android`
4. Walk through, on a clean install:
   - welcome → e-mail sign-up → confirmation → sign-in
   - add a child, add an event, add an expense
   - invite a co-parent (see it on the other account) and accept
   - chat: send a message, check the keyboard does not cover the composer
   - receive a push with the app backgrounded (notification icon + colour)
   - notification settings: toggle push and reminders, open system settings
   - hardware back closes sheets, then leaves a child screen
   - dark mode, and a large system font
5. `eas build -p android --profile production` and install that build once
   (Play signing differs from debug keys, which matters for universal links).

Record the result in the release notes; if anything fails, fix it before
flipping the Play Store listing on.
