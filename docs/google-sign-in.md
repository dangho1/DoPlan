# Google sign-in

The button is built but hidden. It shows when `EXPO_PUBLIC_GOOGLE_SIGN_IN` is
`true`. Do these steps first, in this order. The client secret only goes in
Supabase, never in the app or the repository.

1. **Google Cloud → Google Auth Platform**: fill in the consent screen (app name
   DoPlan, support e-mail, `doplan.se`, links to terms and privacy) and publish
   it. While it is in testing, only listed test users can sign in.
2. **Clients → Create client → Web application**. Authorised redirect URI:
   `https://ifhmpedzbaoehjrevvlr.supabase.co/auth/v1/callback`
3. **Supabase → Authentication → Providers → Google**: paste the client ID and
   the client secret and save. The provider is already enabled but has no secret.
4. **Supabase → Authentication → URL Configuration**: check that
   `doplan://auth/callback` is among the redirect URLs.
5. **Turn the button on** for the next build:

   ```bash
   eas env:create --name EXPO_PUBLIC_GOOGLE_SIGN_IN --value true --environment production --visibility plaintext
   ```

To try it locally, set the variable in `.env.local` and restart Metro.

Check afterwards: a new account gets a row in `user_profiles` (the database
creates it, from whatever name Google sends), is asked for its country, and can
sign in again. Closing the Google window should do nothing.
