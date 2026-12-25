/**
 * Runtime configuration read from `EXPO_PUBLIC_*` environment variables.
 *
 * Expo inlines `process.env.EXPO_PUBLIC_*` at build time, so these values must
 * be referenced with a literal key (no dynamic access) and must be present when
 * Metro bundles or EAS builds the app.
 *
 * Local development: copy `.env.example` to `.env.local` and fill it in.
 * EAS builds: set the same variables with `eas env:create` (or in the Expo
 * dashboard) for every build profile.
 * CI: the variables are provided from repository secrets.
 */

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const missing = [
  supabaseUrl ? null : "EXPO_PUBLIC_SUPABASE_URL",
  supabaseAnonKey ? null : "EXPO_PUBLIC_SUPABASE_ANON_KEY",
].filter((name): name is string => name !== null);

if (missing.length > 0) {
  throw new Error(
    `Missing Supabase configuration: ${missing.join(", ")}.\n\n` +
      "Local development: copy .env.example to .env.local and fill in the values.\n" +
      "EAS builds: set the variables with `eas env:create` for each build profile.\n" +
      "CI: add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY as repository secrets.",
  );
}

// Billing is optional until the store products exist. Without a key the app
// runs on the free plan and the paywall explains that subscriptions are not
// available yet, instead of failing at startup like Supabase does.
const revenueCatIosKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim() || "";
const revenueCatAndroidKey =
  process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim() || "";

export const env = {
  supabaseUrl: supabaseUrl as string,
  supabaseAnonKey: supabaseAnonKey as string,
  revenueCatIosKey,
  revenueCatAndroidKey,
  /** Off until Google is set up in Supabase; see docs/google-sign-in.md. */
  googleSignIn: process.env.EXPO_PUBLIC_GOOGLE_SIGN_IN === "true",
  /** Development-only escape hatch so Pro screens can be exercised locally. */
  billingDevUnlock: process.env.EXPO_PUBLIC_BILLING_DEV_UNLOCK === "true",
};
