import { parseAuthLink } from "./authLinking";
import { supabase } from "./supabase";

// Both the root layout and the Auth component listen for deep links and can
// observe the same URL. A PKCE code is single-use, so dedupe before exchanging
// it to avoid one listener invalidating the code for the other.
let lastHandledUrl: string | null = null;

export interface AuthLinkResult {
  type: string | null;
  error: unknown;
}

/**
 * Apply the tokens/code from a Supabase auth deep link to the current session.
 * Returns the link type (e.g. "signup", "recovery") so callers can decide
 * whether to show the password-recovery screen.
 */
export async function handleAuthLink(url: string): Promise<AuthLinkResult> {
  const parsed = parseAuthLink(url);

  if (url !== lastHandledUrl) {
    lastHandledUrl = url;

    // 1. PKCE code — the default for signup confirmation, magic links and
    //    invites. Exchanging it signs the user in (and confirms the account).
    if (parsed.code) {
      const { error } = await supabase.auth.exchangeCodeForSession(parsed.code);
      return { type: parsed.type, error };
    }

    // 2. token_hash — the client verifies the token directly.
    if (parsed.tokenHash) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: parsed.tokenHash,
        type: parsed.type ?? "email",
      });
      return { type: parsed.type, error };
    }

    // 3. Implicit access_token/refresh_token — password recovery.
    if (parsed.accessToken && parsed.refreshToken) {
      const { error } = await supabase.auth.setSession({
        access_token: parsed.accessToken,
        refresh_token: parsed.refreshToken,
      });
      return { type: parsed.type, error };
    }
  }

  return { type: parsed.type, error: null };
}
