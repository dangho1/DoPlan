import { supabase } from "@/lib/supabase";

/**
 * What waits for the notice of the day has now been seen in the app, and is not
 * worth a notice any more. Quietly: at worst the notice counts something too many.
 */
export async function forgetCalmNotices(userId: string) {
  const { error } = await supabase.from("calm_pushes").delete().eq("user_id", userId);
  // Before calm_notifications.sql has been run there is no such table.
  if (error && __DEV__) console.log("[push] calm notices:", error.message);
}
