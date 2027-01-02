import { retryPushRegistration, unregisterBeforeSignOut } from "./pushNotifications";
import { removeNow } from "./removals";
import { supabase } from "./supabase";

/** Signs out, after telling the database to stop sending pushes to this phone. */
export async function signOut(): Promise<{ error: unknown }> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  await removeNow();
  if (userId) await unregisterBeforeSignOut(userId);
  // Only here: without a scope, every other phone is signed out as well.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  // Still signed in, so the pushes go on.
  if (error && userId) void retryPushRegistration(userId);
  return { error };
}

export async function deleteCurrentUserAccount(): Promise<{ error: unknown }> {
  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { error: userError || new Error("No authenticated user found.") };
    }

    const { error: rpcError } = await supabase.rpc("delete_my_account");

    if (rpcError) {
      return { error: rpcError };
    }

    await supabase.auth.signOut();
    return { error: null };
  } catch (error) {
    return { error };
  }
}
