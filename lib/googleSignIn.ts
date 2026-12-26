import * as WebBrowser from "expo-web-browser";
import { handleAuthLink } from "./authLinkHandler";
import { isLinkCancelled, parseAuthLink } from "./authLinking";
import { supabase } from "./supabase";

// The sign-in window closes by itself on the app's own scheme, not on an https
// address. Allow-listed in Supabase; see docs/auth-redirects.md.
const REDIRECT_URL = "doplan://auth/callback";

/** Signs in with Google in a browser window. Does nothing when the person closes it. */
export async function signInWithGoogle(): Promise<void> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: REDIRECT_URL,
      skipBrowserRedirect: true,
      // Lets someone with several Google accounts choose.
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, REDIRECT_URL);
  if (result.type !== "success" || isLinkCancelled(result.url)) return;

  const { accessToken, refreshToken, code } = parseAuthLink(result.url);
  if (!code && !(accessToken && refreshToken)) throw new Error("Google sign-in gave no session");
  const { error: failed } = await handleAuthLink(result.url);
  if (failed) throw failed;
}
