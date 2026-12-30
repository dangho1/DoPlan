import {
  fetchMyChildInvites,
  isInviteFull,
  MY_INVITES_KEY,
  type InviteRole,
} from "@/hooks/queries/useChildInvites";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { track } from "@/lib/analytics";
import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const KEY = ["inviteCodes"];

type OpenCode = { code: string; child_ids: string[]; role: string; expires_at: string };

/** The codes this user has out: not used, taken back or too old. Null when there can be none yet. */
export function useMyInviteCodes(userId: string | undefined) {
  return useQuery({
    queryKey: [...KEY, userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invite_codes")
        .select("code, child_ids, role, expires_at")
        .eq("created_by", userId!)
        .is("used_at", null)
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("expires_at", { ascending: false });
      // invite_codes.sql has not been run yet.
      if (error && ["42P01", "PGRST205"].includes(error.code)) return null;
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
    meta: { persist: false },
  });
}

/** False when the database has no codes yet, so that none is offered. */
export const useCodesReady = (userId: string | undefined) =>
  useMyInviteCodes(userId).data !== null;

/** Makes a code for these children, or gives the one that is already out. */
export function useCreateInviteCode() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ childIds, role }: { childIds: string[]; role: InviteRole }) => {
      const { data, error } = await supabase.rpc("create_invite_code", {
        p_children: childIds,
        p_role: role,
      });
      if (error) throw error;
      const made = data as { status: string; code?: string; expires_at?: string };
      if (!made.code || !made.expires_at) throw new Error(made.status);
      track("co_parent_invite_sent");
      return { code: made.code, expires_at: made.expires_at };
    },
    // The same code comes back, so asking again does no harm.
    retry: (count, error) => count < 2 && !isNotInstalled(error),
    retryDelay: 700,
    onSuccess: ({ code, expires_at }, { childIds, role }) => {
      // Shown at once, whether or not the list can be read again.
      queryClient.setQueriesData<OpenCode[] | null>({ queryKey: KEY }, (codes) => [
        { code, child_ids: childIds, role, expires_at },
        ...(codes ?? []).filter((other) => other.code !== code),
      ]);
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}

export function useRevokeInviteCode() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (code: string) => {
      const { error } = await supabase.rpc("revoke_invite_code", { p_code: code });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export type CodeStatus = "opened" | "own" | "already_guardian" | "not_found" | "too_many" | "full";

/**
 * Turns a code into ordinary invites, to say yes or no to. They come with the
 * answer, so that whoever typed it in is never left without them.
 */
export function useOpenInviteCode() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (code: string) => {
      const { data, error } = await supabase.rpc("use_invite_code", { p_code: code });
      if (error) throw error;
      const { status } = data as { status: CodeStatus };
      if (status === "not_found" && (await isInviteFull({ p_code: code }))) {
        return { status: "full" as const, invites: [] };
      }
      if (status !== "opened") return { status, invites: [] };
      const invites = await fetchMyChildInvites();
      // Typing it in once more gives the same invites.
      if (invites.length === 0) throw new Error("no-invites");
      return { status, invites };
    },
    onSuccess: async ({ invites }) => {
      if (invites.length === 0) return;
      // An older answer on its way must not take their place.
      await queryClient.cancelQueries({ queryKey: MY_INVITES_KEY });
      queryClient.setQueryData(MY_INVITES_KEY, invites);
    },
  });
}
