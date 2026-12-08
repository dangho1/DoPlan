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
/** True when the text looks like an e-mail rather than an @username. */
export const looksLikeEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/**
 * Resolve an invite/add input to candidate people.
 *
 * - E-mail → `find_profile_for_invite` (exact match, DOP-91).
 * - `@handle` → exact username lookup.
 * - Anything else → name or username substring match.
 */
export async function searchProfiles(
  query: string,
  excludeUserId: string,
): Promise<UserSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (looksLikeEmail(trimmed)) {
    const { data, error } = await supabase.rpc("find_profile_for_invite", {
      candidate_email: trimmed,
    });
    if (error) throw error;

    return (data ?? [])
      .filter((profile) => !!profile.user_id)
      .map((profile) => ({
        user_id: profile.user_id as string,
        display_name: profile.display_name ?? "",
        username: null,
        avatar_url: profile.avatar_url,
      }));
  }

  // Leading "@" marks a handle; usernames never contain "@" themselves.
  const handle = trimmed.startsWith("@") ? trimmed.slice(1).trim() : "";
  if (handle) {
    const { data, error } = await supabase
      .from("profile_directory")
      .select("user_id, display_name, username, avatar_url")
      .eq("username", handle.toLowerCase())
      .neq("user_id", excludeUserId)
      .limit(5);
    if (error) throw error;
    return (data ?? [])
      .filter((profile) => !!profile.user_id)
      .map((profile) => ({
        user_id: profile.user_id as string,
        display_name: profile.display_name ?? "",
        username: profile.username ?? null,
        avatar_url: profile.avatar_url,
      }));
  }

  const escaped = trimmed.replace(/[%_,()]/g, " ");
  const { data, error } = await supabase
    .from("profile_directory")
    .select("user_id, display_name, username, avatar_url")
    .or(`display_name.ilike.%${escaped}%,username.ilike.%${escaped}%`)
    .neq("user_id", excludeUserId)
    .limit(10);

  if (error) throw error;

  // The regenerated view types are nullable; a directory row without a
  // user id is unusable for an invite, so drop it instead of leaking nulls.
  return (data ?? [])
    .filter((profile) => !!profile.user_id)
    .map((profile) => ({
      user_id: profile.user_id as string,
      display_name: profile.display_name ?? "",
      username: profile.username ?? null,
      avatar_url: profile.avatar_url,
    }));
}
