import { supabase } from "@/lib/supabase";

/**
 * What waits for the notice of the day and has now been read here is not worth
 * a notice any more. Quietly: at worst the notice counts something too many.
 */
export async function forgetCalmNotices(read: "updates" | "messages" | { conversationId: string }) {
  const waiting = supabase.from("calm_pushes").delete();
  const { error } = await (typeof read === "object"
    ? waiting.eq("conversation_id", read.conversationId)
    : waiting.eq("is_message", read === "messages"));
  // Before calm_notifications.sql has been run there is no such table.
  if (error && __DEV__) console.log("[push] calm notices:", error.message);
}
