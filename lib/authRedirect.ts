import * as Linking from "expo-linking";

/**
 * Where Supabase should send users after they tap a password-reset (or other
 * auth) e-mail link.
 *
 * Production uses the HTTPS universal link configured in
 * `EXPO_PUBLIC_AUTH_REDIRECT_URL` (for example
 * `https://doplan.example/auth/callback`). Without it — local development and
 * preview builds — we fall back to the `doplan://` scheme handled by
 * expo-router.
 *
 * Both URLs must be allow-listed in Supabase under Authentication → URL
 * Configuration; see `docs/auth-redirects.md`.
 */
export const AUTH_CALLBACK_PATH = "auth/callback";

export function getAuthRedirectUrl(): string {
  const configured = process.env.EXPO_PUBLIC_AUTH_REDIRECT_URL?.trim();
  if (configured) return configured;
  return Linking.createURL(AUTH_CALLBACK_PATH);
}
