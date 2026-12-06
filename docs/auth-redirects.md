# Auth redirects and universal links

Password-reset e-mails end up dead if Supabase is not allowed to redirect back
into the app. This page lists the one-time configuration; the code side is
already in place.

## What the app sends

`lib/authRedirect.ts` decides the `redirectTo` value:

| Situation | Value |
|---|---|
| `EXPO_PUBLIC_AUTH_REDIRECT_URL` is set (production) | that exact URL, e.g. `https://www.doplan.se/auth/callback` |
| Not set (local/dev builds) | `doplan://auth/callback` from `Linking.createURL` |

Signup confirmation and both reset flows use it, including the signed-out
“Reset your password” screen and Settings → “Send reset email”.

The browser fallback in `doplan-web` passes the query string and fragment back
to the app. `app/_layout.tsx` applies the session on cold starts and live URL
events. When the auth callback opens after a successful sign-in, it routes to
the app tabs.

## 1. Supabase → Authentication → URL Configuration

Add **all** of these to *Redirect URLs*:

```
doplan://auth/callback
https://www.doplan.se/auth/callback
```

Set *Site URL* to `https://<production-host>` (or the marketing site). Keep
`doplan://auth/callback` allow-listed even after production ships: development
builds and App Store review still use the scheme.

> Until the production domain is decided, the HTTPS entry is a placeholder. The
> `doplan://` entry alone is enough for local development and internal builds.

## 2. Choose the production domain

Set these when building:

```
APP_LINK_HOST=www.doplan.se
EXPO_PUBLIC_AUTH_REDIRECT_URL=https://www.doplan.se/auth/callback
```

`APP_LINK_HOST` makes `app.config.ts` add:

- iOS `associatedDomains: ["applinks:www.doplan.se"]`
- an Android `https` intent filter with `autoVerify` for the same host

Changing it requires a new native build (entitlements are compiled in):

```bash
npx expo prebuild --clean
eas build --platform ios --profile production
```

For EAS, add `APP_LINK_HOST` as a *build-time* environment variable and
`EXPO_PUBLIC_AUTH_REDIRECT_URL` as a regular one for each profile:

```bash
eas env:create --name APP_LINK_HOST --value www.doplan.se --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_AUTH_REDIRECT_URL --value https://www.doplan.se/auth/callback --environment production --visibility plaintext
```

## 3. Host the association files

**Status:** AASA is live on `www.doplan.se` (Team `28C6SZUWR7`). The Android
`assetlinks.json` is still pending the first EAS Android build, which is what
produces the signing certificate fingerprint.

Universal links only open the app when the domain proves ownership. Serve static
files (they must be `200`, `application/json`, no redirects):

`https://www.doplan.se/.well-known/apple-app-site-association`

```json
{
  "applinks": {
    "details": [
      {
        "appID": "28C6SZUWR7.com.doplan.doplan",
        "paths": ["/auth/*"]
      }
    ]
  }
}
```

`https://www.doplan.se/.well-known/assetlinks.json`

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.doplan.doplan",
      "sha256_cert_fingerprints": ["<PLAY_APP_SIGNING_SHA256>"]
    }
  }
]
```

Get the team id from the Apple Developer account and the fingerprint from
`eas credentials` (Android → production keystore) or the Play Console.

## 4. Verify

1. Build with the variables above and install the production/review build.
2. Request a reset from the app.
3. The e-mail link should open the app directly (not the browser), show
   “Finishing sign in…”, and land on the new-password screen.
4. If it opens the browser instead, the association file or the allow-list entry
   is wrong — check `https://www.doplan.se/.well-known/apple-app-site-association` in a
   private window and Apple’s association CDN (`https://app-site-association.cdn-apple.com/a/v1/<host>`).

## Remaining manual step

The Supabase URL allow-list, the association files and the domain decision live
outside the repo; until they are done, password reset works only through the
`doplan://` scheme on development builds.
