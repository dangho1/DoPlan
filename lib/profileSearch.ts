import type { UserSearchResult } from "@/lib/types";
import { supabase } from "@/lib/supabase";

/**
 * People search without e-mail enumeration (DOP-91).
 *
 * - An exact e-mail address is resolved through `find_profile_for_invite`,
 *   which never matches on partial input. This is what an invite needs.
 * - Anything else is treated as a name and searched in `profile_directory`,
 *   which exposes names and avatars only — never contact details.
 */
export async function searchProfiles(
  query: string,
  excludeUserId: string,
): Promise<UserSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (trimmed.includes("@")) {
    const { data, error } = await supabase.rpc("find_profile_for_invite", {
      candidate_email: trimmed,
    });
    if (error) throw error;

    return (data ?? []).map((profile) => ({
      user_id: profile.user_id,
      display_name: profile.display_name,
      username: null,
      avatar_url: profile.avatar_url,
    }));
  }

  const { data, error } = await supabase
    .from("profile_directory")
    .select("user_id, display_name, username, avatar_url")
    .ilike("display_name", `%${trimmed}%`)
    .neq("user_id", excludeUserId)
    .limit(10);

  if (error) throw error;

  return (data ?? []).map((profile) => ({
    ...profile,
    username: profile.username ?? null,
  }));
}
