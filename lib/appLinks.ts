import * as Linking from "expo-linking";

/**
 * Links that leave the app and come back (DOP-118).
 *
 * When the production host is configured (`EXPO_PUBLIC_APP_LINK_HOST`), share
 * links use the HTTPS universal link; otherwise they fall back to the `doplan://`
 * scheme, which opens the app in development and internal builds.
 */
const host = process.env.EXPO_PUBLIC_APP_LINK_HOST?.trim();

export const TERMS_URL =
  process.env.EXPO_PUBLIC_TERMS_URL?.trim() || "https://www.doplan.se/terms";
export const PRIVACY_URL =
  process.env.EXPO_PUBLIC_PRIVACY_URL?.trim() || "https://www.doplan.se/privacy";
export const SUPPORT_EMAIL = "hello@doplan.se";

export function appLink(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (host) return `https://${host}${normalized}`;
  return Linking.createURL(normalized.replace(/^\//, ""));
}

/** Where somebody without the app gets it. The website has no download. */
export const APP_STORE_URL = "https://apps.apple.com/app/id6755515880";

export const inviteLink = (inviteId: string) => appLink(`/invite/${inviteId}`);
/**
 * A web page also where the app is not installed, as it leads to the App Store,
 * so never the `doplan://` scheme.
 */
export const codeLink = (code: string) => `https://${host || "www.doplan.se"}/invite/${code}`;
/** A web page for guests, also for those who have the app (docs/guest-page.md). */
export const guestLink = (token: string) => `https://${host || "www.doplan.se"}/guest/${token}`;
export const eventLink = (eventId: string) => appLink(`/event/${eventId}`);
