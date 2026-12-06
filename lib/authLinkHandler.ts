import { parseAuthLink } from "./authLinking";
import { supabase } from "./supabase";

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

  if (parsed.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(parsed.code);
    return { type: parsed.type, error };
  }

  if (parsed.tokenHash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: parsed.tokenHash,
      type: parsed.type ?? "email",
    });
    return { type: parsed.type, error };
  }

  if (parsed.accessToken && parsed.refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: parsed.accessToken,
      refresh_token: parsed.refreshToken,
    });
    return { type: parsed.type, error };
  }

  return { type: parsed.type, error: null };
}
