import type { UserSearchResult } from "@/lib/types";
import { supabase } from "@/lib/supabase";

/** True when the text looks like an e-mail rather than an @username. */
export const looksLikeEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/**
 * The person with exactly this e-mail or @username, with or without the @.
 * Never anybody else: part of a name would show strangers.
 */
export async function findPerson(
  query: string,
  excludeUserId: string,
): Promise<UserSearchResult | null> {
  const trimmed = query.trim();

  if (looksLikeEmail(trimmed)) {
    const { data, error } = await supabase.rpc("find_profile_for_invite", {
      candidate_email: trimmed,
    });
    if (error) throw error;
    const [found] = data ?? [];
    return found?.user_id ? { ...found, display_name: found.display_name ?? "", username: null } : null;
  }

  const username = trimmed.replace(/^@/, "").trim().toLowerCase();
  if (!username) return null;

  const { data, error } = await supabase.rpc("find_profile_by_username", {
    candidate_username: username,
  });
  if (!error) {
    const [found] = data ?? [];
    return found?.user_id ? { ...found, display_name: found.display_name ?? "" } : null;
  }
  // exact_people_search.sql has not been run yet.
  if (error.code !== "PGRST202") throw error;

  const { data: listed, error: listError } = await supabase
    .from("profile_directory")
    .select("user_id, display_name, username, avatar_url")
    .eq("username", username)
    .neq("user_id", excludeUserId)
    .maybeSingle();
  if (listError) throw listError;
  return listed?.user_id
    ? { ...listed, user_id: listed.user_id, display_name: listed.display_name ?? "" }
    : null;
}
