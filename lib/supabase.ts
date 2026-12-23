import {
  createClient,
  isAuthRetryableFetchError,
  processLock,
  type Session,
} from "@supabase/supabase-js";
import { AppState } from "react-native";
import "react-native-url-polyfill/auto";
import { createStorageAdapter } from "./storageAdapter";
import { env } from "./env";
import { isOffline, networkReady } from "./network";
import { Database } from "@/database.types";

const storage = createStorageAdapter();
// The name supabase-js picks by itself, spelled out because we read it too.
const SESSION_KEY = `sb-${new URL(env.supabaseUrl).hostname.split(".")[0]}-auth-token`;

// Create the Supabase client with our safe storage adapter
export const supabase = createClient<Database>(
  env.supabaseUrl,
  env.supabaseAnonKey,
  {
    auth: {
      storage,
      storageKey: SESSION_KEY,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      lock: processLock,
    },
    global: {
      // Say so at once instead of letting every screen wait for a timeout.
      fetch: (input, init) =>
        isOffline()
          ? Promise.reject(new TypeError("Network request failed"))
          : fetch(input, init),
    },
  },
);

/** Who signed in on this phone, even when the hour the sign-in lasts is over. */
async function readStoredSession(): Promise<Session | null> {
  try {
    const session = JSON.parse((await storage.getItem(SESSION_KEY)) ?? "null") as Session | null;
    return session?.refresh_token && session.user ? session : null;
  } catch {
    return null;
  }
}

// supabase-js answers "nobody" when it cannot renew the sign-in without
// internet, which would send people to the login page. They are still signed
// in: the server renews it, or refuses, as soon as it can be reached.
const getSession = supabase.auth.getSession.bind(supabase.auth);
supabase.auth.getSession = async () => {
  await networkReady;
  if (!isOffline()) {
    const result = await getSession();
    if (!result.error || !isAuthRetryableFetchError(result.error)) return result;
  }
  const session = await readStoredSession();
  return session ? { data: { session }, error: null } : { data: { session: null }, error: null };
};

const getUser = supabase.auth.getUser.bind(supabase.auth);
supabase.auth.getUser = async (jwt) => {
  await networkReady;
  const result = isOffline() ? null : await getUser(jwt);
  if (result && (!result.error || !isAuthRetryableFetchError(result.error))) return result;
  const session = await readStoredSession();
  return session ? { data: { user: session.user }, error: null } : (result ?? getUser(jwt));
};

/**
 * Call a Postgres function that is not in the generated `database.types.ts`
 * yet (the codegen lags migrations). Same behavior as `supabase.rpc`, with
 * loose typing instead of a fake name cast.
 */
export async function rpcUntyped<T = unknown>(
  name: string,
  args: Record<string, unknown>,
): Promise<{ data: T | null; error: { message?: string; code?: string } | null }> {
  return (
    supabase.rpc as unknown as (
      fn: string,
      params: Record<string, unknown>,
    ) => Promise<{ data: T | null; error: { message?: string; code?: string } | null }>
  )(name, args);
}

// Tells Supabase Auth to continuously refresh the session automatically
// if the app is in the foreground. When this is added, you will continue
// to receive `onAuthStateChange` events with the `TOKEN_REFRESHED` or
// `SIGNED_OUT` event if the user's session is terminated. This should
// only be registered once.
AppState.addEventListener("change", (state) => {
  if (state === "active") {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});

// Expose supabase to global scope for debugging (development only)
if (__DEV__) {
  (global as any).supabase = supabase;
  console.log("🔧 Supabase client available globally for debugging");
}
