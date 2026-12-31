import { calculateAge } from "@/lib/dateUtils";
import {
  FREE_GUARDIANS,
  fullReasonOf,
  PRO_GUARDIANS,
  type FullReason,
} from "@/lib/guardianLimit";
import { shownName, shownNames } from "@/lib/names";
import { rpcUntyped, supabase } from "@/lib/supabase";
import { useSubscription } from "@/lib/subscription";
import { track } from "@/lib/analytics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type CoParentInvite = {
  invite_id: string;
  child_id: string;
  child_name: string;
  inviter_name: string;
  created_at: string;
  invited_by?: string;
  /** Asked to join as a child, who sees and changes less. */
  asKid?: boolean;
};

export type InviteRole = "guardian" | "child";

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

export const MY_INVITES_KEY = ["childInvites", "mine"];

export async function fetchMyChildInvites(): Promise<CoParentInvite[]> {
  const { data, error } = await supabase.rpc("list_my_child_invites");
  if (error) throw error;
  const invites = (data ?? []) as CoParentInvite[];
  if (invites.length === 0) return invites;
  // Every column, as `role` is not there until child_accounts.sql has been run.
  const { data: rows, error: rowsError } = await supabase
    .from("child_guardian_invites")
    .select("*")
    .in("id", invites.map((invite) => invite.invite_id));
  if (rowsError) throw rowsError;
  const byId = new Map(rows.map((row) => [row.id, row]));
  // The same name as everywhere else, for somebody I know already.
  const { data: profiles } = await supabase
    .from("user_profiles")
    .select("user_id, first_name, last_name, display_name, email")
    .in("user_id", [...new Set(rows.map((row) => row.invited_by))]);
  const names = new Map((profiles ?? []).map((person) => [person.user_id, shownName(person)]));
  return invites.map((invite) => {
    const row = byId.get(invite.invite_id);
    return {
      ...invite,
      inviter_name: names.get(row?.invited_by ?? "") || invite.inviter_name,
      invited_by: row?.invited_by,
      asKid: row?.role === "child",
    };
  });
}

/** Invites addressed to the signed-in user, shown on Home. */
export function useMyChildInvites() {
  return useQuery({
    queryKey: MY_INVITES_KEY,
    queryFn: fetchMyChildInvites,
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

/** Pending invites for several children, to tell who is already asked about which. */
export function usePendingInvites(childIds: readonly string[]) {
  const ids = [...childIds].sort();
  return useQuery({
    queryKey: ["childInvites", "pending", ids],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("child_guardian_invites")
        .select("child_id, invited_user_id, role")
        .in("child_id", ids)
        .eq("status", "pending");
      if (error) throw error;
      return data ?? [];
    },
    enabled: ids.length > 0,
    staleTime: 30 * 1000,
  });
}

/** Several children at once: goes on to the next one unless something is wrong. */
async function inviteToEach<T extends { status: InviteStatus }>(
  childIds: (string | undefined)[],
  invite: (childId: string) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  for (const childId of childIds) {
    const latest = await invite(childId!);
    if (latest.status !== "invited" && latest.status !== "already_guardian") return latest;
    if (!result || latest.status === "invited") result = latest;
  }
  return result!;
}

export function useInviteChildGuardian(
  childId: string | undefined,
  moreChildIds: string[] = [],
  role: InviteRole = "guardian",
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (email: string) =>
      inviteToEach([childId, ...moreChildIds], async (child) => {
        const { data, error } = await supabase.rpc(
          role === "child" ? "invite_family_child" : "invite_child_guardian",
          { p_child: child, p_email: email.trim().toLowerCase() },
        );
        if (error) throw error;
        const status = statusOf(data);
        if (status === "invited") track("co_parent_invite_sent");

        return {
          status,
          displayName: (data as { display_name?: string } | null)?.display_name,
        };
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["childInvites"] });
    },
  });
}

/**
 * Invite someone already discovered in-app (suggestion, @username match)
 * without ever handling their e-mail on the client (DOP-161, DOP-166).
 */
export function useInviteChildGuardianById(
  childId: string | undefined,
  moreChildIds: string[] = [],
  role: InviteRole = "guardian",
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (userId: string) =>
      inviteToEach([childId, ...moreChildIds], async (child) => {
        const { data, error } = await rpcUntyped<Record<string, unknown>>(
          role === "child" ? "invite_family_child" : "invite_child_guardian_by_user",
          { p_child: child, p_user: userId },
        );
        if (error) throw error;
        const status = statusOf(data);
        if (status === "invited") track("co_parent_invite_sent");

        return {
          status,
          displayName: (data as { display_name?: string } | null)?.display_name,
        };
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["childInvites"] });
    },
  });
}

export type CoParentSuggestion = {
  user_id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  reason: "home.friend" | "home.coParent";
};

/**
 * People who are strong co-parent candidates: guardians of your other
 * children and people you already exchange chats with (DOP-161: "we already
 * share custody / are contacts in the app").
 */
export function useCoParentSuggestions(userId: string | undefined) {
  return useQuery({
    queryKey: ["coParentSuggestions", userId, "localized"],
    queryFn: async (): Promise<CoParentSuggestion[]> => {
      const [childrenResult, friendsResult] = await Promise.all([
        supabase.from("user_children").select("child_id").eq("user_id", userId!),
        supabase
          .from("friendships")
          .select("user_id, friend_id")
          .eq("status", "accepted")
          .or(`user_id.eq.${userId},friend_id.eq.${userId}`),
      ]);

      const candidateIds = new Map<string, CoParentSuggestion["reason"]>();

      for (const friendship of friendsResult.data ?? []) {
        const other =
          friendship.user_id === userId ? friendship.friend_id : friendship.user_id;
        if (other && other !== userId) {
          candidateIds.set(other, "home.friend");
        }
      }

      const childIds = (childrenResult.data ?? []).map((row) => row.child_id);
      if (childIds.length > 0) {
        const { data: coParents } = await supabase
          .from("user_children")
          .select("user_id")
          .in("child_id", childIds)
          .neq("user_id", userId!);

        for (const row of coParents ?? []) {
          if (row.user_id && row.user_id !== userId) {
            // Sharing a child is the stronger signal; keep it as the reason.
            candidateIds.set(row.user_id, "home.coParent");
          }
        }
      }

      if (candidateIds.size === 0) return [];

      const { data: profiles } = await supabase
        .from("user_profiles")
        .select("user_id, display_name, username, avatar_url")
        .in("user_id", [...candidateIds.keys()]);

      const rank = (id: string | null) =>
        candidateIds.get(id ?? "") === "home.coParent" ? 0 : 1;
      return (profiles ?? [])
        .filter((profile) => !!profile.user_id)
        // Whoever shares a child already is the most likely one.
        .sort((a, b) => rank(a.user_id) - rank(b.user_id))
        .slice(0, 8)
        .map((profile) => ({
          user_id: profile.user_id as string,
          display_name: profile.display_name ?? "",
          username: profile.username ?? null,
          avatar_url: profile.avatar_url ?? null,
          reason: candidateIds.get(profile.user_id as string) ?? "home.friend",
        }));
    },
    enabled: !!userId,
    staleTime: 60 * 1000,
  });
}

/**
 * Whether a code or an invite was stopped because the child has all the parents it
 * can have. Only for saying why, so it is null when that can't be found out.
 */
export async function whyInviteStopped(asked: {
  p_code?: string;
  p_invite?: string;
}): Promise<FullReason | null> {
  const { data } = await supabase.rpc("invite_stopped_by", asked);
  return fullReasonOf({ message: data ?? undefined });
}

/** How many parents a child can have: more when any of them has Pro. */
export function useGuardianPlaces(childIds: string[]) {
  const { isPro } = useSubscription();
  const ids = [...childIds].sort();
  const { data } = useQuery({
    queryKey: ["guardianPlaces", ids],
    queryFn: async () => {
      const { data: rows, error } = await supabase.rpc("guardian_places", { p_children: ids });
      // guardian_limit.sql has not been run yet.
      if (error && ["42883", "PGRST202"].includes(error.code)) return {};
      if (error) throw error;
      return Object.fromEntries(rows.map((row) => [row.child_id, row.places]));
    },
    enabled: ids.length > 0 && !isPro,
    staleTime: 60 * 1000,
  });
  return (childId: string): number =>
    isPro ? PRO_GUARDIANS : (data?.[childId] ?? FREE_GUARDIANS);
}

/** The same for an invite that was opened from a link and is not there any more. */
export function useWhyInviteStopped(inviteId: string | undefined, isGone: boolean) {
  return useQuery({
    queryKey: ["childInvites", "stopped", inviteId],
    queryFn: () => whyInviteStopped({ p_invite: inviteId }),
    enabled: isGone && !!inviteId,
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
      if (status !== (accept ? "accepted" : "declined")) {
        const reason = accept ? await whyInviteStopped({ p_invite: inviteId }) : null;
        throw new Error(reason ?? status);
      }
      track("co_parent_invite_answered", { accepted: status === "accepted" });
      return status;
    },
    onError: (error) => {
      // It is no use trying again, so it goes away.
      if (fullReasonOf(error)) void queryClient.invalidateQueries({ queryKey: ["childInvites"] });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["childInvites"] });
      queryClient.invalidateQueries({ queryKey: ["children"] });
      queryClient.invalidateQueries({ queryKey: ["myRoles"] });
      queryClient.invalidateQueries({ queryKey: ["friends"] });
      queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
      queryClient.invalidateQueries({ queryKey: ["childGuardians"] });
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

export type ChildGuardian = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  color: string | null;
  /** Null when the birth date is unknown. */
  age: number | null;
  /** A child with an account of their own. */
  isKid?: boolean;
  /** Has said no to seeing the custody schedule. */
  withoutSchedule: boolean;
  /** When they got the child in the app. */
  since: string | null;
};

/** Everyone who shares each child, the signed-in user included. */
export function useChildGuardians(childIds: string[]) {
  const key = [...childIds].sort().join(",");

  return useQuery({
    queryKey: ["childGuardians", key],
    queryFn: async () => {
      const { data: links, error } = await supabase
        .from("user_children")
        .select("*")
        .in("child_id", childIds);
      if (error) throw error;

      const { data: profiles, error: profilesError } = await supabase
        .from("user_profiles")
        .select("user_id, first_name, last_name, display_name, email, avatar_url, color, birth_date")
        .in("user_id", [...new Set((links ?? []).map((link) => link.user_id))]);
      if (profilesError) throw profilesError;

      const byId = new Map((profiles ?? []).map((profile) => [profile.user_id, profile]));
      const names = shownNames(profiles ?? []);
      const guardians: Record<string, ChildGuardian[]> = {};
      for (const { child_id, user_id, role, without_schedule, created_at } of links ?? []) {
        const profile = byId.get(user_id);
        (guardians[child_id] ??= []).push({
          userId: user_id,
          name: names.get(user_id) ?? "",
          avatarUrl: profile?.avatar_url ?? null,
          color: profile?.color ?? null,
          age: calculateAge(profile?.birth_date),
          isKid: role === "child",
          // Missing until without_schedule.sql has been run.
          withoutSchedule: without_schedule === true,
          since: created_at,
        });
      }
      return guardians;
    },
    enabled: childIds.length > 0,
    staleTime: 60 * 1000,
  });
}
