import { supabase } from "@/lib/supabase";
import { track } from "@/lib/analytics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type CoParentInvite = {
  invite_id: string;
  child_id: string;
  child_name: string;
  inviter_name: string;
  created_at: string;
};

export type PendingGuardianInvite = {
  id: string;
  email: string;
  invited_user_id: string;
  created_at: string;
};

type InviteStatus =
  | "invited"
  | "accepted"
  | "declined"
  | "revoked"
  | "not_found"
  | "not_allowed"
  | "not_authenticated"
  | "already_guardian"
  | "invalid_email";

const statusOf = (result: unknown): InviteStatus => {
  const status = (result as { status?: string } | null)?.status;
  return (status ?? "error") as InviteStatus;
};

/** Invites addressed to the signed-in user, shown on Home. */
export function useMyChildInvites() {
  return useQuery({
    queryKey: ["childInvites", "mine"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_my_child_invites");
      if (error) throw error;
      return (data ?? []) as CoParentInvite[];
    },
    staleTime: 30 * 1000,
  });
}

/** Pending invites a guardian has sent for one child. */
export function useChildGuardianInvites(childId: string | undefined) {
  return useQuery({
    queryKey: ["childInvites", childId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("child_guardian_invites")
        .select("id, email, invited_user_id, created_at")
        .eq("child_id", childId!)
        .eq("status", "pending")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data ?? []) as PendingGuardianInvite[];
    },
    enabled: !!childId,
    staleTime: 30 * 1000,
  });
}

export function useInviteChildGuardian(childId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (email: string) => {
      const { data, error } = await supabase.rpc("invite_child_guardian", {
        p_child: childId!,
        p_email: email.trim().toLowerCase(),
      });
      if (error) throw error;
      const status = statusOf(data);
      if (status === "invited") track("co_parent_invite_sent");

      return {
        status,
        displayName: (data as { display_name?: string } | null)?.display_name,
      };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["childInvites", childId] });
    },
  });
}

export function useRespondChildInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      inviteId,
      accept,
    }: {
      inviteId: string;
      accept: boolean;
    }) => {
      const { data, error } = await supabase.rpc(
        "respond_child_guardian_invite",
        { p_invite: inviteId, p_accept: accept },
      );
      if (error) throw error;
      const status = statusOf(data);
      track("co_parent_invite_answered", { accepted: status === "accepted" });
      return status;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["childInvites"] });
      queryClient.invalidateQueries({ queryKey: ["children"] });
    },
  });
}

export function useRevokeChildInvite(childId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (inviteId: string) => {
      const { data, error } = await supabase.rpc(
        "revoke_child_guardian_invite",
        { p_invite: inviteId },
      );
      if (error) throw error;
      return statusOf(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["childInvites", childId] });
    },
  });
}

/** Number of guardians per child, used by the Home onboarding nudge. */
export function useGuardianCounts(childIds: string[]) {
  const key = [...childIds].sort().join(",");

  return useQuery({
    queryKey: ["guardianCounts", key],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_children")
        .select("child_id")
        .in("child_id", childIds);

      if (error) throw error;

      const counts: Record<string, number> = {};
      for (const row of data ?? []) {
        counts[row.child_id] = (counts[row.child_id] ?? 0) + 1;
      }
      return counts;
    },
    enabled: childIds.length > 0,
    staleTime: 60 * 1000,
  });
}
