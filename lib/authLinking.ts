/**
 * Pure parsing for Supabase auth deep links.
 *
 * Supabase returns three shapes depending on the flow:
 *  - PKCE `code`            (signup confirmation, magic links, invites)
 *  - `token_hash`           (client verifies the token directly)
 *  - `access_token`/`refresh_token` (password recovery, implicit flow)
 *
 * This module stays free of Supabase/native imports so it can be unit-tested
 * in Node. Applying the tokens lives in `lib/authLinkHandler.ts`.
 */

export interface ParsedAuthLink {
  accessToken: string | null;
  refreshToken: string | null;
  code: string | null;
  tokenHash: string | null;
  type: string | null;
}

const readParams = (source: string): URLSearchParams => new URLSearchParams(source);

export const parseAuthLink = (url: string): ParsedAuthLink => {
  const result: ParsedAuthLink = {
    accessToken: null,
    refreshToken: null,
    code: null,
    tokenHash: null,
    type: null,
  };

  // Query string (e.g. `?code=...`, `?token_hash=...&type=signup`).
  const queryIndex = url.indexOf("?");
  if (queryIndex !== -1) {
    const query = url.slice(queryIndex + 1).split("#")[0];
    const params = readParams(query);
    result.accessToken = params.get("access_token") ?? result.accessToken;
    result.refreshToken = params.get("refresh_token") ?? result.refreshToken;
    result.code = params.get("code") ?? result.code;
    result.tokenHash = params.get("token_hash") ?? result.tokenHash;
    result.type = params.get("type") ?? result.type;
  }

  // Hash fragment (e.g. `#access_token=...&type=recovery`).
  const hashIndex = url.indexOf("#");
  if (hashIndex !== -1) {
    const hash = url.slice(hashIndex + 1);
    const params = readParams(hash);
    result.accessToken = params.get("access_token") ?? result.accessToken;
    result.refreshToken = params.get("refresh_token") ?? result.refreshToken;
    result.code = params.get("code") ?? result.code;
    result.tokenHash = params.get("token_hash") ?? result.tokenHash;
    result.type = params.get("type") ?? result.type;
  }

  result.type = result.type?.toLowerCase() ?? null;
  return result;
};

/** The person said no on the provider's own page and was sent back. */
export const isLinkCancelled = (url: string) => /[?#&]error=access_denied(?:&|$)/.test(url);

export const isRecoveryType = (type: string | null) =>
  type === "recovery" || type === "password_recovery";

export const isRecoveryUrl = (url: string) => {
  const normalized = url.toLowerCase();
  return (
    normalized.includes("type=recovery") ||
    normalized.includes("password_recovery")
  );
};
