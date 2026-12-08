import { createClient, processLock } from "@supabase/supabase-js";
import { AppState } from "react-native";
import "react-native-url-polyfill/auto";
import { createStorageAdapter } from "./storageAdapter";
import { env } from "./env";
import { Database } from "@/database.types";

// Create the Supabase client with our safe storage adapter
export const supabase = createClient<Database>(
  env.supabaseUrl,
  env.supabaseAnonKey,
  {
    auth: {
      storage: createStorageAdapter(),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      lock: processLock,
    },
  },
);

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
